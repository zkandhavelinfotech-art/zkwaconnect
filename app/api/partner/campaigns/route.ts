import { NextResponse } from "next/server"
import { z } from "zod"
import { metaGraph, metaGraphAll } from "@/lib/meta/graph"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { getGoogleAdsInsight, googleAdsMutate, googleAdsRequest, refreshGoogleAdsToken } from "@/lib/google-ads/api"
import { partnerAccountAllowed, partnerClientScope, requirePartner } from "@/lib/partners/partners"
import { sessionUser, fail } from "@/lib/partners/http"
import { prisma } from "@/lib/db/prisma"
import { recordPartnerAlert } from "@/lib/partners/alerts"
import { approvalMatchesAction, type CampaignApproval } from "@/lib/partners/campaign-approvals"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
type Edge<T> = { data?: T[] }
type GoogleBatch<T> = Array<{ results?: T[] }>
type GoogleCampaign = { campaign?: { id: string; name: string; status: string; advertisingChannelType?: string; startDate?: string; endDate?: string; campaignBudget?: string }; campaignBudget?: { amountMicros?: string; explicitlyShared?: boolean }; customer?: { currencyCode?: string } }
type GoogleMetric = { campaign?: { id: string }; metrics?: { impressions?: string; clicks?: string; costMicros?: string; conversions?: string; conversionsValue?: string } }

const metricPeriods: Record<string, string> = { last_7d: "LAST_7_DAYS", last_30d: "LAST_30_DAYS", this_month: "THIS_MONTH", last_month: "LAST_MONTH", maximum: "ALL_TIME" }
const conversionType = /(^|\.)(purchase|lead|complete_registration|app_install|messaging_conversation_started)(_|$)/i
const purchaseType = /purchase/i
const sumActions = (rows: { action_type: string; value: string }[] | undefined, re: RegExp) => (rows || []).filter(row => re.test(row.action_type)).reduce((sum, row) => sum + Number(row.value || 0), 0)
const safeMoney = (value: unknown) => Number(value || 0)
const datePreset = (value: string | null) => metricPeriods[value || ""] ? value! : "last_30d"

