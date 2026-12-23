import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getSession } from "@/lib/auth/session"
import { requireMember } from "@/lib/auth/member"
import { getOnboardingOrganizationId, getMetaAccessTokenForPurpose } from "@/lib/onboarding/context"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { metaGraph } from "@/lib/meta/graph"
import { approvalMatchesAccount } from "@/lib/meta/ads-approvals"

export const runtime = "nodejs"

type Edge<T> = { data: T[]; paging?: { cursors?: { after?: string } } }
type Account = {
  id: string; name?: string; account_status?: number; disable_reason?: number
  balance?: string; amount_spent?: string; spend_cap?: string; currency?: string
  funding_source_details?: { id?: string; display_string?: string } | null
  business?: { id?: string; name?: string } | null
}

const accountFields = "id,name,account_status,disable_reason,balance,amount_spent,spend_cap,currency,funding_source_details,business"
const key = (organizationId: string, name: string) => `meta_ads_${name}_${organizationId}`
async function read<T>(organizationId: string, name: string, fallback: T): Promise<T> {
  const value = await prisma.platformSetting.findUnique({ where: { key: key(organizationId, name) } }).catch(() => null)
  if (!value?.value) return fallback
  try { return (typeof value.value === "string" ? JSON.parse(value.value) : value.value) as T } catch { return fallback }
}
async function write(organizationId: string, name: string, value: unknown) {
  await prisma.platformSetting.upsert({ where: { key: key(organizationId, name) }, create: { key: key(organizationId, name), value: value as any }, update: { value: value as any } })
}
async function context() {
  const organizationId = await getOnboardingOrganizationId()
  if (!organizationId) throw Object.assign(new Error("Sign in to continue."), { status: 401 })
  const accessToken = await getMetaAccessTokenForPurpose(organizationId, "META_ADS")
  if (!accessToken) throw Object.assign(new Error("Connect Meta before managing ads."), { status: 409 })
  const session = await getSession()
  const live = await metaGraph<Edge<Account>>(`me/adaccounts?fields=${accountFields}&limit=100`, accessToken)
  const { accounts } = await getScopedAdAccounts(organizationId, live.data, session?.user)
  if (!session?.user.id) throw Object.assign(new Error("Sign in to continue."), { status: 401 })
  return { organizationId, accessToken, accounts, userId: session.user.id }
}
function asMoney(value?: string) { return Number(value || 0) / 100 }
async function scopedAccount(accountId: string, ctx: Awaited<ReturnType<typeof context>>) {
  const account = ctx.accounts.find(item => item.id === accountId)
  if (!account) throw Object.assign(new Error("This ad account is not assigned to the active workspace."), { status: 403 })
  return metaGraph<Account>(`${account.id}?fields=${accountFields}`, ctx.accessToken)
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await context()
    const accountId = request.nextUrl.searchParams.get("adAccountId") || ctx.accounts[0]?.id
    if (!accountId) return NextResponse.json({ error: "No Meta ad account is assigned to this workspace." }, { status: 409 })
    const [account, permissions, pixels, campaigns, creatives, approvals, rules, sync] = await Promise.all([
      scopedAccount(accountId, ctx),
      metaGraph<Edge<{ permission: string; status: string }>>("me/permissions", ctx.accessToken).catch(() => ({ data: [] })),
      metaGraph<Edge<{ id: string; name?: string }>>(`${accountId}/adspixels?fields=id,name&limit=100`, ctx.accessToken).catch(() => ({ data: [] })),
      metaGraph<Edge<{ id: string; name?: string; status?: string; effective_status?: string }>>(`${accountId}/campaigns?fields=id,name,status,effective_status&limit=100`, ctx.accessToken).catch(() => ({ data: [] })),
      read<any[]>(ctx.organizationId, "creatives", []),
      read<Record<string, any>>(ctx.organizationId, "approvals", {}),
      read<any[]>(ctx.organizationId, "budget_rules", []),
      read<Record<string, any> | null>(ctx.organizationId, `insights_sync_${accountId}`, null),
    ])
    const granted = new Set(permissions.data.filter(item => item.status === "granted").map(item => item.permission))
    const requiredPermissions = ["ads_read", "ads_management", "business_management", "pages_show_list", "pages_manage_ads"]
    const missingPermissions = requiredPermissions.filter(permission => !granted.has(permission))
    const spendCap = asMoney(account.spend_cap), spent = asMoney(account.amount_spent)
    const fundingConfigured = Boolean(account.funding_source_details?.id || account.funding_source_details?.display_string || Number(account.balance || 0) > 0)
    const eligibility = {
      accountActive: account.account_status === 1,
      fundingConfigured,
      spendCapReached: spendCap > 0 && spent >= spendCap,
      permissionHealthy: missingPermissions.length === 0,
      canPublish: account.account_status === 1 && fundingConfigured && missingPermissions.length === 0 && !(spendCap > 0 && spent >= spendCap),
    }
    const accountApprovals = Object.fromEntries(Object.entries(approvals).filter(([, approval]) => approval?.adAccountId === accountId))
    return NextResponse.json({
      ok: true, account, eligibility, missingPermissions, pixels, campaigns: campaigns.data,
      creatives: creatives.filter(item => item.adAccountId === accountId),
      approvals: accountApprovals, rules: rules.filter(item => item.adAccountId === accountId),
      insights: sync || null,
      generatedAt: new Date().toISOString(),
    })
  } catch (error) {
    const status = (error as { status?: number }).status || 502
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load ads operations." }, { status })
  }
}

