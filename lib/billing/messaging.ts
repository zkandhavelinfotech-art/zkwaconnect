import crypto from "node:crypto"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { isMysqlDatabase, prisma } from "@/lib/db/prisma"
import { priceOf, walletRateCardReady } from "@/lib/billing/messaging-pricing"
export { priceOf } from "@/lib/billing/messaging-pricing"

// How WhatsApp message charges are collected. Super admins enable modes and set rates; each workspace uses one mode.
//  DIRECT       – the customer's own payment method in Meta pays Meta; ZKWAConnect charges nothing per message.
//  PLATFORM_FEE – the customer still pays Meta directly; their ZKWAConnect wallet pays a small fee per message.
//  RESELLER     – ZKWAConnect pays Meta (partner credit line); the wallet pays Meta's rate + markup.
export const MODES = ["DIRECT", "PLATFORM_FEE", "RESELLER"] as const
export type Mode = typeof MODES[number]
export const CATEGORIES = ["MARKETING", "UTILITY", "AUTHENTICATION"] as const
export type Category = typeof CATEGORIES[number]

export const MODE_INFO: Record<Mode, { label: string; short: string; summary: string }> = {
  DIRECT: { label: "Pay Meta directly", short: "Direct", summary: "Add your card in Meta's WhatsApp Manager. Meta bills you; no per-message charge from ZKWAConnect." },
  PLATFORM_FEE: { label: "Meta direct + platform fee", short: "Platform fee", summary: "Meta bills your card for messages; your ZKWAConnect wallet pays a small fee per message." },
  RESELLER: { label: "All-inclusive wallet", short: "Wallet", summary: "No card needed at Meta. Top up your ZKWAConnect wallet; each message is charged from it." },
}

const rates = z.object({ MARKETING: z.number().min(0).max(100), UTILITY: z.number().min(0).max(100), AUTHENTICATION: z.number().min(0).max(100) })
export const settingsSchema = z.object({
  enabledModes: z.array(z.enum(MODES)).min(1, "Enable at least one charging option."),
  defaultMode: z.enum(MODES),
  currency: z.string().length(3).default("INR"),
  // Meta's per-message rate for your customers' main market. Check Meta's current rate card and keep these up to date.
  metaRates: rates,
  platformFee: rates,
  resellerMarkupPercent: z.number().min(0).max(500),
  minTopup: z.number().min(1).max(1_000_000),
  lowBalanceThreshold: z.number().min(0).max(1_000_000),
  // Free wallet credit for every new self sign-up (0 = off). It pays message charges in the wallet-based options.
  welcomeCredit: z.number().min(0).max(100_000).default(500),
  showComparisonToCustomers: z.boolean(),
  rateCardReviewedAt: z.string().regex(/^(?:|\d{4}-\d{2}-\d{2})$/, "Use a valid review date.").default(""),
  rateCardSource: z.string().trim().max(200).default(""),
  ratesNote: z.string().max(300).default(""),
}).refine(value => value.enabledModes.includes(value.defaultMode), { message: "The default option must be one of the enabled options.", path: ["defaultMode"] })
export type MessagingSettings = z.infer<typeof settingsSchema>

export const DEFAULT_META_RATES: Record<Category, number> = {
  MARKETING: 0,
  UTILITY: 0,
  AUTHENTICATION: 0,
}

export const DEFAULT_PLATFORM_FEES: Record<Category, number> = {
  MARKETING: 0,
  UTILITY: 0,
  AUTHENTICATION: 0,
}

export const DEFAULT_SETTINGS: MessagingSettings = {
  enabledModes: ["RESELLER", "PLATFORM_FEE", "DIRECT"],
  defaultMode: "DIRECT",
  currency: "INR",
  metaRates: DEFAULT_META_RATES,
  platformFee: DEFAULT_PLATFORM_FEES,
  resellerMarkupPercent: 0,
  minTopup: 500,
  lowBalanceThreshold: 100,
  welcomeCredit: 50,
  showComparisonToCustomers: true,
  rateCardReviewedAt: "",
  rateCardSource: "",
  ratesNote: "Messaging estimates are not configured yet. Ask your administrator to enter the current market rate card before comparing prices or using wallet billing.",
}

export function hasReviewedRateCard(settings: MessagingSettings): boolean {
  return Boolean(settings.rateCardReviewedAt && settings.rateCardSource.trim())
}
const KEY = "messaging_billing"

