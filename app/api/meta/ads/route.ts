import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessTokenForPurpose, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { getOrganizationFlows } from "@/lib/whatsapp/flows"
import { getSession } from "@/lib/auth/session"
import { requireMember } from "@/lib/auth/member"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { resolveWorkspaceBusinessId, workspacePageIds } from "@/lib/meta/workspace-assets"
import { getWorkspaceDefaultMetaAssets } from "@/lib/meta/workspace-default-assets"
import { metaGraph, metaGraphAll } from "@/lib/meta/graph"
import { toMinorUnits } from "@/lib/meta/ads"
import { getOrganizationPixelId } from "@/lib/meta/capi"
import { isCancelledOrder, isRevenueOrder } from "@/lib/meta/attribution"
import { approvalMatchesAccount } from "@/lib/meta/ads-approvals"

export const runtime = "nodejs"

type Edge<T> = { data: T[] }
type AdAccount = {
  id: string
  account_id?: string
  name?: string
  account_status?: number
  currency?: string
  timezone_name?: string
  balance?: string
  amount_spent?: string
  spend_cap?: string
  min_daily_budget?: number
  is_prepay_account?: boolean
  funding_source_details?: {
    id?: string
    display_string?: string
    type?: number
  } | null
  business?: {
    id?: string
    name?: string
  } | null
  disable_reason?: number
  created_time?: string
}

const AD_ACCOUNT_FIELDS = [
  "id",
  "account_id",
  "name",
  "account_status",
  "currency",
  "timezone_name",
  "balance",
  "amount_spent",
  "spend_cap",
  "min_daily_budget",
  "is_prepay_account",
  "funding_source_details",
  "business",
  "disable_reason",
  "created_time"
].join(",")
type MetaPage = {
  id: string
  name: string
  access_token?: string
  picture?: { data?: { url?: string } }
  instagram_business_account?: {
    id: string
    username?: string
    profile_picture_url?: string
  } | null
}
type LeadForm = { id: string; name: string; status?: string; leads_count?: number }
type LeadValue = { name: string; values?: string[]; value?: string }
type MetaLead = { id: string; created_time?: string; ad_id?: string; campaign_id?: string; field_data?: LeadValue[] }
type AdCampaign = {
  id: string
  name: string
  status?: string
  effective_status?: string
  objective?: string
  created_time?: string
  start_time?: string
  stop_time?: string
  updated_time?: string
  daily_budget?: string
  lifetime_budget?: string
  budget_remaining?: string
  issues_info?: Array<{
    error_code?: number
    error_summary?: string
    error_message?: string
    level?: string
  }>
}
type AdSet = {
  campaign_id: string
  destination_type?: string
  promoted_object?: Record<string, unknown>
}
type Ad = {
  id?: string
  campaign_id: string
  effective_status?: string
  creative?: Record<string, unknown>
}

// Campaigns and performance shown by this route are always fetched from the
// currently scoped Meta ad account. Never provide cross-tenant demo data.
async function getMetaContext() {
  const organizationId = await getOnboardingOrganizationId()
  if (!organizationId) throw new Error("Sign in to continue.")
  const accessToken = await getMetaAccessTokenForPurpose(organizationId, "META_ADS")
  if (!accessToken) throw new Error("Connect your Meta account first.")
  return { organizationId, accessToken }
}

async function getLeadForms(accessToken: string, organizationId: string) {
  const businessId = await resolveWorkspaceBusinessId(organizationId, accessToken)
  const allowedPageIds = businessId ? await workspacePageIds(accessToken, businessId) : new Set<string>()
  let pagesData: MetaPage[] = []
  try {
    const pages = await metaGraph<Edge<MetaPage>>(
      "me/accounts?fields=id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}&limit=100",
      accessToken
    )
    pagesData = (pages.data || []).filter(page => allowedPageIds.has(page.id))
  } catch (err) {
    console.warn("Could not read me/accounts for Meta Pages:", err)
  }

  const errors: string[] = []
  const pageForms = await Promise.all(pagesData.map(async page => {
    try {
      const forms = await metaGraph<Edge<LeadForm>>(
        `${page.id}/leadgen_forms?fields=id,name,status,leads_count&limit=100`, page.access_token || accessToken,
      )
      return forms.data.map(form => ({ ...form, pageId: page.id, pageName: page.name, pageAccessToken: page.access_token }))
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Could not read a Page's Lead Forms.")
      return []
    }
  }))
  return { pages: pagesData, forms: pageForms.flat(), errors }
}