export async function GET(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "campaigns.read" })
    const url = new URL(request.url)
    const filterClient = url.searchParams.get("clientId") || ""
    const filterPlatform = (url.searchParams.get("platform") || "ALL").toUpperCase()
    const preset = datePreset(url.searchParams.get("datePreset"))
    const clientWhere = partnerClientScope(partner, partner.id, filterClient)
    const clients = await prisma.organization.findMany({ where: clientWhere, select: { id: true, name: true,
      googleAdsConnection: { select: { status: true, customerIds: true } } } })
    if (filterClient && !clients.length) return NextResponse.json({ error: "Client not found." }, { status: 404 })
    const campaigns: any[] = []; const warnings: string[] = []
    for (const client of clients) {
      if (filterPlatform === "ALL" || filterPlatform === "META") {
        try {
          const token = await getMetaAccessToken(client.id)
          if (token) {
            const accountRows = await metaGraphAll<any>("me/adaccounts?fields=id,name,currency,account_status,business{id}&limit=100", token)
            const { accounts } = await getScopedAdAccounts(client.id, accountRows)
            for (const account of accounts.filter((item: any) => partnerAccountAllowed(partner, client.id, "META", item.id))) {
              try {
                const [campaignRows, insightRows] = await Promise.all([
                  metaGraphAll<any>(`${account.id}/campaigns?fields=id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,stop_time&limit=500`, token),
                  metaGraphAll<any>(`${account.id}/insights?level=campaign&fields=campaign_id,impressions,clicks,spend,reach,actions,action_values&date_preset=${preset}&limit=500`, token).catch(() => []),
                ])
                const insights = new Map(insightRows.map((row: any) => [String(row.campaign_id), row]))
                for (const campaign of campaignRows) {
                  const metrics: any = insights.get(String(campaign.id)) || {}
                  const campaignStatus = String(campaign.effective_status || campaign.status || "").toUpperCase()
                  if (campaignStatus === "PAUSED" || campaignStatus === "DISAPPROVED") void recordPartnerAlert({ organizationId: client.id,
                    type: `AD_CAMPAIGN_${campaignStatus}`, category: campaignStatus === "PAUSED" ? "campaign_paused" : "campaign_disapproved",
                    title: `${campaignStatus === "PAUSED" ? "Campaign paused" : "Campaign disapproved"}: ${campaign.name || campaign.id}`,
                    message: `${client.name} · ${account.name || account.id}`, metadata: { campaignId: String(campaign.id), accountId: account.id, platform: "META", status: campaignStatus } }).catch(() => null)
                  const purchaseValue = sumActions(metrics.action_values, purchaseType)
                  if (safeMoney(metrics.impressions) >= 1000 && safeMoney(metrics.clicks) / safeMoney(metrics.impressions) < 0.003) void recordPartnerAlert({ organizationId: client.id,
                    type: "AD_CAMPAIGN_LOW_CTR", category: "performance", title: `Campaign performance needs review: ${campaign.name || campaign.id}`,
                    message: `${client.name}: ${account.name || account.id} has delivered at least 1,000 impressions with CTR below 0.30%.`,
                    metadata: { campaignId: String(campaign.id), accountId: account.id, platform: "META", ctr: safeMoney(metrics.clicks) / safeMoney(metrics.impressions) } }).catch(() => null)
                  campaigns.push({ platform: "META", clientId: client.id, clientName: client.name, accountId: account.id, accountName: account.name,
                    currency: account.currency || "INR", id: String(campaign.id), name: campaign.name, status: campaign.effective_status || campaign.status,
                    objective: campaign.objective || "", dailyBudget: campaign.daily_budget ? Number(campaign.daily_budget) / 100 : null,
                    lifetimeBudget: campaign.lifetime_budget ? Number(campaign.lifetime_budget) / 100 : null,
                    startDate: campaign.start_time || null, endDate: campaign.stop_time || null,
                    metrics: { spend: safeMoney(metrics.spend), impressions: safeMoney(metrics.impressions), reach: metrics.reach == null ? null : safeMoney(metrics.reach),
                      clicks: safeMoney(metrics.clicks), conversions: sumActions(metrics.actions, conversionType), conversionValue: purchaseValue || null,
                      ctr: metrics.impressions ? safeMoney(metrics.clicks) / safeMoney(metrics.impressions) * 100 : 0,
                      cpc: metrics.clicks ? safeMoney(metrics.spend) / safeMoney(metrics.clicks) : 0,
                      roas: purchaseValue > 0 && safeMoney(metrics.spend) > 0 ? purchaseValue / safeMoney(metrics.spend) : null } })
                }
              } catch { warnings.push(`${client.name}: Meta campaign data unavailable for ${account.name || account.id}`) }
            }
          }
        } catch { warnings.push(`${client.name}: Meta is not connected or not authorized`) }
      }
      if (filterPlatform === "ALL" || filterPlatform === "GOOGLE") {
        try {
          const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId: client.id }, select: { status: true, customerIds: true, loginCustomerId: true } })
          const customerIds = connection?.status === "CONNECTED" && Array.isArray(connection.customerIds) ? connection.customerIds.filter((id): id is string => typeof id === "string" && partnerAccountAllowed(partner, client.id, "GOOGLE", id)) : []
          const refreshed = customerIds.length ? await refreshGoogleAdsToken(client.id) : null
          const accessToken = refreshed?.accessToken || null
          for (const customerId of customerIds) {
            try {
              const [catalogue, stats] = await Promise.all([
                googleAdsRequest<GoogleBatch<GoogleCampaign>>(accessToken!, customerId, "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.start_date, campaign.end_date, campaign.campaign_budget, campaign_budget.amount_micros, customer.currency_code FROM campaign WHERE campaign.status != 'REMOVED'", connection?.loginCustomerId),
                googleAdsRequest<GoogleBatch<GoogleMetric>>(accessToken!, customerId, `SELECT campaign.id, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date DURING ${metricPeriods[preset]}`, connection?.loginCustomerId),
              ])
              const metrics = new Map((stats || []).flatMap(batch => batch.results || []).map(row => [String(row.campaign?.id), row.metrics || {}]))
              for (const row of (catalogue || []).flatMap(batch => batch.results || [])) {
                const campaign = row.campaign!; const metric = metrics.get(String(campaign.id)) || {}
                if (String(campaign.status).toUpperCase() === "PAUSED") void recordPartnerAlert({ organizationId: client.id, type: "AD_CAMPAIGN_PAUSED", category: "campaign_paused",
                  title: `Campaign paused: ${campaign.name || campaign.id}`, message: `${client.name} · Google Ads customer ${customerId}`,
                  metadata: { campaignId: String(campaign.id), accountId: customerId, platform: "GOOGLE", status: "PAUSED" } }).catch(() => null)
                const spend = Number(metric.costMicros || 0) / 1_000_000; const clicks = safeMoney(metric.clicks); const impressions = safeMoney(metric.impressions)
                const conversionValue = Number(metric.conversionsValue || 0)
                campaigns.push({ platform: "GOOGLE", clientId: client.id, clientName: client.name, accountId: customerId, accountName: customerId,
                  currency: row.customer?.currencyCode || "Unknown", id: String(campaign.id), name: campaign.name, status: campaign.status,
                  objective: campaign.advertisingChannelType || "", dailyBudget: Number(row.campaignBudget?.amountMicros || 0) / 1_000_000,
                  startDate: campaign.startDate || null, endDate: campaign.endDate || null,
                  metrics: { spend, impressions, reach: null, clicks, conversions: safeMoney(metric.conversions), conversionValue: conversionValue > 0 ? conversionValue : null,
                    ctr: impressions ? clicks / impressions * 100 : 0, cpc: clicks ? spend / clicks : 0,
                    roas: conversionValue > 0 && spend > 0 ? conversionValue / spend : null } })
              }
            } catch { warnings.push(`${client.name}: Google Ads campaigns unavailable for customer ${customerId}`) }
          }
        } catch { warnings.push(`${client.name}: Google Ads is not connected or not authorized`) }
      }
    }
    return NextResponse.json({ datePreset: preset, clients: clients.map(({ id, name, googleAdsConnection }) => ({ id, name,
      googleCustomerIds: googleAdsConnection?.status === "CONNECTED" && Array.isArray(googleAdsConnection.customerIds) ? googleAdsConnection.customerIds : [] })), campaigns,
      warnings: [...new Set(warnings)], supportedPlatforms: ["META", "GOOGLE"] })
  } catch (error) { return fail(error) }
}

