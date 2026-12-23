import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getSession } from "@/lib/auth/session"
import { requireMember } from "@/lib/auth/member"
import { getOnboardingOrganizationId, getMetaAccessTokenForPurpose } from "@/lib/onboarding/context"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { metaGraph } from "@/lib/meta/graph"
import { toMinorUnits } from "@/lib/meta/ads"
import { prisma } from "@/lib/db/prisma"
import { approvalMatchesAccount } from "@/lib/meta/ads-approvals"

export const runtime = "nodejs"

type Edge<T> = { data: T[] }
type AdAccount = { id: string; account_id?: string; currency?: string }
type AdSet = { id: string; name?: string; campaign_id: string; status?: string; effective_status?: string; daily_budget?: string; lifetime_budget?: string; start_time?: string; end_time?: string; billing_event?: string; optimization_goal?: string; bid_strategy?: string; destination_type?: string; promoted_object?: Record<string, unknown>; targeting?: Record<string, unknown> }
type Ad = { id: string; name?: string; status?: string; creative?: { id?: string } }

const fields = "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,start_time,end_time,billing_event,optimization_goal,bid_strategy,destination_type,promoted_object,targeting"

async function context(accountId: string, campaignId: string) {
  const organizationId = await getOnboardingOrganizationId()
  if (!organizationId) throw Object.assign(new Error("Sign in to continue."), { status: 401 })
  const accessToken = await getMetaAccessTokenForPurpose(organizationId, "META_ADS")
  if (!accessToken) throw Object.assign(new Error("Connect Meta before managing ad sets."), { status: 409 })
  const session = await getSession()
  const accounts = await metaGraph<Edge<AdAccount>>("me/adaccounts?fields=id,account_id,currency&limit=100", accessToken)
  const scoped = await getScopedAdAccounts(organizationId, accounts.data, session?.user)
  const account = scoped.accounts.find(item => item.id === accountId)
  if (!account) throw Object.assign(new Error("This ad account is not assigned to the active workspace."), { status: 403 })
  const campaign = await metaGraph<{ id: string; account_id?: string }>(`${campaignId}?fields=id,account_id`, accessToken)
  const normalize = (value?: string) => String(value || "").replace(/^act_/, "")
  if (campaign.id !== campaignId || normalize(campaign.account_id) !== normalize(account.id))
    throw Object.assign(new Error("This campaign does not belong to the selected workspace ad account."), { status: 403 })
  return { organizationId, accessToken, account, campaign }
}