export async function getMessagingSettings(): Promise<MessagingSettings> {
  const row = await prisma.platformSetting.findUnique({ where: { key: KEY } })
  const parsed = settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...(row?.value as object || {}) })
  if (!parsed.success) return DEFAULT_SETTINGS
  // Replace the old competitor-branded rate-card copy so saved settings cannot
  // keep presenting a stale vendor price as the customer's actual Meta bill.
  if (parsed.data.ratesNote.startsWith("Official WhatsApp rates aligned with AiSensy:"))
    return { ...parsed.data, ratesNote: DEFAULT_SETTINGS.ratesNote, rateCardReviewedAt: "", rateCardSource: "" }
  return parsed.data
}

export async function saveMessagingSettings(value: MessagingSettings) {
  await prisma.platformSetting.upsert({ where: { key: KEY }, update: { value: value as Prisma.InputJsonValue }, create: { key: KEY, value: value as Prisma.InputJsonValue } })
}

export function effectiveMode(settings: MessagingSettings, chosen: string | null | undefined): Mode {
  return chosen && settings.enabledModes.includes(chosen as Mode) ? chosen as Mode : settings.defaultMode
}

const round4 = (value: number) => Math.round(value * 10_000) / 10_000

// What one message costs in a mode: paid to Meta by the customer, and charged to the ZKWAConnect wallet.
export function normalizeCategory(value: string | null | undefined): Category {
  const upper = (value || "").toUpperCase()
  return (CATEGORIES as readonly string[]).includes(upper) ? upper as Category : "MARKETING"
}

export type Volumes = Record<Category, number>
export function compareCosts(settings: MessagingSettings, volumes: Volumes, modes: readonly Mode[] = MODES) {
  return modes.map(mode => {
    let payToMeta = 0, wallet = 0
    for (const category of CATEGORIES) {
      const price = priceOf(settings, mode, category)
      payToMeta += price.payToMeta * (volumes[category] || 0)
      wallet += price.wallet * (volumes[category] || 0)
    }
    return { mode, ...MODE_INFO[mode], payToMeta: round4(payToMeta), wallet: round4(wallet), total: round4(payToMeta + wallet) }
  }).sort((a, b) => a.total - b.total)
}

// Template messages sent in the last N days by category (what Meta bills), for the comparison.
export async function templateUsage(organizationId: string, days = 30): Promise<Volumes> {
  const since = new Date(Date.now() - days * 86_400_000)
  const volumes: Volumes = { MARKETING: 0, UTILITY: 0, AUTHENTICATION: 0 }

  if (isMysqlDatabase()) {
    const [msgs, templates] = await Promise.all([
      prisma.message.findMany({
        where: {
          direction: "OUTBOUND",
          type: "TEMPLATE",
          status: { not: "FAILED" },
          createdAt: { gte: since },
          conversation: { organizationId },
        },
        select: { metadata: true },
      }).catch(async () => {
        const rows = await prisma.$queryRaw<{ templateId: string | null }[]>`
          SELECT JSON_UNQUOTE(JSON_EXTRACT(m.metadata, '$.templateId')) AS templateId
          FROM messages m JOIN conversations c ON c.id = m.\`conversationId\`
          WHERE c.\`organizationId\` = ${organizationId} AND m.direction = 'OUTBOUND' AND m.type = 'TEMPLATE'
            AND (m.status IS NULL OR m.status <> 'FAILED') AND m.\`createdAt\` >= ${since}`
        return rows.map(row => ({ metadata: row.templateId ? { templateId: row.templateId } : null }))
      }),
      prisma.template.findMany({ where: { organizationId }, select: { id: true, category: true } }),
    ])
    const categoryById = new Map(templates.map(template => [template.id, template.category]))
    for (const message of msgs) {
      const templateId = message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
        ? (message.metadata as Record<string, unknown>).templateId
        : null
      if (typeof templateId === "string" && categoryById.has(templateId)) {
        volumes[normalizeCategory(categoryById.get(templateId) ?? null)] += 1
      }
    }
    return volumes
  }

  const rows = await prisma.$queryRaw<{ category: string | null; count: number }[]>`
    SELECT t.category, COUNT(*)::int AS count
    FROM messages m JOIN conversations c ON c.id = m."conversationId" JOIN templates t ON t.id = m.metadata->>'templateId'
    WHERE c."organizationId" = ${organizationId} AND m.direction = 'OUTBOUND' AND m.type = 'TEMPLATE' AND m.status <> 'FAILED'
      AND m."createdAt" >= ${since}
    GROUP BY 1`
  for (const row of rows) volumes[normalizeCategory(row.category)] += Number(row.count || 0)
  return volumes
}