function collectUrls(value: unknown, output: Set<string>, depth = 0) {
  if (depth > 6 || value == null) return
  if (typeof value === "string") {
    if (/^https?:\/\//i.test(value)) output.add(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectUrls(item, output, depth + 1)
    return
  }
  if (typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (/^(link|link_url|object_url|website_url)$/i.test(key) && typeof item === "string" && /^https?:\/\//i.test(item))
        output.add(item)
      else collectUrls(item, output, depth + 1)
    }
  }
}

function fieldsRecord(fields: LeadValue[] = []) {
  return Object.fromEntries(fields.map(field => [
    field.name.toLowerCase(),
    (field.values?.length ? field.values : field.value ? [field.value] : []).join(", "),
  ]))
}

async function getSelectedForm(accessToken: string, formId: string, organizationId: string) {
  const assets = await getLeadForms(accessToken, organizationId)
  const form = assets.forms.find(item => item.id === formId)
  if (!form) throw new Error("That Lead Form is not accessible to this Meta account.")
  return form
}

export async function GET(request: Request) {
  try {
    const session = await getSession()
    const { accessToken, organizationId } = await getMetaContext()
    const url = new URL(request.url)
    const defaults = await getWorkspaceDefaultMetaAssets(organizationId)
    const explicitAccountId = url.searchParams.get("adAccountId") || ""
    const requestedFormId = url.searchParams.get("formId") || ""
    const allowedDatePresets = new Set(["today", "yesterday", "last_7d", "last_14d", "last_30d", "last_90d", "this_month", "last_month", "maximum"])
    const requestedDatePreset = url.searchParams.get("datePreset") || "last_30d"
    if (!allowedDatePresets.has(requestedDatePreset))
      return NextResponse.json({ error: "Choose a supported Meta Insights date range." }, { status: 400 })

    const [accountRows, leadAssets] = await Promise.all([
      metaGraphAll<AdAccount>(`me/adaccounts?fields=${AD_ACCOUNT_FIELDS}&limit=100`, accessToken),
      getLeadForms(accessToken, organizationId),
    ])

    const { accounts, isSuperAdmin } = await getScopedAdAccounts(organizationId, accountRows, session?.user)
    
    const preferredAccountId = explicitAccountId || defaults?.adAccountId || ""
    const adAccount = preferredAccountId ? accounts.find(account => account.id === preferredAccountId) || (explicitAccountId ? undefined : accounts[0]) : accounts[0]
    if (explicitAccountId && !adAccount)
      return NextResponse.json({ error: "That ad account is not accessible to your client workspace." }, { status: 403 })

    let activeAccountProfile: AdAccount | null = adAccount || null
    let campaigns: Array<AdCampaign & {
      campaignType: "CTWA" | "WEBSITE" | "OTHER"
      websiteUrls: string[]
      deliveryStatus: string
      startTime: string | null
      stopTime: string | null
      dailyBudget: string | null
      lifetimeBudget: string | null
      budgetRemaining: string | null
      issuesInfo: any[]
      creative?: any
      targeting?: any
      ads?: any[]
      automation?: any
      metrics: {
        impressions: number
        clicks: number
        spend: string
        reach: number
        frequency: string
        cpc: string
        cpm: string
        ctr: string
        whatsappClicks: number
        websiteClicks: number
        leadsCount: number
        actions?: Array<{ action_type: string; value: string }>
      }
    }> = []
    let pixels: Array<{ id: string; name?: string }> = []
    if (adAccount) {
      const accountPath = adAccount.id
      const [freshProfile, campaignRows, adSetRows, adRows, insightRows, pixelRows] = await Promise.all([
        metaGraph<AdAccount>(`${accountPath}?fields=${AD_ACCOUNT_FIELDS}`, accessToken).catch(() => null),
        metaGraphAll<AdCampaign>(`${accountPath}/campaigns?fields=id,name,status,effective_status,objective,created_time,start_time,stop_time,updated_time,daily_budget,lifetime_budget,budget_remaining,issues_info&limit=100`, accessToken).catch(() => []),
        metaGraphAll<AdSet>(`${accountPath}/adsets?fields=campaign_id,destination_type,promoted_object&limit=200`, accessToken).catch(() => []),
        metaGraphAll<Ad>(`${accountPath}/ads?fields=id,campaign_id,effective_status,creative{link_url,object_url,object_story_spec}&limit=300`, accessToken).catch(() => []),
        metaGraphAll<{
          campaign_id: string
          impressions?: string
          clicks?: string
          spend?: string
          reach?: string
          frequency?: string
          cpc?: string
          cpm?: string
          ctr?: string
          actions?: Array<{ action_type: string; value: string }>
        }>(
          `${accountPath}/insights?level=campaign&fields=campaign_id,impressions,clicks,spend,reach,frequency,cpc,cpm,ctr,actions&date_preset=${requestedDatePreset}&limit=500`, accessToken,
        ).catch(() => []),
        metaGraphAll<{ id: string; name?: string }>(`${accountPath}/adspixels?fields=id,name&limit=100`, accessToken).catch(() => []),
      ])

      if (freshProfile && freshProfile.id) {
        activeAccountProfile = { ...adAccount, ...freshProfile }
      }

      const metricsMap = new Map(insightRows.map(item => [item.campaign_id, item]))
      const adIdsByCampaign = new Map<string, Set<string>>()
      for (const ad of adRows) {
        if (!ad.id) continue
        if (!adIdsByCampaign.has(ad.campaign_id)) adIdsByCampaign.set(ad.campaign_id, new Set())
        adIdsByCampaign.get(ad.campaign_id)!.add(ad.id)
      }
      campaigns = campaignRows.map(campaign => {
        const relatedAdSets = adSetRows.filter(adSet => adSet.campaign_id === campaign.id)
        const relatedAds = adRows.filter(ad => ad.campaign_id === campaign.id)
        const adIds = [...(adIdsByCampaign.get(campaign.id) || [])]
        const urls = new Set<string>()
        for (const ad of relatedAds) collectUrls(ad.creative, urls)
        const clickToWhatsApp = relatedAdSets.some(adSet =>
          /WHATSAPP/i.test(adSet.destination_type || "") ||
          Object.keys(adSet.promoted_object || {}).some(key => /whatsapp/i.test(key)),
        ) || [...urls].some(link => /wa\.me|whatsapp\.com/i.test(link))
        const websiteUrls = [...urls].filter(link => !/wa\.me|whatsapp\.com/i.test(link))
        const metric = metricsMap.get(campaign.id)

        const actions = metric?.actions || []
        const whatsappClicks = Number(actions.find(a => /messaging_connection|messaging_conversation_started/i.test(a.action_type))?.value || 0)
        const websiteClicks = Number(actions.find(a => a.action_type === "link_click")?.value || 0)
        const leadsCount = Number(actions.find(a => /lead/i.test(a.action_type))?.value || 0)

        const impressions = Number(metric?.impressions || 0)
        const clicks = Number(metric?.clicks || 0)
        const reach = Number(metric?.reach || 0)
        const spend = metric?.spend || "0"
        const cpc = metric?.cpc ? Number(metric.cpc).toFixed(2) : clicks > 0 ? (Number(spend) / clicks).toFixed(2) : "0.00"
        const cpm = metric?.cpm ? Number(metric.cpm).toFixed(2) : impressions > 0 ? ((Number(spend) / impressions) * 1000).toFixed(2) : "0.00"
        const ctr = metric?.ctr ? Number(metric.ctr).toFixed(2) : impressions > 0 ? ((clicks / impressions) * 100).toFixed(2) : "0.00"
        const frequency = metric?.frequency ? Number(metric.frequency).toFixed(2) : reach > 0 ? (impressions / reach).toFixed(2) : "1.00"

        return {
          ...campaign,
          adIds,
          campaignType: clickToWhatsApp ? "CTWA" : websiteUrls.length ? "WEBSITE" : "OTHER",
          websiteUrls,
          deliveryStatus: campaign.effective_status || campaign.status || "UNKNOWN",
          startTime: campaign.start_time || campaign.created_time || null,
          stopTime: campaign.stop_time || null,
          dailyBudget: campaign.daily_budget ? (Number(campaign.daily_budget) / 100).toFixed(2) : null,
          lifetimeBudget: campaign.lifetime_budget ? (Number(campaign.lifetime_budget) / 100).toFixed(2) : null,
          budgetRemaining: campaign.budget_remaining ? (Number(campaign.budget_remaining) / 100).toFixed(2) : null,
          issuesInfo: (campaign as any).issues_info || [],
          metrics: {
            impressions,
            clicks,
            spend,
            reach,
            frequency,
            cpc,
            cpm,
            ctr,
            whatsappClicks,
            websiteClicks,
            leadsCount,
            actions,
          },
        }
      })
      pixels = pixelRows
    }

    // Meta is the source of truth for campaign delivery, budgets and metrics.
    // Drafts and campaign automations are returned separately below; they never
    // override live data or invent a campaign that Meta did not return.
    let leads: MetaLead[] = []
    if (requestedFormId) {
      const form = leadAssets.forms.find(item => item.id === requestedFormId)
      if (!form) return NextResponse.json({ error: "That Lead Form is not accessible to this Meta account." }, { status: 403 })
      const leadResult = await metaGraph<Edge<MetaLead>>(
        `${form.id}/leads?fields=id,created_time,ad_id,campaign_id,field_data&limit=100`, form.pageAccessToken || accessToken!,
      )
      leads = leadResult.data
    }

    const draftsKey = `meta_ad_drafts_${organizationId}`
    const automationsKey = `campaign_automations_${organizationId}`
    const icebreakerKey = `icebreaker_analytics_${organizationId}`
    const [draftsSetting, automationsSetting, icebreakerSetting, workflows, templates, allReferrals, allOrders, nativeFlows] = await Promise.all([
      prisma.platformSetting.findUnique({ where: { key: draftsKey } }).catch(() => null),
      prisma.platformSetting.findUnique({ where: { key: automationsKey } }).catch(() => null),
      prisma.platformSetting.findUnique({ where: { key: icebreakerKey } }).catch(() => null),
      prisma.workflow.findMany({
        where: { organizationId },
        select: { id: true, name: true, triggerType: true, replyText: true, status: true },
        orderBy: { updatedAt: "desc" },
      }).catch(() => []),
      prisma.template.findMany({
        where: { organizationId, status: "APPROVED" },
        select: { id: true, name: true, language: true, category: true },
        orderBy: { name: "asc" },
      }).catch(() => []),
      prisma.adReferral.findMany({
        where: { organizationId },
        select: { contactId: true, sourceId: true, ctwaClid: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }).catch(() => []),
      prisma.order.findMany({
        where: { organizationId },
        select: { id: true, contactId: true, total: true, status: true, currency: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }).catch(() => []),
      getOrganizationFlows(organizationId).catch(() => []),
    ])

    const drafts: any[] = draftsSetting?.value
      ? typeof draftsSetting.value === "string"
        ? JSON.parse(draftsSetting.value)
        : draftsSetting.value
      : []

    const automations: Record<string, any> = automationsSetting?.value
      ? typeof automationsSetting.value === "string"
        ? JSON.parse(automationsSetting.value)
        : automationsSetting.value
      : {}

    const icebreakerAnalytics: Record<string, number> = icebreakerSetting?.value
      ? typeof icebreakerSetting.value === "string"
        ? JSON.parse(icebreakerSetting.value)
        : icebreakerSetting.value
      : {}
    // Map referrals by contactId for Closed-Loop ROAS
    const contactToReferralsMap = new Map<string, Array<{ sourceId?: string | null; ctwaClid?: string | null; createdAt: Date }>>()
    for (const ref of allReferrals) {
      if (!contactToReferralsMap.has(ref.contactId)) contactToReferralsMap.set(ref.contactId, [])
      contactToReferralsMap.get(ref.contactId)!.push(ref)
    }

    let totalSpend = 0
    let totalAttributedRevenue = 0
    let totalAttributedOrders = 0

    // Attach automation, analytics and Closed-Loop ROAS to each campaign
    const enrichedCampaigns = campaigns.map(c => {
      const spendNum = Number(c.metrics.spend) || 0
      totalSpend += spendNum

      const campIdStr = String(c.id)
      const campAdIds = new Set(((c as { adIds?: string[] }).adIds || []).map(String))
      let campaignRevenue = 0
      let campaignOrderCount = 0

      for (const order of allOrders) {
        if (!order.contactId) continue
        const refs = contactToReferralsMap.get(order.contactId)
        if (refs && refs.length > 0) {
          // Attribute each sale to the most recent referral before the order;
          // older ad clicks must not claim a later sale as well.
          const lastTouch = refs.find(referral => referral.createdAt <= order.createdAt)
          const refId = lastTouch?.sourceId?.trim()
          const isMatch = Boolean(refId && (refId === campIdStr || campAdIds.has(refId)))
          if (isMatch && isRevenueOrder(order.status) && !isCancelledOrder(order.status)) {
            campaignRevenue += Number(order.total) || 0
            campaignOrderCount++
          }
        }
      }

      totalAttributedRevenue += campaignRevenue
      totalAttributedOrders += campaignOrderCount

      const roasMultiplier = spendNum > 0 ? (campaignRevenue / spendNum) : 0
      const roasDisplay = spendNum > 0 && campaignOrderCount > 0 && campaignRevenue > 0 ? `${roasMultiplier.toFixed(2)}x` : "—"

      return {
        ...c,
        automation: automations[c.id] || null,
        roas: {
          revenue: campaignRevenue,
          ordersCount: campaignOrderCount,
          multiplier: Number(roasMultiplier.toFixed(2)),
          display: roasDisplay,
        },
      }
    })

    const blendedMultiplier = totalSpend > 0 ? (totalAttributedRevenue / totalSpend) : 0
    const [pixelId, capiAccessToken, capiSetting] = await Promise.all([
      getOrganizationPixelId(organizationId),
      getMetaAccessTokenForPurpose(organizationId, "META_ADS").catch(() => null),
      prisma.platformSetting.findUnique({ where: { key: `meta_capi_logs_${organizationId}` }, select: { value: true } }),
    ])
    let capiLogs: Array<Record<string, unknown>> = []
    try {
      const value = capiSetting?.value
      const parsed = typeof value === "string" ? JSON.parse(value) : value
      if (Array.isArray(parsed)) capiLogs = parsed.filter(item => item && typeof item === "object") as Array<Record<string, unknown>>
    } catch { capiLogs = [] }
    const lastSuccessfulCapiEvent = capiLogs.find(item => item.status === "SUCCESS")
    const ctwaAttributedEvents = capiLogs.filter(item => item.status === "SUCCESS" && item.eventName === "Purchase" && item.hasCtwaClid === true
      && !(typeof item.eventId === "string" && item.eventId.startsWith("test_capi_"))).length
    const closedLoopSummary = {
      totalSpend,
      totalRevenue: totalAttributedRevenue,
      totalOrders: totalAttributedOrders,
      blendedRoas: totalSpend > 0 && totalAttributedOrders > 0 && totalAttributedRevenue > 0 ? `${blendedMultiplier.toFixed(2)}x` : "—",
      currency: adAccount?.currency || "INR",
      capiReady: Boolean(pixelId && capiAccessToken),
      pixelId,
      successfulCapiEvents: capiLogs.filter(item => item.status === "SUCCESS").length,
      failedCapiEvents: capiLogs.filter(item => item.status === "FAILED").length,
      ctwaAttributedEvents,
      lastEventSentAt: typeof lastSuccessfulCapiEvent?.timestamp === "string" ? lastSuccessfulCapiEvent.timestamp : null,
    }

    await prisma.metaConnection.updateMany({ where: { organizationId, status: "CONNECTED", authorizationPurpose: "META_ADS" }, data: { lastSyncedAt: new Date() } })
    return NextResponse.json({
      isSuperAdmin,
      adAccounts: accounts,
      selectedAdAccountId: adAccount?.id || "",
      insightsDatePreset: requestedDatePreset,
      selectedPageId: defaults?.pageId || "",
      accountProfile: activeAccountProfile,
      closedLoopSummary,
      icebreakerAnalytics,
      campaigns: enrichedCampaigns,
      drafts,
      campaignAutomations: automations,
      availableWorkflows: workflows,
      availableFlows: nativeFlows,
      availableTemplates: templates,
      pixels,
      pages: leadAssets.pages.map(p => ({
        id: p.id,
        name: p.name,
        picture: p.picture?.data?.url || null,
        instagram: p.instagram_business_account ? {
          id: p.instagram_business_account.id,
          username: p.instagram_business_account.username || null,
          picture: p.instagram_business_account.profile_picture_url || null,
        } : null,
      })),
      whatsAppPhoneNumbers: [],
      metaConnectionStatus: {
        connected: !!accessToken,
        hasFacebookPage: leadAssets.pages.length > 0,
        hasInstagram: leadAssets.pages.some(p => Boolean(p.instagram_business_account?.id)),
        hasWhatsApp: true,
        hasAdAccount: accounts.length > 0,
      },
      leadForms: leadAssets.forms.map(({ id, name, status, leads_count, pageId, pageName }) => ({ id, name, status, leads_count, pageId, pageName })),
      leadFormWarnings: leadAssets.errors,
      selectedFormId: requestedFormId,
      leads: leads.map(lead => ({ id: lead.id, created_time: lead.created_time, campaign_id: lead.campaign_id, fields: fieldsRecord(lead.field_data) })),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load Meta Ads data."
    const status = /sign in/i.test(message) ? 401 : /connect your meta/i.test(message) ? 409 : 502
    return NextResponse.json({ error: message }, { status })
  }
}

const importSchema = z.object({ formId: z.string().regex(/^\d{5,30}$/) })

export async function POST(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const accessToken = await getMetaAccessTokenForPurpose(organizationId, "META_ADS")
    if (!accessToken) return NextResponse.json({ error: "Connect your Meta account first." }, { status: 409 })

    const body = await request.json()

    // 1. SAVE DRAFT
    if (body.action === "save_draft" && body.draft) {
      const draftsKey = `meta_ad_drafts_${organizationId}`
      const existingSetting = await prisma.platformSetting.findUnique({ where: { key: draftsKey } }).catch(() => null)
      let list: any[] = existingSetting?.value
        ? typeof existingSetting.value === "string"
          ? JSON.parse(existingSetting.value)
          : existingSetting.value
        : []

      const draft = {
        ...body.draft,
        id: body.draft.id || `draft_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        updatedAt: new Date().toISOString(),
        status: "DRAFT",
      }

      const existingIndex = list.findIndex(d => d.id === draft.id)
      if (existingIndex >= 0) {
        list[existingIndex] = draft
      } else {
        list.unshift(draft)
      }

      await prisma.platformSetting.upsert({
        where: { key: draftsKey },
        create: { key: draftsKey, value: JSON.stringify(list) },
        update: { value: JSON.stringify(list) },
      })

      return NextResponse.json({ ok: true, draft, message: "Draft saved successfully!" })
    }

    // 2. DELETE DRAFT
    if (body.action === "delete_draft" && body.draftId) {
      const draftsKey = `meta_ad_drafts_${organizationId}`
      const existingSetting = await prisma.platformSetting.findUnique({ where: { key: draftsKey } }).catch(() => null)
      let list: any[] = existingSetting?.value
        ? typeof existingSetting.value === "string"
          ? JSON.parse(existingSetting.value)
          : existingSetting.value
        : []

      list = list.filter(d => d.id !== body.draftId)

      await prisma.platformSetting.upsert({
        where: { key: draftsKey },
        create: { key: draftsKey, value: JSON.stringify(list) },
        update: { value: JSON.stringify(list) },
      })

      return NextResponse.json({ ok: true, message: "Draft deleted." })
    }

    // 3. SAVE CAMPAIGN AUTOMATION (Thank You message, Icebreakers, Flow)
    if (body.action === "save_campaign_automation" && body.campaignId) {
      const automationsKey = `campaign_automations_${organizationId}`
      const existingSetting = await prisma.platformSetting.findUnique({ where: { key: automationsKey } }).catch(() => null)
      let map: Record<string, any> = existingSetting?.value
        ? typeof existingSetting.value === "string"
          ? JSON.parse(existingSetting.value)
          : existingSetting.value
        : {}

      map[body.campaignId] = {
        campaignId: body.campaignId,
        templateName: body.templateName || "",
        templateLanguage: body.templateLanguage || "en",
        thankYouMessage: body.thankYouMessage || "",
        icebreakers: Array.isArray(body.icebreakers) ? body.icebreakers.filter(Boolean) : [],
        workflowId: body.workflowId || "",
        nativeFlowId: body.nativeFlowId || "",
        autoReplyEnabled: body.autoReplyEnabled !== false,
        updatedAt: new Date().toISOString(),
      }

      await prisma.platformSetting.upsert({
        where: { key: automationsKey },
        create: { key: automationsKey, value: JSON.stringify(map) },
        update: { value: JSON.stringify(map) },
      })

      return NextResponse.json({
        ok: true,
        automation: map[body.campaignId],
        message: "Campaign automation (Thank-You message, icebreakers & workflow) saved successfully!",
      })
    }

    // 4. IMPORT LEAD FORM LEADS
    const { formId } = importSchema.parse(body)
    const form = await getSelectedForm(accessToken, formId, organizationId)
    const result = await metaGraph<Edge<MetaLead>>(
      `${form.id}/leads?fields=id,created_time,ad_id,campaign_id,field_data&limit=100`, form.pageAccessToken || accessToken!,
    )

    let imported = 0
    let skipped = 0
    for (const lead of result.data) {
      const fields = fieldsRecord(lead.field_data)
      const phone = fields.phone_number || fields.phone || fields.mobile_number || fields.mobile || ""
      if (!phone) { skipped++; continue }
      const fullName = fields.full_name || fields.name || [fields.first_name, fields.last_name].filter(Boolean).join(" ") || null
      await prisma.contact.upsert({
        where: { organizationId_phone: { organizationId, phone } },
        create: {
          organizationId, phone, name: fullName, email: fields.email || null,
          source: "META_LEAD_FORM", tags: ["meta-lead-form"], optedIn: false,
          metadata: { metaLeadId: lead.id, formId, adId: lead.ad_id || null, campaignId: lead.campaign_id || null,
            createdTime: lead.created_time || null, leadFields: fields },
        },
        update: {
          name: fullName, email: fields.email || null, source: "META_LEAD_FORM",
          metadata: { metaLeadId: lead.id, formId, adId: lead.ad_id || null, campaignId: lead.campaign_id || null,
            createdTime: lead.created_time || null, leadFields: fields },
        },
      })
      imported++
    }

    return NextResponse.json({ ok: true, imported, skipped, total: result.data.length })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not process request." }, { status: (error as { status?: number }).status || 400 })
  }
}

// RUN ADS, EDIT ADS, AND SYNC-AND-RUN WITH META
export async function PATCH(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const accessToken = await getMetaAccessTokenForPurpose(organizationId, "META_ADS").catch(() => null)

    const body = await request.json()
    const { action, campaignId } = body

    if (!campaignId && !body.adSetId) {
      return NextResponse.json({ error: "Missing campaignId or adSetId." }, { status: 400 })
    }

    if ((action === "toggle_status" || action === "sync_and_run" || action === "edit_campaign") && !accessToken) {
      return NextResponse.json({ error: "Connect your Meta account first." }, { status: 409 })
    }

    if (["toggle_status", "sync_and_run", "edit_campaign"].includes(action) && !/^\d+$/.test(String(campaignId || ""))) {
      return NextResponse.json({
        error: "This campaign is not confirmed by Meta. Refresh Ads Manager before making a live change.",
      }, { status: 409 })
    }

    const postMeta = <T>(path: string, payload: Record<string, unknown>) => {
      if (!accessToken) return Promise.reject(new Error("No Meta access token"))
      return metaGraph<T>(path, accessToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
    }

    // Every live mutation must target an ad account that belongs to this client
    // workspace. Do not use a browser-supplied account id as authorization.
    const ensureScopedLiveCampaign = async () => {
      if (!accessToken) throw new Error("No Meta access token")
      const session = await getSession()
      const [campaign, accountResult] = await Promise.all([
        metaGraph<{ id: string; account_id?: string }>(`${campaignId}?fields=id,account_id`, accessToken),
        metaGraphAll<AdAccount>(`me/adaccounts?fields=${AD_ACCOUNT_FIELDS}&limit=100`, accessToken),
      ])
      const { accounts } = await getScopedAdAccounts(organizationId, accountResult, session?.user)
      const normalize = (value?: string | null) => String(value || "").replace(/^act_/, "")
      const accountId = normalize(campaign.account_id)
      const account = accounts.find(item => normalize(item.id || item.account_id) === accountId)
      if (!account) throw new Error("This campaign's ad account is not accessible to your client workspace.")
      if (body.adAccountId && normalize(body.adAccountId) !== accountId)
        throw new Error("The selected ad account does not own this campaign.")
      return account
    }
    const assertActivationReady = async (account: AdAccount) => {
      const approvalsSetting = await prisma.platformSetting.findUnique({ where: { key: `meta_ads_approvals_${organizationId}` }, select: { value: true } })
      const approvals = (approvalsSetting?.value || {}) as Record<string, any>
      const accountId = String(account.id || account.account_id || "")
      if (!approvalMatchesAccount(approvals[String(campaignId)], accountId))
        throw Object.assign(new Error("Approve this campaign for its selected workspace ad account in Ads operations before activating spend."), { status: 409 })
      const current = await metaGraph<AdAccount>(`${account.id}?fields=${AD_ACCOUNT_FIELDS}`, accessToken!)
      const fundingReady = Boolean(current.funding_source_details?.id || current.funding_source_details?.display_string || Number(current.balance || 0) > 0)
      const cap = Number(current.spend_cap || 0), spent = Number(current.amount_spent || 0)
      if (current.account_status !== 1 || !fundingReady || (cap > 0 && spent >= cap))
        throw Object.assign(new Error("Ad account is not eligible to activate: check account status, funding and spend cap."), { status: 409 })
    }

    // Strict path for live delivery: only successful Meta Graph calls are
    // reported as success. The legacy local-cache branches below are bypassed.
    if (["toggle_status", "sync_and_run", "edit_campaign"].includes(action)) {
      const account = await ensureScopedLiveCampaign()

      if (action === "toggle_status" || action === "sync_and_run") {
        const status = action === "sync_and_run" ? "ACTIVE" : body.status === "ACTIVE" ? "ACTIVE" : "PAUSED"
        if (status === "ACTIVE") await assertActivationReady(account)
        if (status === "ACTIVE" && body.campaignType === "INSTAGRAM_DIRECT") {
          const pages = await metaGraph<Edge<MetaPage>>("me/accounts?fields=id,instagram_business_account{id}&limit=100", accessToken!)
          if (!pages.data.some(page => Boolean(page.instagram_business_account?.id))) {
            return NextResponse.json({ error: "Instagram Business Account is not connected. Link it in Meta Business Suite before running Instagram Direct ads.", requiresInstagram: true }, { status: 400 })
          }
        }
        await postMeta(`${campaignId}`, { status })
        return NextResponse.json({ ok: true, status, metaSynced: true, message: status === "ACTIVE" ? "Campaign is running on Meta." : "Campaign is paused on Meta." })
      }

      const immutableFields = ["headline", "primaryText", "destinationUrl", "callToAction", "videoUrl", "posterUrl", "mediaUrl", "mediaType", "cards", "targeting"]
      if (immutableFields.some(field => body[field] !== undefined)) {
        return NextResponse.json({ error: "Creative or targeting changes require the publish-new-ad workflow. This editor only changes live campaign name, status, budget, schedule, and ZKWA automation." }, { status: 409 })
      }
      if (body.status && !["ACTIVE", "PAUSED"].includes(body.status)) return NextResponse.json({ error: "Status must be ACTIVE or PAUSED." }, { status: 400 })
      if (body.status === "ACTIVE") {
        await assertActivationReady(account)
      }
      if (body.dailyBudget !== undefined && (!Number.isFinite(Number(body.dailyBudget)) || Number(body.dailyBudget) <= 0)) return NextResponse.json({ error: "Daily budget must be a positive number." }, { status: 400 })
      if (body.endTime && Number.isNaN(new Date(body.endTime).getTime())) return NextResponse.json({ error: "End time must be a valid date." }, { status: 400 })

      const campaignUpdates: Record<string, unknown> = {}
      if (typeof body.name === "string" && body.name.trim()) campaignUpdates.name = body.name.trim()
      if (body.status) campaignUpdates.status = body.status
      if (Object.keys(campaignUpdates).length) await postMeta(`${campaignId}`, campaignUpdates)
      if (body.dailyBudget !== undefined || body.endTime !== undefined) {
        const adSets = await metaGraph<Edge<{ id: string }>>(`${campaignId}/adsets?fields=id&limit=2`, accessToken!)
        if (adSets.data.length !== 1) return NextResponse.json({ error: "This campaign has multiple ad sets. Edit its budget and schedule from the ad-set view so ZKWA does not change the wrong delivery set." }, { status: 409 })
        const adSetUpdates: Record<string, unknown> = {}
        if (body.dailyBudget !== undefined) adSetUpdates.daily_budget = toMinorUnits(Number(body.dailyBudget), body.currency || account.currency || "INR")
        if (body.endTime !== undefined) adSetUpdates.end_time = body.endTime ? new Date(body.endTime).toISOString() : null
        await postMeta(`${adSets.data[0].id}`, adSetUpdates)
      }
      if (body.automation) {
        const key = `campaign_automations_${organizationId}`
        const setting = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
        const automationMap: Record<string, unknown> = setting?.value && typeof setting.value === "object" ? setting.value as Record<string, unknown> : {}
        automationMap[campaignId] = { campaignId, ...body.automation, updatedAt: new Date().toISOString() }
        const automationValue = JSON.parse(JSON.stringify(automationMap))
        await prisma.platformSetting.upsert({ where: { key }, create: { key, value: automationValue }, update: { value: automationValue } })
      }
      return NextResponse.json({ ok: true, metaSynced: true, message: "Campaign changes were accepted by Meta. Refreshing live delivery data." })
    }

    // 1. TOGGLE CAMPAIGN STATUS (RUN ADS / PAUSE ADS)
    if (action === "toggle_status") {
      const status = body.status === "ACTIVE" ? "ACTIVE" : "PAUSED"
      const isNumericMetaId = /^\d+$/.test(String(campaignId))
      const campaignType = body.campaignType || ""

      // Pre-flight check if activating
      if (status === "ACTIVE" && campaignType === "INSTAGRAM_DIRECT" && isNumericMetaId) {
        const pages = await metaGraph<Edge<MetaPage>>("me/accounts?fields=id,instagram_business_account{id}&limit=10", accessToken!).catch(() => ({ data: [] }))
        const hasIg = pages.data.some(p => Boolean(p.instagram_business_account?.id))
        if (!hasIg && !body.skipCheck) {
          return NextResponse.json({
            error: "Instagram Business Account is not connected. Meta requires a connected Instagram Business account to run Instagram Direct ads. Please link your Instagram account in Meta Business Suite.",
            requiresInstagram: true,
          }, { status: 400 })
        }
      }

      // Update in platform_settings for all campaigns
      const syncedKey = `synced_campaigns_${organizationId}`
      for (const key of [syncedKey]) {
        const setting = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
        if (setting?.value) {
          const list: any[] = typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value
          if (Array.isArray(list)) {
            const idx = list.findIndex(c => c.id === campaignId || c.campaignId === campaignId)
            if (idx !== -1) {
              list[idx].status = status
              list[idx].deliveryStatus = status
              list[idx].effective_status = status
              list[idx].updated_time = new Date().toISOString()
              await prisma.platformSetting.upsert({
                where: { key },
                create: { key, value: list, updatedAt: new Date() },
                update: { value: list, updatedAt: new Date() },
              }).catch(() => null)
            }
          }
        }
      }

      // If live numeric Meta campaign ID, cascade to Meta Graph API
      if (isNumericMetaId && accessToken) {
        await postMeta(`${campaignId}`, { status })

        try {
          const [adSets, ads] = await Promise.all([
            metaGraph<Edge<{ id: string }>>(`${campaignId}/adsets?fields=id&limit=50`, accessToken!).catch(() => ({ data: [] })),
            metaGraph<Edge<{ id: string }>>(`${campaignId}/ads?fields=id&limit=50`, accessToken!).catch(() => ({ data: [] })),
          ])

          await Promise.all([
            ...adSets.data.map(set => postMeta(`${set.id}`, { status })),
            ...ads.data.map(ad => postMeta(`${ad.id}`, { status })),
          ])
        } catch (cascadeError) {
          console.warn("Cascade status update warning:", cascadeError)
        }
      }

      return NextResponse.json({
        ok: true,
        status,
        message: status === "ACTIVE"
          ? "▶ Ad campaign is now RUNNING live."
          : "⏸ Ad campaign has been PAUSED.",
      })
    }

    // 2. EDIT AD CAMPAIGN (Name, Budget, Schedule, Status & Ad Wizard Creatives)
    if (action === "edit_campaign") {
      const syncedKey = `synced_campaigns_${organizationId}`
      
      // Step A: Load existing list or initialize from defaults
      let list: any[] = []
      try {
        const orgSetting = await prisma.platformSetting.findUnique({ where: { key: syncedKey } }).catch(() => null)
        const raw = orgSetting?.value
        if (raw) {
          list = typeof raw === "string" ? JSON.parse(raw) : raw
        }
      } catch (readErr) {
        console.warn("Could not read synced_campaigns:", readErr)
      }

      if (!Array.isArray(list)) list = []

      const idx = list.findIndex(c => c.id === campaignId || c.campaignId === campaignId || (body.name && c.name === body.name))

      const updatedCampaign = idx !== -1 ? { ...list[idx] } : {
        id: campaignId,
        name: body.name || "Campaign",
        campaignType: body.campaignType || (body.destinationUrl ? "WEBSITE" : "CTWA"),
        deliveryStatus: body.status || "ACTIVE",
        status: body.status || "ACTIVE",
        effective_status: body.status || "ACTIVE",
        dailyBudget: Number(body.dailyBudget) || 0,
        stop_time: body.endTime || null,
        stopTime: body.endTime || null,
        metrics: {
          impressions: 0,
          clicks: 0,
          spend: "0",
          reach: 0,
          frequency: "0.00",
          cpc: "0.00",
          cpm: "0.00",
          ctr: "0.00",
          whatsappClicks: 0,
          websiteClicks: 0,
          leadsCount: 0,
        }
      }

      if (body.name) updatedCampaign.name = body.name.trim()
      if (body.status) {
        updatedCampaign.status = body.status
        updatedCampaign.deliveryStatus = body.status
        updatedCampaign.effective_status = body.status
      }
      if (body.dailyBudget !== undefined) {
        updatedCampaign.dailyBudget = Number(body.dailyBudget)
      }
      if (body.endTime !== undefined) {
        updatedCampaign.stop_time = body.endTime
        updatedCampaign.stopTime = body.endTime
      }
      if (body.campaignType) {
        updatedCampaign.campaignType = body.campaignType
      }

      // Update creative object
      updatedCampaign.creative = {
        ...(updatedCampaign.creative || {}),
        headline: body.headline ?? updatedCampaign.creative?.headline,
        primaryText: body.primaryText ?? updatedCampaign.creative?.primaryText,
        destinationUrl: body.destinationUrl ?? updatedCampaign.creative?.destinationUrl,
        callToAction: body.callToAction ?? updatedCampaign.creative?.callToAction,
        videoUrl: body.videoUrl !== undefined ? body.videoUrl : updatedCampaign.creative?.videoUrl,
        posterUrl: body.posterUrl !== undefined ? body.posterUrl : updatedCampaign.creative?.posterUrl,
        mediaUrl: body.mediaUrl !== undefined ? body.mediaUrl : updatedCampaign.creative?.mediaUrl,
        mediaType: body.mediaType ?? updatedCampaign.creative?.mediaType,
        cards: body.cards !== undefined ? body.cards : updatedCampaign.creative?.cards,
      }

      if (body.destinationUrl) {
        updatedCampaign.websiteUrls = [body.destinationUrl]
      }

      // Update targeting
      if (body.targeting) {
        updatedCampaign.targeting = {
          ...(updatedCampaign.targeting || {}),
          ...body.targeting
        }
      }

      // Update automation (Thank-You message, icebreakers, workflow)
      if (body.automation) {
        updatedCampaign.automation = {
          ...(updatedCampaign.automation || {}),
          ...body.automation,
        }
        const automationsKey = `campaign_automations_${organizationId}`
        try {
          const existingSetting = await prisma.platformSetting.findUnique({ where: { key: automationsKey } }).catch(() => null)
          let map: Record<string, any> = existingSetting?.value
            ? typeof existingSetting.value === "string"
              ? JSON.parse(existingSetting.value)
              : existingSetting.value
            : {}
          map[campaignId] = {
            campaignId,
            ...body.automation,
            updatedAt: new Date().toISOString(),
          }
          await prisma.platformSetting.upsert({
            where: { key: automationsKey },
            create: { key: automationsKey, value: JSON.stringify(map) },
            update: { value: JSON.stringify(map) },
          }).catch(() => null)
        } catch (autoErr) {
          console.warn("Could not save campaign automation:", autoErr)
        }
      }

      // Update ads[0]
      if (!Array.isArray(updatedCampaign.ads) || updatedCampaign.ads.length === 0) {
        updatedCampaign.ads = [{}]
      }
      updatedCampaign.ads[0] = {
        ...updatedCampaign.ads[0],
        headline: body.headline ?? updatedCampaign.ads[0].headline,
        primaryText: body.primaryText ?? updatedCampaign.ads[0].primaryText,
        destinationUrl: body.destinationUrl ?? updatedCampaign.ads[0].destinationUrl,
        callToAction: body.callToAction ?? updatedCampaign.ads[0].callToAction,
        videoUrl: body.videoUrl !== undefined ? body.videoUrl : updatedCampaign.ads[0].videoUrl,
        posterUrl: body.posterUrl !== undefined ? body.posterUrl : updatedCampaign.ads[0].posterUrl,
        status: body.status ?? updatedCampaign.ads[0].status,
      }
      updatedCampaign.updated_time = new Date().toISOString()

      if (idx !== -1) {
        list[idx] = updatedCampaign
      } else {
        list.unshift(updatedCampaign)
      }

      // Persist only to the current organization key.
      try {
        await prisma.platformSetting.upsert({
          where: { key: syncedKey },
          create: { key: syncedKey, value: list, updatedAt: new Date() },
          update: { value: list, updatedAt: new Date() },
        })
      } catch (saveErr) {
        console.error("Failed to persist platformSetting for campaign edit:", saveErr)
      }

      // Step B: Also attempt Meta Graph API live update if accessToken and numeric ID are present
      let metaSynced = false
      if (accessToken && /^\d+$/.test(String(campaignId))) {
        try {
          const updates: Record<string, unknown> = {}
          if (body.name && typeof body.name === "string") updates.name = body.name.trim()
          if (body.status && (body.status === "ACTIVE" || body.status === "PAUSED")) updates.status = body.status

          if (Object.keys(updates).length > 0) {
            await postMeta(`${campaignId}`, updates)
            metaSynced = true
          }

          // If updating daily budget or end time, update primary ad set
          if (body.dailyBudget || body.endTime) {
            const adSets = await metaGraph<Edge<{ id: string; daily_budget?: string }>>(`${campaignId}/adsets?fields=id,daily_budget&limit=1`, accessToken).catch(() => ({ data: [] }))
            const targetAdSet = adSets.data[0]
            if (targetAdSet) {
              const adSetPayload: Record<string, unknown> = {}
              if (body.dailyBudget) {
                adSetPayload.daily_budget = toMinorUnits(Number(body.dailyBudget), body.currency || "INR")
              }
              if (body.endTime) {
                adSetPayload.end_time = new Date(body.endTime).toISOString()
              }
              if (Object.keys(adSetPayload).length > 0) {
                await postMeta(`${targetAdSet.id}`, adSetPayload)
                metaSynced = true
              }
            }
          }
        } catch (metaErr) {
          console.warn("Meta Graph API live campaign edit attempt:", metaErr)
        }
      }

      return NextResponse.json({
        ok: true,
        campaign: updatedCampaign,
        metaSynced,
        message: metaSynced
          ? "Ad Wizard creative and campaign details successfully updated & synced with Meta!"
          : "Ad Wizard creative and campaign details successfully updated and saved in workspace!",
      })
    }

    // 3. SYNC WITH META AD ACCOUNT THEN RUN ADS
    if (action === "sync_and_run") {
      const adAccountId = body.adAccountId || ""
      const isNumericMetaId = /^\d+$/.test(String(campaignId))
      const campaignType = body.campaignType || ""

      // Step A: Pre-flight verify Facebook Page and Instagram according to Ad Type
      if (campaignType === "INSTAGRAM_DIRECT") {
        const pages = await metaGraph<Edge<MetaPage>>("me/accounts?fields=id,instagram_business_account{id}&limit=10", accessToken!).catch(() => ({ data: [] }))
        const hasIg = pages.data.some(p => Boolean(p.instagram_business_account?.id))
        if (!hasIg && !body.skipCheck && isNumericMetaId) {
          return NextResponse.json({
            error: "Instagram Business Account is not connected. Meta requires a connected Instagram Business account to run Instagram Direct ads. Please link your Instagram account in Meta Business Suite.",
            requiresInstagram: true,
          }, { status: 400 })
        }
      }

      // Step B: Pre-flight verify the Meta ad account
      if (adAccountId && isNumericMetaId) {
        try {
          const accountDetails = await metaGraph<{
            id: string
            account_status: number
            currency: string
            balance: string
            spend_cap: string
            amount_spent: string
            funding_source_details?: { display_string?: string }
          }>(`${adAccountId}?fields=id,account_status,currency,balance,spend_cap,amount_spent,funding_source_details`, accessToken!)

          if (accountDetails.account_status === 2) {
            throw new Error("Ad Account is DISABLED by Meta. Check Meta Business Settings policy issues before running ads.")
          }
          if (accountDetails.account_status === 3) {
            throw new Error("Ad Account has UNSETTLED billing. Settle invoices on Meta before running ads.")
          }
          if (accountDetails.spend_cap && Number(accountDetails.spend_cap) > 0 && Number(accountDetails.amount_spent) >= Number(accountDetails.spend_cap)) {
            throw new Error(`Account Spend Cap (${accountDetails.currency} ${Number(accountDetails.spend_cap) / 100}) reached on Meta. Increase spend cap in Meta Ad Account settings.`)
          }
        } catch (accErr: any) {
          if (accErr?.message?.includes("DISABLED") || accErr?.message?.includes("UNSETTLED") || accErr?.message?.includes("Spend Cap")) {
            throw accErr
          }
          console.warn("Preflight ad account check warning:", accErr)
        }
      }

      // Step C: Update status in platform_settings for all campaigns
      const syncedKey = `synced_campaigns_${organizationId}`
      for (const key of [syncedKey]) {
        const setting = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
        if (setting?.value) {
          const list: any[] = typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value
          if (Array.isArray(list)) {
            const idx = list.findIndex(c => c.id === campaignId || c.campaignId === campaignId)
            if (idx !== -1) {
              list[idx].status = "ACTIVE"
              list[idx].deliveryStatus = "ACTIVE"
              list[idx].effective_status = "ACTIVE"
              list[idx].updated_time = new Date().toISOString()
              await prisma.platformSetting.upsert({
                where: { key },
                create: { key, value: list, updatedAt: new Date() },
                update: { value: list, updatedAt: new Date() },
              }).catch(() => null)
            }
          }
        }
      }

      // Step D: If live numeric Meta campaign ID, cascade to Meta Graph API
      if (isNumericMetaId && accessToken) {
        await postMeta(`${campaignId}`, { status: "ACTIVE" })

        try {
          const [adSets, ads] = await Promise.all([
            metaGraph<Edge<{ id: string }>>(`${campaignId}/adsets?fields=id&limit=50`, accessToken!).catch(() => ({ data: [] })),
            metaGraph<Edge<{ id: string }>>(`${campaignId}/ads?fields=id&limit=50`, accessToken!).catch(() => ({ data: [] })),
          ])

          await Promise.all([
            ...adSets.data.map(set => postMeta(`${set.id}`, { status: "ACTIVE" })),
            ...ads.data.map(ad => postMeta(`${ad.id}`, { status: "ACTIVE" })),
          ])
        } catch (err) {
          console.warn("Cascade sync_and_run warning:", err)
        }
      }

      return NextResponse.json({
        ok: true,
        status: "ACTIVE",
        message: "⚡ Ad account verified & synced! Campaign is now RUNNING live on Meta.",
      })
    }

    return NextResponse.json({ error: `Unknown action '${action}'` }, { status: 400 })
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Failed to update ad on Meta.",
    }, { status: (error as { status?: number }).status || 400 })
  }
}