const getSchema = z.object({ adAccountId: z.string().regex(/^act_\d+$/), campaignId: z.string().regex(/^\d+$/) })
export async function GET(request: NextRequest) {
  try {
    const input = getSchema.parse({ adAccountId: request.nextUrl.searchParams.get("adAccountId"), campaignId: request.nextUrl.searchParams.get("campaignId") })
    const ctx = await context(input.adAccountId, input.campaignId)
    const result = await metaGraph<Edge<AdSet>>(`${input.campaignId}/adsets?fields=${fields}&limit=100`, ctx.accessToken)
    const adSets = await Promise.all(result.data.map(async adSet => {
      const ads = await metaGraph<Edge<Ad>>(`${adSet.id}/ads?fields=id,name,status,creative{id}&limit=100`, ctx.accessToken).catch(() => ({ data: [] }))
      return { ...adSet, ads: ads.data }
    }))
    return NextResponse.json({ adSets, currency: ctx.account.currency || "INR" }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    const status = error instanceof z.ZodError ? 400 : (error as { status?: number }).status || 502
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not load ad sets." }, { status })
  }
}

const updateSchema = z.object({
  action: z.literal("update"), adAccountId: z.string().regex(/^act_\d+$/), campaignId: z.string().regex(/^\d+$/), adSetId: z.string().regex(/^\d+$/),
  name: z.string().trim().min(2).max(120).optional(), status: z.enum(["ACTIVE", "PAUSED"]).optional(), dailyBudget: z.number().positive().max(10_000_000).optional(),
  startTime: z.string().datetime({ offset: true }).optional().or(z.literal("")), endTime: z.string().datetime({ offset: true }).optional().or(z.literal("")),
}).refine(value => [value.name, value.status, value.dailyBudget, value.startTime, value.endTime].some(item => item !== undefined), { message: "Change at least one ad set setting." })
const duplicateSchema = z.object({
  action: z.literal("duplicate"), adAccountId: z.string().regex(/^act_\d+$/), campaignId: z.string().regex(/^\d+$/), adSetId: z.string().regex(/^\d+$/),
  name: z.string().trim().min(2).max(120), dailyBudget: z.number().positive().max(10_000_000), startTime: z.string().datetime({ offset: true }).optional().or(z.literal("")), endTime: z.string().datetime({ offset: true }).optional().or(z.literal("")),
})

export async function POST(request: Request) {
  let createdAdSetId: string | null = null
  const createdAdIds: string[] = []
  let accessToken = ""
  try {
    await requireMember({ manager: true })
    const raw = await request.json()
    const action = z.object({ action: z.enum(["update", "duplicate"]) }).parse(raw).action
    if (action === "update") {
      const input = updateSchema.parse(raw)
      const ctx = await context(input.adAccountId, input.campaignId); accessToken = ctx.accessToken
      if (input.status === "ACTIVE") {
        const setting = await prisma.platformSetting.findUnique({ where: { key: `meta_ads_approvals_${ctx.organizationId}` }, select: { value: true } })
        const approvals = (setting?.value || {}) as Record<string, any>
        if (!approvalMatchesAccount(approvals[input.campaignId], ctx.account.id))
          return NextResponse.json({ error: "Approve this campaign for its selected workspace ad account before activating an ad set." }, { status: 409 })
        const liveAccount = await metaGraph<{ account_status?: number; balance?: string; spend_cap?: string; amount_spent?: string; funding_source_details?: { id?: string; display_string?: string } | null }>(`${ctx.account.id}?fields=account_status,balance,spend_cap,amount_spent,funding_source_details`, accessToken)
        const funded = Boolean(liveAccount.funding_source_details?.id || liveAccount.funding_source_details?.display_string || Number(liveAccount.balance || 0) > 0)
        const cap = Number(liveAccount.spend_cap || 0), spent = Number(liveAccount.amount_spent || 0)
        if (liveAccount.account_status !== 1 || !funded || (cap > 0 && spent >= cap))
          return NextResponse.json({ error: "Ad account is not eligible to activate: check account status, funding and spend cap." }, { status: 409 })
      }
      const set = await metaGraph<AdSet>(`${input.adSetId}?fields=id,campaign_id`, accessToken)
      if (set.campaign_id !== input.campaignId) return NextResponse.json({ error: "This ad set does not belong to the selected campaign." }, { status: 403 })
      const updates: Record<string, unknown> = {}
      if (input.name !== undefined) updates.name = input.name
      if (input.status !== undefined) updates.status = input.status
      if (input.dailyBudget !== undefined) updates.daily_budget = toMinorUnits(input.dailyBudget, ctx.account.currency || "INR")
      if (input.startTime) updates.start_time = new Date(input.startTime).toISOString()
      if (input.endTime !== undefined) updates.end_time = input.endTime ? new Date(input.endTime).toISOString() : null
      await metaGraph(input.adSetId, accessToken, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(updates) })
      return NextResponse.json({ ok: true, metaSynced: true })
    }

    const input = duplicateSchema.parse(raw)
    const ctx = await context(input.adAccountId, input.campaignId); accessToken = ctx.accessToken
    const [source, sourceAds] = await Promise.all([
      metaGraph<AdSet>(`${input.adSetId}?fields=${fields}`, accessToken),
      metaGraph<Edge<Ad>>(`${input.adSetId}/ads?fields=id,name,status,creative{id}&limit=100`, accessToken),
    ])
    if (source.campaign_id !== input.campaignId) return NextResponse.json({ error: "The source ad set does not belong to this campaign." }, { status: 403 })
    if (!sourceAds.data.length || sourceAds.data.some(ad => !ad.creative?.id)) return NextResponse.json({ error: "This ad set has no reusable ads. Create a campaign with a creative before duplicating it." }, { status: 409 })
    const payload: Record<string, unknown> = {
      campaign_id: input.campaignId, name: input.name, status: "PAUSED",
      daily_budget: toMinorUnits(input.dailyBudget, ctx.account.currency || "INR"),
      billing_event: source.billing_event, optimization_goal: source.optimization_goal, bid_strategy: source.bid_strategy,
      ...(source.destination_type ? { destination_type: source.destination_type } : {}),
      ...(source.promoted_object ? { promoted_object: source.promoted_object } : {}),
      ...(source.targeting ? { targeting: source.targeting } : {}),
      ...(input.startTime ? { start_time: new Date(input.startTime).toISOString() } : {}),
      ...(input.endTime ? { end_time: new Date(input.endTime).toISOString() } : {}),
    }
    const cloned = await metaGraph<{ id: string }>(`${input.campaignId}/adsets`, accessToken, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    createdAdSetId = cloned.id
    for (const sourceAd of sourceAds.data) {
      const ad = await metaGraph<{ id: string }>(`${ctx.account.id}/ads`, accessToken, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: sourceAd.name || `${input.name} ad`, adset_id: cloned.id, creative: { creative_id: sourceAd.creative!.id }, status: "PAUSED" }) })
      createdAdIds.push(ad.id)
    }
    return NextResponse.json({ ok: true, adSetId: cloned.id, adIds: createdAdIds, status: "PAUSED" }, { status: 201 })
  } catch (error) {
    if (accessToken) {
      for (const id of createdAdIds) await metaGraph(id, accessToken, { method: "DELETE" }).catch(() => null)
      if (createdAdSetId) await metaGraph(createdAdSetId, accessToken, { method: "DELETE" }).catch(() => null)
    }
    const status = error instanceof z.ZodError ? 400 : (error as { status?: number }).status || 502
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not manage ad set." }, { status })
  }
}