export class InsufficientBalanceError extends Error {
  readonly status = 402
  constructor(readonly needed: number, readonly balance: number, currency = "INR") {
    super(`Your WhatsApp wallet balance is too low (needs ${currency} ${needed.toFixed(2)}, balance ${currency} ${balance.toFixed(2)}). Top up under Billing → Messaging costs.`)
    this.name = "InsufficientBalanceError"
  }
}

export class MessagingRateCardNotReviewedError extends Error {
  readonly status = 503
  constructor() {
    super("WhatsApp wallet billing is paused until an administrator records a reviewed Meta rate card and source.")
    this.name = "MessagingRateCardNotReviewedError"
  }
}

export class MessagingCurrencyMismatchError extends Error {
  readonly status = 503
  constructor(readonly organizationCurrency: string, readonly rateCardCurrency: string) {
    super(`WhatsApp wallet billing is paused because the workspace currency (${organizationCurrency}) does not match the configured rate-card currency (${rateCardCurrency}).`)
    this.name = "MessagingCurrencyMismatchError"
  }
}

// Charge the wallet for one template message, before it's sent. Utility templates inside an open
// customer-service window are free on Meta, so they're free here too. Returns the ledger entry to refund on failure.
export async function chargeTemplateMessage(input: { organizationId: string; category: string | null; inServiceWindow: boolean
  conversationId?: string; campaignId?: string; reason: string }) {
  const [settings, org] = await Promise.all([
    getMessagingSettings(),
    prisma.organization.findUniqueOrThrow({ where: { id: input.organizationId }, select: { messagingBillingMode: true, currency: true, billingExempt: true } }),
  ])
  if (org.billingExempt) return null
  const mode = effectiveMode(settings, org.messagingBillingMode)
  const category = normalizeCategory(input.category)
  if (mode === "DIRECT" || (category === "UTILITY" && input.inServiceWindow)) return null
  if (org.currency.toUpperCase() !== settings.currency.toUpperCase()) {
    throw new MessagingCurrencyMismatchError(org.currency, settings.currency)
  }
  if (!walletRateCardReady(settings, mode, category)) {
    throw new MessagingRateCardNotReviewedError()
  }
  const price = priceOf(settings, mode, category)
  if (price.wallet <= 0) return null
  // Atomic conditional debit plus ledger insert. This is safe under concurrent
  // workers on both supported databases and never leaves a debit without a ledger row.
  const entry = await prisma.$transaction(async tx => {
    const debit = await tx.organization.updateMany({ where: { id: input.organizationId, walletBalance: { gte: price.wallet } },
      data: { walletBalance: { decrement: price.wallet } } })
    if (!debit.count) {
      const current = await tx.organization.findUniqueOrThrow({ where: { id: input.organizationId }, select: { walletBalance: true } })
      throw new InsufficientBalanceError(price.wallet, Number(current.walletBalance), org.currency)
    }
    const updated = await tx.organization.findUniqueOrThrow({ where: { id: input.organizationId }, select: { walletBalance: true } })
    return tx.walletTransaction.create({ data: { organizationId: input.organizationId, type: "DEBIT", amount: -price.wallet, balanceAfter: updated.walletBalance,
      reason: input.reason.slice(0, 200), category, mode,
      metaCost: mode === "RESELLER" ? settings.metaRates[category] : (mode === "PLATFORM_FEE" ? 0 : null),
      conversationId: input.conversationId, campaignId: input.campaignId } })
  })
  const balanceAfter = Number(entry.balanceAfter)
  if (balanceAfter < settings.lowBalanceThreshold) await lowBalanceAlert(input.organizationId, balanceAfter, org.currency)
  return entry.id
}

/** Record Meta-confirmed billable usage once per provider message. Rates are the dated
 * platform rate card snapshot available at reconciliation time; Meta does not include
 * the invoice amount in its delivery status webhook. */
