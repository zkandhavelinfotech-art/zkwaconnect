import { isMysqlDatabase, prisma } from "@/lib/db/prisma"
import { FEATURE_KEYS, featuresOf, type FeatureKey } from "./features"
import { freePlan, lockedError } from "./plans"
import { expireLapsedSubscriptions } from "./activate"
import { exceedsMessageQuota } from "./quota"

// Plan enforcement: an active (trial or paid) plan is needed to send messages, and the plan's
// monthly message, team-member and WhatsApp-number limits apply. null limit = unlimited.

export class PlanLimitError extends Error {
  readonly status = 402
  constructor(message: string, readonly reason: "expired" | "messages" | "users" | "numbers" | "clients" | "adAccounts" | "workflows") {
    super(message)
    this.name = "PlanLimitError"
  }
}

const startOfMonth = () => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1) }

export async function planState(organizationId: string) {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { billingExempt: true } })
  if (org?.billingExempt) {
    const [users, invites, numbers, connectedAccounts, workflows, partner] = await Promise.all([
      prisma.membership.count({ where: { organizationId, status: "ACTIVE" } }),
      prisma.invitation.count({ where: { organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }),
      prisma.phoneNumber.count({ where: { status: "CONNECTED", waba: { organizationId } } }),
      connectedAdAccounts(organizationId),
      prisma.workflow.count({ where: { organizationId } }),
      prisma.partner.findUnique({ where: { organizationId }, select: { id: true } }),
    ])
    const clients = partner ? await prisma.organization.count({ where: { partnerId: partner.id } }) : 0
    return {
      active: true, onFree: false, internal: true, features: [...FEATURE_KEYS], status: "INTERNAL", planName: "Internal", planSlug: null as string | null,
      endsAt: null as Date | null, limits: { messages: null as number | null, users: null as number | null, numbers: null as number | null, clients: null as number | null, adAccounts: null as number | null, workflows: null as number | null },
      usage: { messages: await messagesSince(organizationId, startOfMonth()), users, invites, numbers, clients, adAccounts: connectedAccounts, workflows }, periodStart: startOfMonth()
    }
  }
  await expireLapsedSubscriptions(organizationId)
  const subscription = await prisma.subscription.findFirst({ where: { organizationId, status: { not: "PENDING_PAYMENT" }, OR: [{ currentPeriodStart: null }, { currentPeriodStart: { lte: new Date() } }] }, include: { plan: true }, orderBy: { currentPeriodStart: "desc" } })
  const paidOrTrial = Boolean(subscription && ["TRIAL", "ACTIVE"].includes(subscription.status) && (!subscription.currentPeriodEnd || subscription.currentPeriodEnd > new Date()))
  // After a trial or paid period ends, the workspace continues on the Free plan (if one is offered).
  const free = paidOrTrial ? null : await freePlan()
  const active = paidOrTrial || Boolean(free)
  const planRow = paidOrTrial ? subscription!.plan : free
  // Messages are counted per calendar month (resets on the 1st).
  const since = startOfMonth()
  const [messages, users, invites, numbers, adAccounts, workflows, partner] = await Promise.all([
    messagesSince(organizationId, since),
    prisma.membership.count({ where: { organizationId, status: "ACTIVE" } }),
    prisma.invitation.count({ where: { organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.phoneNumber.count({ where: { status: "CONNECTED", waba: { organizationId } } }),
    connectedAdAccounts(organizationId),
    prisma.workflow.count({ where: { organizationId } }),
    prisma.partner.findUnique({ where: { organizationId }, select: { id: true } }),
  ])
  const clients = partner ? await prisma.organization.count({ where: { partnerId: partner.id } }) : 0
  return {
    active, onFree: !paidOrTrial && Boolean(free), internal: false, features: paidOrTrial ? featuresOf(subscription!.plan) : free?.features || [],
    status: subscription?.status || "NONE", planName: planRow?.name || subscription?.plan.name || null, planSlug: planRow?.slug || null,
    endsAt: subscription?.status === "TRIAL" ? subscription.trialEndsAt || subscription.currentPeriodEnd : subscription?.currentPeriodEnd || null,
    limits: planRow ? { messages: planRow.maxMessages ?? null, users: planRow.maxUsers ?? null, numbers: planRow.maxPhoneNumbers ?? null, clients: planRow.maxClients ?? null, adAccounts: planRow.maxAdAccounts ?? null, workflows: planRow.maxWorkflows ?? null }
      : { messages: subscription?.plan.maxMessages ?? null, users: subscription?.plan.maxUsers ?? null, numbers: subscription?.plan.maxPhoneNumbers ?? null, clients: subscription?.plan.maxClients ?? null, adAccounts: subscription?.plan.maxAdAccounts ?? null, workflows: subscription?.plan.maxWorkflows ?? null },
    usage: { messages, users, invites, numbers, clients, adAccounts, workflows }, periodStart: since,
  }
}

async function connectedAdAccounts(organizationId: string) {
  const [google, meta] = await Promise.all([
    prisma.googleAdsConnection.findUnique({ where: { organizationId }, select: { status: true, customerIds: true } }),
    prisma.platformSetting.findUnique({ where: { key: `meta_workspace_default_assets_${organizationId}` }, select: { value: true } }),
  ])
  const googleCount = google?.status === "CONNECTED" && Array.isArray(google.customerIds) ? new Set(google.customerIds.filter((id): id is string => typeof id === "string")).size : 0
  const metaValue = meta?.value as { adAccountId?: unknown } | null
  return googleCount + (typeof metaValue?.adAccountId === "string" ? 1 : 0)
}

async function messagesSince(organizationId: string, since: Date) {
  try {
    return await prisma.message.count({
      where: {
        direction: "OUTBOUND",
        createdAt: { gte: since },
        conversation: { organizationId },
      },
    })
  } catch {
    if (isMysqlDatabase()) {
      const rows = await prisma.$queryRaw<{ count: bigint | number }[]>`
        SELECT COUNT(*) AS count FROM messages m JOIN conversations c ON c.id = m.\`conversationId\`
        WHERE c.\`organizationId\` = ${organizationId} AND m.direction = 'OUTBOUND' AND m.\`createdAt\` >= ${since}`
      return Number(rows[0]?.count || 0)
    }
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count FROM messages m JOIN conversations c ON c.id = m."conversationId"
      WHERE c."organizationId" = ${organizationId} AND m.direction = 'OUTBOUND' AND m."createdAt" >= ${since}`
    return Number(rows[0]?.count || 0)
  }
}

// Short-lived cache so a broadcast doesn't recount every message; local sends are added on top.
const cache = new Map<string, { at: number; state: Awaited<ReturnType<typeof planState>>; extra: number }>()
const CACHE_MS = 30_000

export async function assertCanSend(organizationId: string, count = 1) {
  let entry = cache.get(organizationId)
  if (!entry || Date.now() - entry.at > CACHE_MS) { entry = { at: Date.now(), state: await planState(organizationId), extra: 0 }; cache.set(organizationId, entry) }
  const { state } = entry
  if (!state.active) throw new PlanLimitError(state.status === "NONE"
    ? "This workspace has no active plan, so messages can't be sent. Choose a plan under Billing."
    : `Your ${state.planName || ""} plan ${state.status === "TRIAL" ? "trial ended" : "expired"}${state.endsAt ? ` on ${state.endsAt.toLocaleDateString("en-IN")}` : ""}. Renew under Billing to keep sending messages.`, "expired")
  const limit = state.limits.messages
  if (limit !== null && exceedsMessageQuota(limit, state.usage.messages, entry.extra, count))
    throw new PlanLimitError(`You've used this month's ${limit.toLocaleString("en-IN")} messages on the ${state.planName} plan. Upgrade under Billing to send more.`, "messages")
  entry.extra += count
}

export function forgetPlanCache(organizationId: string) { cache.delete(organizationId) }

// Feature checks for background work and specific actions (API routes are also checked centrally in getSession).
export async function hasFeature(organizationId: string, feature: FeatureKey) {
  let entry = cache.get(organizationId)
  if (!entry || Date.now() - entry.at > CACHE_MS) { entry = { at: Date.now(), state: await planState(organizationId), extra: 0 }; cache.set(organizationId, entry) }
  return entry.state.features.includes(feature)
}
export async function assertFeature(organizationId: string, feature: FeatureKey) {
  if (!(await hasFeature(organizationId, feature))) throw await lockedError(feature)
}

export async function assertSeatAvailable(organizationId: string) {
  const state = await planState(organizationId)
  const limit = state.limits.users
  if (limit !== null && state.usage.users + state.usage.invites >= limit)
    throw new PlanLimitError(`Your ${state.planName || "current"} plan allows ${limit} team member${limit === 1 ? "" : "s"} (including pending invites). Upgrade under Billing to add more.`, "users")
}

export async function assertNumberAvailable(organizationId: string, adding = 1) {
  const state = await planState(organizationId)
  const limit = state.limits.numbers
  if (limit !== null && state.usage.numbers + adding > limit)
    throw new PlanLimitError(`Your ${state.planName || "current"} plan allows ${limit} WhatsApp number${limit === 1 ? "" : "s"}. Upgrade under Billing to connect more.`, "numbers")
}

export async function assertAgencyClientAvailable(organizationId: string) {
  const state = await planState(organizationId)
  if (!state.features.includes("agencyManagement")) throw await lockedError("agencyManagement")
  const limit = state.limits.clients
  if (limit !== null && state.usage.clients + 1 > limit) throw new PlanLimitError(`Your ${state.planName || "current"} plan allows ${limit} agency client workspace${limit === 1 ? "" : "s"}. Upgrade to add clients.`, "clients")
}

export async function assertAdAccountTotal(organizationId: string, targetCount: number) {
  const state = await planState(organizationId)
  const limit = state.limits.adAccounts
  if (limit !== null && targetCount > limit) throw new PlanLimitError(`Your ${state.planName || "current"} plan allows ${limit} connected advertising account${limit === 1 ? "" : "s"}. Disconnect an account or upgrade.`, "adAccounts")
}

export async function assertWorkflowAvailable(organizationId: string) {
  const state = await planState(organizationId)
  if (!state.features.includes("flows")) throw await lockedError("flows")
  const limit = state.limits.workflows
  if (limit !== null && state.usage.workflows >= limit)
    throw new PlanLimitError(`Your ${state.planName || "current"} plan allows ${limit} chatbot${limit === 1 ? "" : "s"}. Upgrade to add more.`, "workflows")
}