const creativeSchema = z.object({ name: z.string().trim().min(2).max(120), format: z.enum(["IMAGE", "VIDEO", "CAROUSEL"]), primaryText: z.string().trim().min(1).max(2000), headline: z.string().trim().max(255).optional(), description: z.string().trim().max(255).optional(), mediaUrl: z.string().url().refine(value => /^https:\/\//.test(value), "Media URL must use HTTPS"), callToAction: z.string().trim().min(2).max(40), destinationUrl: z.string().url().optional() })
const ruleSchema = z.object({ id: z.string().optional(), adAccountId: z.string().regex(/^act_\d+$/), name: z.string().trim().min(3).max(120), metric: z.enum(["SPEND", "CPA", "ROAS", "FREQUENCY"]), operator: z.enum(["GT", "GTE", "LT", "LTE"]), threshold: z.number().positive(), action: z.enum(["PAUSE", "ALERT"]), campaignId: z.string().regex(/^\d+$/).optional(), enabled: z.boolean().default(true) })
const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save_creative"), adAccountId: z.string().regex(/^act_\d+$/), creative: creativeSchema }),
  z.object({ action: z.literal("delete_creative"), adAccountId: z.string().regex(/^act_\d+$/), creativeId: z.string().min(1) }),
  z.object({ action: z.literal("approve_campaign"), adAccountId: z.string().regex(/^act_\d+$/), campaignId: z.string().regex(/^\d+$/), note: z.string().max(500).optional() }),
  z.object({ action: z.literal("save_budget_rule"), rule: ruleSchema }),
  z.object({ action: z.literal("delete_budget_rule"), adAccountId: z.string().regex(/^act_\d+$/), ruleId: z.string().min(1) }),
  z.object({ action: z.literal("set_lifecycle"), adAccountId: z.string().regex(/^act_\d+$/), campaignId: z.string().regex(/^\d+$/), status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]) }),
  z.object({ action: z.literal("sync_insights"), adAccountId: z.string().regex(/^act_\d+$/), after: z.string().optional() }),
])