export async function recordBillableMessageUsage(input: { organizationId: string; providerMessageId: string; category: string
  pricingModel?: string | null; occurredAt: Date }) {
  const [settings, organization] = await Promise.all([
    getMessagingSettings(),
    prisma.organization.findUniqueOrThrow({ where: { id: input.organizationId }, select: { messagingBillingMode: true, currency: true, billingExempt: true } }),
  ])
  const category = normalizeCategory(input.category)
  const mode = organization.billingExempt ? "DIRECT" : effectiveMode(settings, organization.messagingBillingMode)
  const charge = priceOf(settings, mode, category)
  const metaCost = settings.metaRates[category]
  const platformFee = mode === "PLATFORM_FEE" ? settings.platformFee[category]
    : mode === "RESELLER" ? Math.max(0, charge.wallet - metaCost) : 0
  const dedupeKey = crypto.createHash("sha256").update(`${input.organizationId}:${input.providerMessageId}:BILLABLE`).digest("hex")
  try {
    return await prisma.messagingUsageEvent.create({ data: {
      organizationId: input.organizationId, providerMessageId: input.providerMessageId, dedupeKey,
      eventType: "BILLABLE", category, pricingModel: input.pricingModel || null, currency: organization.currency,
      metaCost, platformFee, rateCardVersion: (settings.rateCardReviewedAt || settings.rateCardSource || "").slice(0, 80) || null, occurredAt: input.occurredAt,
    } })
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return null
    throw error
  }
}

// Undo a charge when WhatsApp didn't accept the message. Safe to call twice (refundOf is unique).
export async function refundCharge(transactionId: string | null | undefined, reason = "Refund: message not accepted by WhatsApp") {
  if (!transactionId) return
  const original = await prisma.walletTransaction.findUnique({ where: { id: transactionId } })
  if (!original || original.type !== "DEBIT") return
  if (await prisma.walletTransaction.findUnique({ where: { refundOf: original.id }, select: { id: true } })) return
  try {
    await prisma.$transaction(async tx => {
      const amount = -Number(original.amount)
      const updated = await tx.organization.update({ where: { id: original.organizationId }, data: { walletBalance: { increment: amount } }, select: { walletBalance: true } })
      await tx.walletTransaction.create({ data: { organizationId: original.organizationId, type: "REFUND", amount, balanceAfter: updated.walletBalance,
        reason, category: original.category, mode: original.mode, refundOf: original.id, conversationId: original.conversationId, campaignId: original.campaignId } })
    })
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error // already refunded
  }
}

export async function creditWallet(tx: Prisma.TransactionClient, input: { organizationId: string; amount: number; type: "TOPUP" | "ADJUSTMENT" | "WELCOME"
  reason: string; invoiceId?: string; createdById?: string }) {
  const updated = await tx.organization.update({ where: { id: input.organizationId }, data: { walletBalance: { increment: input.amount }, lowBalanceAlertAt: null },
    select: { walletBalance: true } })
  if (Number(updated.walletBalance) < 0) throw new Error("This adjustment would make the wallet balance negative.")
  return tx.walletTransaction.create({ data: { organizationId: input.organizationId, type: input.type, amount: input.amount, balanceAfter: updated.walletBalance,
    reason: input.reason.slice(0, 200), invoiceId: input.invoiceId, createdById: input.createdById } })
}

async function lowBalanceAlert(organizationId: string, balance: number, currency: string) {
  const claimed = await prisma.organization.updateMany({ where: { id: organizationId, OR: [{ lowBalanceAlertAt: null }, { lowBalanceAlertAt: { lt: new Date(Date.now() - 86_400_000) } }] },
    data: { lowBalanceAlertAt: new Date() } })
  if (claimed.count) await prisma.notification.create({ data: { organizationId, type: "WALLET_LOW", title: "WhatsApp wallet is running low",
    message: `Balance ${currency} ${balance.toFixed(2)}. Top up under Billing → Messaging costs so broadcasts and templates keep sending.` } }).catch(() => null)
}

// True when the customer messaged this conversation's number in the last 24 h (service window open).
export async function serviceWindowOpen(conversationId: string) {
  const last = await prisma.message.findFirst({ where: { conversationId, direction: "INBOUND" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } })
  return Boolean(last && Date.now() - last.createdAt.getTime() < 24 * 60 * 60 * 1000)
}