const actionSchema = z.object({ clientId: z.string().min(1), platform: z.enum(["META", "GOOGLE"]), accountId: z.string().min(1), campaignId: z.string().min(1),
  action: z.enum(["pause", "resume", "update", "duplicate", "delete"]), approvalId: z.string().optional(), name: z.string().trim().min(2).max(128).optional(), dailyBudget: z.number().positive().max(10_000_000).optional(), startDate: z.string().optional(), endDate: z.string().optional() })

export async function POST(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { active: true, permission: "campaigns.manage" })
    const input = actionSchema.parse(await request.json())
    const client = await prisma.organization.findFirst({ where: { id: input.clientId, partnerId: partner.id }, select: { id: true } })
    if (!client) return NextResponse.json({ error: "Client not found." }, { status: 404 })
    partnerClientScope(partner, partner.id, input.clientId)
    if (!partnerAccountAllowed(partner, input.clientId, input.platform, input.accountId)) return NextResponse.json({ error: "You do not have access to this advertising account." }, { status: 403 })
    if (["pause", "resume", "update", "delete"].includes(input.action)) {
      if (!input.approvalId) return NextResponse.json({ error: "Request client approval before applying campaign changes." }, { status: 409 })
      const key = `partner_campaign_approval_${partner.id}_${input.approvalId}`
      const row = await prisma.platformSetting.findUnique({ where: { key } })
      const approval = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value as unknown as CampaignApproval : null
      const changes = { ...(input.name ? { name: input.name } : {}), ...(input.dailyBudget !== undefined ? { dailyBudget: input.dailyBudget } : {}),
        ...(input.startDate ? { startDate: input.startDate } : {}), ...(input.endDate ? { endDate: input.endDate } : {}) }
      if (!row || !approvalMatchesAction(approval, { partnerId: partner.id, clientId: input.clientId, platform: input.platform, accountId: input.accountId,
        campaignId: input.campaignId, action: input.action, changes }) || Date.now() - Date.parse(approval!.requestedAt) > 24 * 60 * 60_000)
        return NextResponse.json({ error: "A matching, approved client action is required. Request approval again if it has expired." }, { status: 409 })
      const consumed = { ...approval!, status: "CONSUMED" as const, consumedAt: new Date().toISOString() }
      const updated = await prisma.platformSetting.updateMany({ where: { key, updatedAt: row.updatedAt }, data: { value: consumed as any } })
      if (updated.count !== 1) return NextResponse.json({ error: "This approval was used by another request. Request approval again if the campaign is still unchanged." }, { status: 409 })
    }
    const status = input.action === "pause" ? "PAUSED" : input.action === "resume" ? (input.platform === "META" ? "ACTIVE" : "ENABLED") : null
    if (input.platform === "GOOGLE") {
      const { accessToken, customerIds, loginCustomerId } = await refreshGoogleAdsToken(client.id)
      const customerId = input.accountId.replace(/\D/g, "")
      if (!customerIds.includes(customerId)) return NextResponse.json({ error: "That Google Ads account is not assigned to this client." }, { status: 403 })
      const resourceName = `customers/${customerId}/campaigns/${input.campaignId}`
      if (input.action === "delete") {
        await googleAdsMutate(accessToken, customerId, [{ campaignOperation: { remove: resourceName } }], loginCustomerId)
      } else if (input.action === "duplicate") {
        const rows = await googleAdsRequest<GoogleBatch<GoogleCampaign>>(accessToken, customerId,
          `SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.start_date, campaign.end_date, campaign_budget.amount_micros FROM campaign WHERE campaign.id = ${input.campaignId}`, loginCustomerId)
        const source = rows.flatMap(batch => batch.results || []).find(row => row.campaign?.id === input.campaignId)
        if (!source?.campaign || source.campaign.advertisingChannelType !== "SEARCH") throw new Error("Central duplication currently supports Google Search campaigns. Duplicate other campaign types in Google Ads.")
        const tempBudget = `customers/${customerId}/campaignBudgets/-1`
        await googleAdsMutate(accessToken, customerId, [
          { campaignBudgetOperation: { create: { resourceName: tempBudget, name: `${source.campaign.name} (Copy) budget`, amountMicros: source.campaignBudget?.amountMicros || "10000000", explicitlyShared: false } } },
          { campaignOperation: { create: { name: `${source.campaign.name} (Copy)`, advertisingChannelType: "SEARCH", status: "PAUSED", campaignBudget: tempBudget,
            manualCpc: { enhancedCpcEnabled: false }, networkSettings: { targetGoogleSearch: true, targetSearchNetwork: true, targetContentNetwork: false, targetPartnerSearchNetwork: false },
            containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING", ...(source.campaign.startDate ? { startDate: source.campaign.startDate } : {}), ...(source.campaign.endDate ? { endDate: source.campaign.endDate } : {}) } } },
        ], loginCustomerId)
        return NextResponse.json({ ok: true, message: "Paused Search campaign copied. Add its ad groups and ads before enabling it." })
      } else if (input.action === "pause" || input.action === "resume" || input.name || input.startDate || input.endDate) {
        const update: Record<string, string> = { resourceName }
        if (status) update.status = status
        if (input.name) update.name = input.name
        if (input.startDate) update.startDate = input.startDate.slice(0, 10).replaceAll("-", "")
        if (input.endDate) update.endDate = input.endDate.slice(0, 10).replaceAll("-", "")
        const updateMask = [status ? "status" : "", input.name ? "name" : "", input.startDate ? "start_date" : "", input.endDate ? "end_date" : ""].filter(Boolean).join(",")
        await googleAdsMutate(accessToken, customerId, [{ campaignOperation: { update, updateMask } }], loginCustomerId)
      }
      if (input.dailyBudget !== undefined) {
        const rows = await googleAdsRequest<GoogleBatch<GoogleCampaign>>(accessToken, customerId, `SELECT campaign.id, campaign.campaign_budget, campaign_budget.explicitly_shared FROM campaign WHERE campaign.id = ${input.campaignId}`, loginCustomerId)
        const campaignRow = rows.flatMap(batch => batch.results || []).find(row => row.campaign?.id === input.campaignId)
        const budgetResource = campaignRow?.campaign?.campaignBudget
        if (!budgetResource) throw new Error("Could not find this campaign's budget.")
        if (campaignRow?.campaignBudget?.explicitlyShared) throw new Error("This campaign uses a shared Google Ads budget. Edit that shared budget in Google Ads to avoid changing spend for other campaigns.")
        await googleAdsMutate(accessToken, customerId, [{ campaignBudgetOperation: { update: { resourceName: budgetResource, amountMicros: String(Math.round(input.dailyBudget * 1_000_000)) }, updateMask: "amount_micros" } }], loginCustomerId)
      }
    } else {
      const token = await getMetaAccessToken(client.id)
      if (!token) throw new Error("Meta is not connected for this client.")
      const accountRows = await metaGraphAll<any>("me/adaccounts?fields=id,name,currency,account_status,business{id}&limit=100", token)
      const { accounts } = await getScopedAdAccounts(client.id, accountRows)
      const account = accounts.find(item => item.id === input.accountId)
      if (!account) return NextResponse.json({ error: "That Meta ad account is not assigned to this client." }, { status: 403 })
      const campaignOwner = await metaGraph<{ id: string; account_id?: string }>(`${input.campaignId}?fields=id,account_id`, token)
      if (!campaignOwner.account_id || campaignOwner.account_id.replace(/^act_/, "") !== account.id.replace(/^act_/, ""))
        return NextResponse.json({ error: "That campaign does not belong to the selected client ad account." }, { status: 403 })
      if (input.action === "pause" || input.action === "resume") await metaGraph(input.campaignId, token, { method: "POST", body: new URLSearchParams({ status: status! }) })
      else if (input.action === "delete") await metaGraph(input.campaignId, token, { method: "DELETE" })
      else if (input.action === "update") {
        const patch: Record<string, string> = {}
        if (input.name) patch.name = input.name
        if (input.dailyBudget !== undefined) patch.daily_budget = String(Math.round(input.dailyBudget * 100))
        if (input.startDate) patch.start_time = new Date(input.startDate).toISOString()
        if (input.endDate) patch.stop_time = new Date(input.endDate).toISOString()
        if (Object.keys(patch).length) await metaGraph(input.campaignId, token, { method: "POST", body: new URLSearchParams(patch) })
      } else if (input.action === "duplicate") {
        const source = await metaGraph<any>(input.campaignId + "?fields=name,objective,special_ad_categories,special_ad_category_country", token)
        const cloned = await metaGraph<{ id: string }>(`${account.id}/campaigns`, token, { method: "POST", body: new URLSearchParams({ name: `${source.name} (Copy)`, objective: source.objective,
          status: "PAUSED", special_ad_categories: JSON.stringify(source.special_ad_categories || []), ...(source.special_ad_category_country ? { special_ad_category_country: source.special_ad_category_country } : {}) }) })
        await prisma.auditLog.create({ data: { organizationId: partner.organizationId, userId: user.id, actorType: "USER", action: "PARTNER_CAMPAIGN_DUPLICATE", resource: "Campaign", resourceId: cloned.id,
          metadata: { clientId: input.clientId, platform: "META", accountId: input.accountId, sourceCampaignId: input.campaignId } } })
        return NextResponse.json({ ok: true, campaignId: cloned.id, message: "Campaign duplicated as paused. Recreate or duplicate its ad sets and ads before activation." })
      }
    }
    await prisma.auditLog.create({ data: { organizationId: partner.organizationId, userId: user.id, actorType: "USER", action: `PARTNER_CAMPAIGN_${input.action.toUpperCase()}`,
      resource: "Campaign", resourceId: input.campaignId, metadata: { clientId: input.clientId, platform: input.platform, accountId: input.accountId, name: input.name } } })
    return NextResponse.json({ ok: true, message: input.action === "delete" ? "Campaign removed." : `Campaign ${input.action}d.` })
  } catch (error) { return fail(error) }
}

export async function PUT(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { active: true, permission: "campaigns.manage" })
    const input = z.object({ clientId: z.string().min(1), customerId: z.string().regex(/^(?:\d{3}-\d{3}-\d{4}|\d{10})$/), name: z.string().trim().min(3).max(128),
      adGroupName: z.string().trim().min(3).max(128), finalUrl: z.string().url().max(2048), dailyBudget: z.number().positive().max(10_000_000),
      headlines: z.array(z.string().trim().min(1).max(30)).min(3).max(15), descriptions: z.array(z.string().trim().min(1).max(90)).min(2).max(4),
      keywords: z.array(z.string().trim().min(1).max(80)).min(1).max(100), startDate: z.string().optional(), endDate: z.string().optional() }).parse(await request.json())
    if(new Set(input.headlines.map(value=>value.toLocaleLowerCase())).size!==input.headlines.length||new Set(input.descriptions.map(value=>value.toLocaleLowerCase())).size!==input.descriptions.length)
      return NextResponse.json({error:"Google requires unique headline and description assets."},{status:400})
    if(input.startDate&&input.endDate&&input.endDate<input.startDate)return NextResponse.json({error:"End date must be on or after the start date."},{status:400})
    const client = await prisma.organization.findFirst({ where: { id: input.clientId, partnerId: partner.id }, select: { id: true } })
    if (!client) return NextResponse.json({ error: "Client not found." }, { status: 404 })
    partnerClientScope(partner, partner.id, input.clientId)
    if (!partnerAccountAllowed(partner, input.clientId, "GOOGLE", input.customerId.replace(/\D/g, ""))) return NextResponse.json({ error: "You do not have access to this advertising account." }, { status: 403 })
    const { accessToken, customerIds, loginCustomerId } = await refreshGoogleAdsToken(client.id)
    const id = input.customerId.replace(/\D/g, "")
    if (!customerIds.includes(id)) return NextResponse.json({ error: "That Google Ads customer is not assigned to this client." }, { status: 403 })
    const tempBudget = `customers/${id}/campaignBudgets/-1`
    const tempCampaign = `customers/${id}/campaigns/-2`
    const tempAdGroup = `customers/${id}/adGroups/-3`
    const startDate = input.startDate?.slice(0, 10).replaceAll("-", "")
    const endDate = input.endDate?.slice(0, 10).replaceAll("-", "")
    const operations: any[] = [
      { campaignBudgetOperation: { create: { resourceName: tempBudget, name: `${input.name} budget`, amountMicros: String(Math.round(input.dailyBudget * 1_000_000)), explicitlyShared: false } } },
      { campaignOperation: { create: { resourceName: tempCampaign, name: input.name, advertisingChannelType: "SEARCH", status: "PAUSED", campaignBudget: tempBudget,
        manualCpc: { enhancedCpcEnabled: false }, networkSettings: { targetGoogleSearch: true, targetSearchNetwork: true, targetContentNetwork: false, targetPartnerSearchNetwork: false },
        containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING", ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}) } } },
      { adGroupOperation: { create: { resourceName: tempAdGroup, name: input.adGroupName, campaign: tempCampaign, status: "PAUSED", type: "SEARCH_STANDARD", cpcBidMicros: "1000000" } } },
      ...input.keywords.map(text=>({adGroupCriterionOperation:{create:{adGroup:tempAdGroup,status:"PAUSED",keyword:{text,matchType:"BROAD"}}}})),
      { adGroupAdOperation: { create: { adGroup: tempAdGroup, status: "PAUSED", ad: { finalUrls: [input.finalUrl], responsiveSearchAd: {
        headlines: input.headlines.map(text=>({text})), descriptions: input.descriptions.map(text=>({text})) } } } } },
    ]
    await googleAdsMutate(accessToken, id, operations, loginCustomerId)
    await prisma.auditLog.create({ data: { organizationId: partner.organizationId, userId: user.id, actorType: "USER", action: "PARTNER_CAMPAIGN_CREATED", resource: "Campaign", metadata: { clientId: input.clientId, platform: "GOOGLE", accountId: id, name: input.name } } })
    return NextResponse.json({ ok: true, message: "Paused Google Search campaign, ad group, keyword targets and responsive search ad created. Review the ad and policy status in Google Ads before activation." }, { status: 201 })
  } catch (error) { return fail(error) }
}