export async function POST(request: NextRequest) {
  try {
    await requireMember({ manager: true })
    const ctx = await context()
    const input = inputSchema.parse(await request.json())
    if (input.action === "save_creative") {
      await scopedAccount(input.adAccountId, ctx)
      const all = await read<any[]>(ctx.organizationId, "creatives", [])
      const creative = { id: `creative_${crypto.randomUUID()}`, ...input.creative, adAccountId: input.adAccountId, validation: "URL_VALIDATED", createdAt: new Date().toISOString() }
      all.unshift(creative); await write(ctx.organizationId, "creatives", all)
      return NextResponse.json({ ok: true, creative })
    }
    if (input.action === "delete_creative") {
      await scopedAccount(input.adAccountId, ctx)
      const all = await read<any[]>(ctx.organizationId, "creatives", [])
      await write(ctx.organizationId, "creatives", all.filter(item => !(item.id === input.creativeId && item.adAccountId === input.adAccountId)))
      return NextResponse.json({ ok: true })
    }
    if (input.action === "approve_campaign") {
      const account = await scopedAccount(input.adAccountId, ctx)
      const campaign = await metaGraph<{ id: string; account_id?: string }>(`${input.campaignId}?fields=id,account_id`, ctx.accessToken)
      const normalize = (value?: string) => String(value || "").replace(/^act_/, "")
      if (normalize(campaign.account_id) !== normalize(account.id)) throw Object.assign(new Error("This campaign does not belong to the selected workspace ad account."), { status: 403 })
      const approvals = await read<Record<string, any>>(ctx.organizationId, "approvals", {})
      approvals[input.campaignId] = { adAccountId: input.adAccountId, approvedAt: new Date().toISOString(), approvedBy: ctx.userId, note: input.note || null }
      await write(ctx.organizationId, "approvals", approvals)
      await prisma.auditLog.create({ data: { organizationId: ctx.organizationId, action: "META_AD_CAMPAIGN_APPROVED", resource: "Campaign", resourceId: input.campaignId,
        actorType: "USER", userId: ctx.userId, metadata: { adAccountId: input.adAccountId, note: input.note || null } } })
      return NextResponse.json({ ok: true, approval: approvals[input.campaignId] })
    }
    if (input.action === "save_budget_rule") {
      await scopedAccount(input.rule.adAccountId, ctx)
      const rules = await read<any[]>(ctx.organizationId, "budget_rules", [])
      const rule = { ...input.rule, id: input.rule.id || `rule_${crypto.randomUUID()}`, updatedAt: new Date().toISOString() }
      const index = rules.findIndex(item => item.id === rule.id); if (index >= 0) rules[index] = rule; else rules.unshift(rule)
      await write(ctx.organizationId, "budget_rules", rules); return NextResponse.json({ ok: true, rule })
    }
    if (input.action === "delete_budget_rule") {
      await scopedAccount(input.adAccountId, ctx)
      const rules = await read<any[]>(ctx.organizationId, "budget_rules", [])
      await write(ctx.organizationId, "budget_rules", rules.filter(item => !(item.id === input.ruleId && item.adAccountId === input.adAccountId))); return NextResponse.json({ ok: true })
    }
    if (input.action === "set_lifecycle") {
      const account = await scopedAccount(input.adAccountId, ctx)
      const campaign = await metaGraph<{ id: string; account_id?: string }>(`${input.campaignId}?fields=id,account_id`, ctx.accessToken)
      const normalize = (value?: string) => String(value || "").replace(/^act_/, "")
      if (normalize(campaign.account_id) !== normalize(account.id)) throw Object.assign(new Error("This campaign does not belong to the selected workspace ad account."), { status: 403 })
      if (input.status === "ACTIVE") {
        const approvals = await read<Record<string, any>>(ctx.organizationId, "approvals", {})
        if (!approvalMatchesAccount(approvals[input.campaignId], input.adAccountId)) return NextResponse.json({ error: "Approve this campaign for the selected ad account before activating spend." }, { status: 409 })
        const cap = asMoney(account.spend_cap), spent = asMoney(account.amount_spent)
        const fundingReady = Boolean(account.funding_source_details?.id || account.funding_source_details?.display_string || Number(account.balance || 0) > 0)
        if (account.account_status !== 1 || !fundingReady || (cap > 0 && spent >= cap)) return NextResponse.json({ error: "Ad account is not eligible to activate: check status, funding, and spend cap." }, { status: 409 })
      }
      await metaGraph(input.campaignId, ctx.accessToken, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: input.status }) })
      await prisma.auditLog.create({ data: { organizationId: ctx.organizationId, action: `META_AD_CAMPAIGN_${input.status}`, resource: "Campaign", resourceId: input.campaignId, actorType: "USER", metadata: { adAccountId: input.adAccountId } } })
      return NextResponse.json({ ok: true, status: input.status, source: "META_LIVE" })
    }
    const account = await scopedAccount(input.adAccountId, ctx)
    const response = await metaGraph<Edge<Record<string, unknown>>>(`${account.id}/insights?level=campaign&fields=campaign_id,impressions,clicks,spend,reach,frequency,cpc,cpm,ctr,actions,date_start,date_stop&date_preset=maximum&limit=500${input.after ? `&after=${encodeURIComponent(input.after)}` : ""}`, ctx.accessToken)
    const sync = { fetchedAt: new Date().toISOString(), source: "META_LIVE", nextCursor: response.paging?.cursors?.after || null, records: response.data.length, rows: response.data }
    await write(ctx.organizationId, `insights_sync_${input.adAccountId}`, sync)
    return NextResponse.json({ ok: true, sync: { ...sync, rows: undefined } })
  } catch (error) {
    const status = error instanceof z.ZodError ? 400 : (error as { status?: number }).status || 502
    return NextResponse.json({ error: error instanceof Error ? error.message : "Ads operation failed." }, { status })
  }
}
