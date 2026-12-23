import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessTokenForPurpose, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { getSession } from "@/lib/auth/session"
import { requireMember } from "@/lib/auth/member"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { resolveWorkspaceBusinessId, workspacePageIds } from "@/lib/meta/workspace-assets"
import { getWorkspaceDefaultMetaAssets } from "@/lib/meta/workspace-default-assets"
import { metaGraph, metaGraphAll } from "@/lib/meta/graph"
import { AD_TYPES, SPECIAL_CATEGORIES, buildTargeting, toMinorUnits, type AdType } from "@/lib/meta/ads"
import { approvalMatchesAccount } from "@/lib/meta/ads-approvals"

export const runtime = "nodejs"
export const maxDuration = 60

type Edge<T> = { data: T[] }
type Page = { id: string; name: string; access_token?: string; picture?: { data?: { url?: string } }; instagram_business_account?: { id: string; username?: string; profile_picture_url?: string } }

async function context() {
  const organizationId = await getOnboardingOrganizationId()
  if (!organizationId) throw Object.assign(new Error("Sign in to continue."), { status: 401 })
  const accessToken = await getMetaAccessTokenForPurpose(organizationId, "META_ADS")
  if (!accessToken) throw Object.assign(new Error("Connect Facebook first."), { status: 409 })
  return { organizationId, accessToken }
}

function failure(error: unknown) {
  const status = (error as { status?: number })?.status || 400
  return NextResponse.json({ error: error instanceof Error ? error.message : "Request failed." }, { status })
}

// Everything the wizard needs: ad accounts, Pages (with linked Instagram), Lead Forms, WhatsApp numbers and permissions.
export async function GET() {
  try {
    const session = await getSession()
    const { organizationId, accessToken } = await context()
    const [permissions, accountRows, pages, phones] = await Promise.all([
      metaGraph<Edge<{ permission: string; status: string }>>("me/permissions", accessToken).catch(() => ({ data: [] })),
      metaGraphAll<{ id: string; name?: string; account_status?: number; currency?: string; timezone_name?: string }>(
        "me/adaccounts?fields=id,name,account_status,currency,timezone_name&limit=100", accessToken).catch(() => []),
      metaGraphAll<Page>("me/accounts?fields=id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}&limit=100", accessToken)
        .catch(() => [] as Page[]),
      prisma.phoneNumber.findMany({ where: { status: "CONNECTED", waba: { organizationId, status: "CONNECTED" } }, select: { phoneNumber: true, displayName: true } }),
    ])
    const businessId = await resolveWorkspaceBusinessId(organizationId, accessToken)
    const defaults = await getWorkspaceDefaultMetaAssets(organizationId)
    const businessesCount = businessId ? 1 : (await metaGraph<Edge<{ id: string }>>("me/businesses?fields=id&limit=2", accessToken).catch(() => ({ data: [] }))).data.length
    const allowedPageIds = businessId ? await workspacePageIds(accessToken, businessId) : new Set<string>()
    const workspacePages = businessId
      ? pages.filter(page => allowedPageIds.has(page.id) || (defaults?.pageId && page.id === defaults.pageId))
      : businessesCount === 0
      ? pages
      : defaults?.pageId
      ? pages.filter(page => page.id === defaults.pageId)
      : []
    const { accounts, isSuperAdmin } = await getScopedAdAccounts(organizationId, accountRows, session?.user)
    const granted = new Set(permissions.data.filter(item => item.status === "granted").map(item => item.permission))
    const missing = ["ads_management", "pages_manage_ads", "pages_show_list"].filter(scope => !granted.has(scope))
    const leadForms = await Promise.all(workspacePages.map(page =>
      metaGraphAll<{ id: string; name: string; status?: string }>(`${page.id}/leadgen_forms?fields=id,name,status&limit=50`, page.access_token || accessToken)
        .then(forms => forms.filter(form => form.status !== "ARCHIVED").map(form => ({ id: form.id, name: form.name, pageId: page.id })))
        .catch(() => [])))
    return NextResponse.json({
      isSuperAdmin,
      needsPortfolioSelection: !businessId && businessesCount > 1,
      missingPermissions: missing,
      adAccounts: accounts.map(account => ({ id: account.id, name: account.name || account.id, currency: account.currency || "INR",
        timezone: account.timezone || null, active: account.active !== false })),
      defaultPageId: defaults?.pageId || "",
      defaultAdAccountId: defaults?.adAccountId || "",
      pages: workspacePages.map(page => ({ id: page.id, name: page.name, picture: page.picture?.data?.url || null,
        instagram: page.instagram_business_account ? { id: page.instagram_business_account.id, username: page.instagram_business_account.username || null,
          picture: page.instagram_business_account.profile_picture_url || null } : null })),
      leadForms: leadForms.flat(),
      whatsappNumbers: phones,
      types: AD_TYPES,
    })
  } catch (error) { return failure(error) }
}

const locationSchema = z.object({ key: z.string().min(1).max(40), name: z.string().max(200), type: z.enum(["country", "region", "city"]), countryCode: z.string().optional() })
const carouselCardSchema = z.object({
  headline: z.string().trim().min(1).max(255),
  description: z.string().trim().max(255).default(""),
  imageUrl: z.string().trim().url().refine(value => /^https:\/\//i.test(value), "Carousel images must use HTTPS"),
  destinationUrl: z.string().trim().url().optional().or(z.literal("")),
  callToAction: z.string().min(2).max(40).optional(),
})
const createSchema = z.object({
  adType: z.enum(["WHATSAPP", "INSTAGRAM_DIRECT", "WEBSITE", "LEAD_FORM"]),
  name: z.string().trim().min(2).max(120),
  adAccountId: z.string().regex(/^act_\d+$/),
  pageId: z.string().regex(/^\d+$/),
  whatsappNumber: z.string().trim().max(24).optional().or(z.literal("")),
  instagramUserId: z.string().regex(/^\d+$/).optional().or(z.literal("")),
  targeting: z.object({
    locations: z.array(locationSchema).max(25),
    ageMin: z.number().int().min(18).max(65), ageMax: z.number().int().min(18).max(65),
    gender: z.enum(["ALL", "MALE", "FEMALE"]),
    platforms: z.array(z.enum(["facebook", "instagram"])).min(1),
    specialCategory: z.enum(SPECIAL_CATEGORIES),
    audienceStrategy: z.enum(["ADVANTAGE_PLUS", "CUSTOM_AUDIENCE", "LOOKALIKE"]).optional(),
    customAudienceId: z.string().optional(),
    placementMode: z.enum(["ADVANTAGE_PLUS", "MANUAL"]).optional(),
    selectedPlacements: z.array(z.enum(["instagram_reels", "instagram_stories", "instagram_feed", "facebook_feed", "facebook_reels", "facebook_stories"])).max(6).optional(),
  }),
  dailyBudget: z.number().positive().max(10_000_000),
  startTime: z.string().datetime({ offset: true }).optional().or(z.literal("")),
  endTime: z.string().datetime({ offset: true }).optional().or(z.literal("")),
  runLive: z.boolean().optional(),
  creative: z.object({
    primaryText: z.string().trim().min(1).max(2000),
    headline: z.string().trim().max(255).default(""),
    description: z.string().trim().max(255).default(""),
    websiteUrl: z.string().trim().url().optional().or(z.literal("")),
    callToAction: z.string().min(2).max(40),
    leadFormId: z.string().regex(/^\d+$/).optional().or(z.literal("")),
    imageBase64: z.string().max(7_500_000).optional().default(""),
    imageName: z.string().max(200).default("ad-image.jpg"),
    format: z.enum(["single", "carousel"]).optional().default("single"),
    cards: z.array(carouselCardSchema).min(2).max(10).optional(),
  }),
})

// Creates campaign → ad set → image → creative → ad, all PAUSED. Rolls the campaign back if any step fails.
export async function POST(request: Request) {
  let campaignId: string | null = null
  let accessToken = ""
  try {
    await requireMember({ manager: true })
    const session = await getSession()
    const ctx = await context()
    accessToken = ctx.accessToken
    const input = createSchema.parse(await request.json())
    if (input.runLive) return NextResponse.json({ error: "New campaigns must be created paused. Approve the campaign in Ads operations, then activate it after account readiness checks." }, { status: 409 })
    const campaignTargeting = buildTargeting(input.targeting, input.adType as AdType)
    if (input.targeting.placementMode === "MANUAL" && !(campaignTargeting as { publisher_platforms?: string[] }).publisher_platforms?.length)
      return NextResponse.json({ error: "Choose at least one manual placement available on the selected platform." }, { status: 400 })

    // Enforce that client tenants cannot create ads in another client's ad account
    const accountsResult = await metaGraphAll<{ id: string; name?: string }>("me/adaccounts?fields=id,name&limit=100", accessToken).catch(() => [])
    const { accounts, isSuperAdmin } = await getScopedAdAccounts(ctx.organizationId, accountsResult, session?.user)
    if (!isSuperAdmin && !accounts.some(acc => acc.id === input.adAccountId)) {
      return NextResponse.json({ error: "Unauthorized ad account: You can only create campaigns in your workspace's assigned ad account." }, { status: 403 })
    }

    // Do not trust a page or Instagram ID supplied by the browser. It must be
    // accessible through the Meta connection belonging to this workspace.
    const pages = await metaGraphAll<Page>(
      "me/accounts?fields=id,name,access_token,instagram_business_account{id}&limit=100",
      accessToken,
    ).catch(() => [] as Page[])
    const businessId = await resolveWorkspaceBusinessId(ctx.organizationId, accessToken)
    const defaults = await getWorkspaceDefaultMetaAssets(ctx.organizationId)
    const businessesCount = businessId ? 1 : (await metaGraph<Edge<{ id: string }>>("me/businesses?fields=id&limit=2", accessToken).catch(() => ({ data: [] }))).data.length
    const allowedPageIds = businessId ? await workspacePageIds(accessToken, businessId) : new Set<string>()
    const selectedPage = pages.find(page => {
      if (page.id !== input.pageId) return false
      if (businessId) return allowedPageIds.has(page.id) || (defaults?.pageId && page.id === defaults.pageId)
      if (businessesCount === 0) return true
      return Boolean(defaults?.pageId && page.id === defaults.pageId)
    })
    if (!selectedPage) {
      return NextResponse.json({
        error: !businessId && businessesCount > 1
          ? "Select your client's Meta Business Portfolio in Meta Setup before choosing a Facebook Page."
          : "Unauthorized Facebook Page: reconnect Meta or select a Page assigned to this workspace.",
      }, { status: 403 })
    }
    if (input.instagramUserId && selectedPage.instagram_business_account?.id !== input.instagramUserId) {
      return NextResponse.json({ error: "The selected Instagram account is not linked to the selected Facebook Page." }, { status: 400 })
    }
    if (input.adType === "LEAD_FORM") {
      const forms = await metaGraphAll<{ id: string }>(
        `${selectedPage.id}/leadgen_forms?fields=id&limit=100`, selectedPage.access_token || accessToken,
      ).catch(() => [])
      if (!forms.some(form => form.id === input.creative.leadFormId)) {
        return NextResponse.json({ error: "The selected Lead Form does not belong to the selected Facebook Page." }, { status: 403 })
      }
    }

    const type = AD_TYPES[input.adType as AdType]
    if (input.targeting.ageMin > input.targeting.ageMax) return NextResponse.json({ error: "Minimum age must be below maximum age." }, { status: 400 })
    if (input.adType === "WEBSITE" && !input.creative.websiteUrl) return NextResponse.json({ error: "Add the website URL people should visit." }, { status: 400 })
    if (input.adType === "LEAD_FORM" && !input.creative.leadFormId) return NextResponse.json({ error: "Choose a Lead Form." }, { status: 400 })
    if (input.adType === "INSTAGRAM_DIRECT" && !input.instagramUserId) return NextResponse.json({ error: "This Page has no linked Instagram account." }, { status: 400 })
    if (!type.ctas.some(cta => cta.value === input.creative.callToAction)) return NextResponse.json({ error: "Choose a valid button." }, { status: 400 })
    if (input.creative.format === "carousel" && (!input.creative.cards || input.creative.cards.length < 2)) return NextResponse.json({ error: "Add at least two complete carousel cards." }, { status: 400 })
    if (input.creative.format === "single" && !input.creative.imageBase64) return NextResponse.json({ error: "Upload an image before creating a single-image ad." }, { status: 400 })

    const account = await metaGraph<{ currency?: string }>(`${input.adAccountId}?fields=currency`, accessToken)
    const post = <T>(path: string, body: Record<string, unknown>) => metaGraph<T>(path, accessToken, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })

    const targetStatus = input.runLive ? "ACTIVE" : "PAUSED"

    const campaign = await post<{ id: string }>(`${input.adAccountId}/campaigns`, {
      name: input.name, objective: type.objective, status: targetStatus,
      special_ad_categories: input.targeting.specialCategory === "NONE" ? [] : [input.targeting.specialCategory],
      is_adset_budget_sharing_enabled: false,
    })
    campaignId = campaign.id

    const start = input.startTime ? new Date(input.startTime) : new Date(Date.now() + 10 * 60_000)
    const cleanWhatsApp = (input.whatsappNumber || "").replace(/[^\d]/g, "")
    const promotedObject: Record<string, unknown> = input.adType === "WHATSAPP" && cleanWhatsApp
      ? { page_id: input.pageId, whatsapp_phone_number: cleanWhatsApp }
      : { page_id: input.pageId }
    const adSet = await post<{ id: string }>(`${input.adAccountId}/adsets`, {
      name: `${input.name} · Ad set`, campaign_id: campaign.id, status: targetStatus,
      daily_budget: toMinorUnits(input.dailyBudget, account.currency || "INR"),
      billing_event: "IMPRESSIONS", optimization_goal: type.optimizationGoal, bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      destination_type: type.destinationType, promoted_object: promotedObject,
      targeting: campaignTargeting,
      start_time: start.toISOString(), ...(input.endTime ? { end_time: new Date(input.endTime).toISOString() } : {}),
    })

    const cta = input.creative.callToAction
    let linkData: Record<string, unknown>

    if (input.creative.format === "carousel" && Array.isArray(input.creative.cards) && input.creative.cards.length > 0) {
      const isWhatsApp = input.adType === "WHATSAPP"
      const isInstagram = input.adType === "INSTAGRAM_DIRECT"
      const defaultLink = isWhatsApp
        ? "https://api.whatsapp.com/send"
        : isInstagram
        ? "https://www.instagram.com/"
        : input.creative.websiteUrl

      linkData = {
        message: input.creative.primaryText,
        link: defaultLink,
        child_attachments: input.creative.cards.map((card: any) => {
          const cardLink = isWhatsApp
            ? "https://api.whatsapp.com/send"
            : isInstagram
            ? "https://www.instagram.com/"
            : (card.destinationUrl || input.creative.websiteUrl)

          const cardCta = isWhatsApp
            ? { type: cta, value: { app_destination: "WHATSAPP" } }
            : isInstagram
            ? { type: cta, value: { app_destination: "INSTAGRAM_DIRECT" } }
            : { type: cta, value: { link: cardLink } }

          return {
            name: card.headline || "Product",
            description: card.description || "",
            link: cardLink,
            picture: card.imageUrl,
            call_to_action: cardCta,
          }
        }),
      }
    } else {
      const upload = await post<{ images?: Record<string, { hash: string }> }>(`${input.adAccountId}/adimages`, {
        bytes: input.creative.imageBase64.replace(/^data:image\/\w+;base64,/, ""), name: input.creative.imageName })
      const imageHash = Object.values(upload.images || {})[0]?.hash
      if (!imageHash) throw new Error("Meta didn't accept the image.")

      linkData = { message: input.creative.primaryText, image_hash: imageHash,
        ...(input.creative.headline ? { name: input.creative.headline } : {}), ...(input.creative.description ? { description: input.creative.description } : {}) }
      if (input.adType === "WHATSAPP") Object.assign(linkData, { link: "https://api.whatsapp.com/send",
        call_to_action: { type: cta, value: { app_destination: "WHATSAPP" } } })
      if (input.adType === "INSTAGRAM_DIRECT") Object.assign(linkData, { link: "https://www.instagram.com/",
        call_to_action: { type: cta, value: { app_destination: "INSTAGRAM_DIRECT" } } })
      if (input.adType === "WEBSITE") Object.assign(linkData, { link: input.creative.websiteUrl, call_to_action: { type: cta, value: { link: input.creative.websiteUrl } } })
      if (input.adType === "LEAD_FORM") Object.assign(linkData, { link: "https://fb.me/", call_to_action: { type: cta, value: { lead_gen_form_id: input.creative.leadFormId } } })
    }

    const creative = await post<{ id: string }>(`${input.adAccountId}/adcreatives`, {
      name: `${input.name} · Creative`,
      object_story_spec: { page_id: input.pageId, ...(input.instagramUserId ? { instagram_user_id: input.instagramUserId } : {}), link_data: linkData },
    })
    const ad = await post<{ id: string }>(`${input.adAccountId}/ads`, {
      name: `${input.name} · Ad`, adset_id: adSet.id, creative: { creative_id: creative.id }, status: targetStatus })

    const accountNumber = input.adAccountId.replace("act_", "")
    return NextResponse.json({ ok: true, campaignId: campaign.id, adSetId: adSet.id, adId: ad.id, creativeId: creative.id,
      status: targetStatus,
      adsManagerUrl: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${accountNumber}&selected_campaign_ids=${campaign.id}`,
      message: input.runLive
        ? "🚀 Ad successfully synchronized with Meta and is now RUNNING live!"
        : "Ad created as paused. Review it, then activate to start spending." }, { status: 201 })
  } catch (error) {
    // Don't leave a half-built campaign behind in the customer's ad account.
    if (campaignId && accessToken) await metaGraph(campaignId, accessToken, { method: "DELETE" }).catch(() => null)
    if (error instanceof z.ZodError) return NextResponse.json({ error: `${error.issues[0]?.path.join(".")}: ${error.issues[0]?.message}` }, { status: 400 })
    return failure(error)
  }
}

const activateSchema = z.object({ campaignId: z.string().regex(/^\d+$/), adSetId: z.string().regex(/^\d+$/), adId: z.string().regex(/^\d+$/),
  action: z.enum(["activate", "pause"]) })

// Turns the created campaign, ad set and ad on (spends money) or off.
export async function PATCH(request: Request) {
  try {
    const member = await requireMember({ manager: true })
    const { accessToken } = await context()
    const input = activateSchema.parse(await request.json())
    const status = input.action === "activate" ? "ACTIVE" : "PAUSED"
    const session = await getSession()
    const campaign = await metaGraph<{ id: string; account_id?: string }>(`${input.campaignId}?fields=id,account_id`, accessToken)
    const normalize = (value?: string) => String(value || "").replace(/^act_/, "")
    const liveAccounts = await metaGraphAll<{ id: string; name?: string }>("me/adaccounts?fields=id,name&limit=100", accessToken)
    const scoped = await getScopedAdAccounts(member.organizationId, liveAccounts, session?.user)
    const accountId = normalize(campaign.account_id)
    const account = scoped.accounts.find(item => normalize(item.id) === accountId)
    if (!account) return NextResponse.json({ error: "This campaign's ad account is not accessible to the active workspace." }, { status: 403 })
    if (input.action === "activate") {
      const setting = await prisma.platformSetting.findUnique({ where: { key: `meta_ads_approvals_${member.organizationId}` }, select: { value: true } })
      const approvals = (setting?.value || {}) as Record<string, any>
      if (!approvalMatchesAccount(approvals[input.campaignId], account.id))
        return NextResponse.json({ error: "Approve this campaign for the selected ad account in Ads operations before activating spend." }, { status: 409 })
      const liveAccount = await metaGraph<{ account_status?: number; balance?: string; spend_cap?: string; amount_spent?: string; funding_source_details?: { id?: string; display_string?: string } | null }>(`${account.id}?fields=account_status,balance,spend_cap,amount_spent,funding_source_details`, accessToken)
      const fundingReady = Boolean(liveAccount.funding_source_details?.id || liveAccount.funding_source_details?.display_string || Number(liveAccount.balance || 0) > 0)
      const cap = Number(liveAccount.spend_cap || 0) / 100
      const spent = Number(liveAccount.amount_spent || 0) / 100
      if (liveAccount.account_status !== 1 || !fundingReady || (cap > 0 && spent >= cap))
        return NextResponse.json({ error: "Ad account is not eligible to activate: check account status, funding and spend cap." }, { status: 409 })
    }
    const ids = input.action === "activate" ? [input.campaignId, input.adSetId, input.adId] : [input.adId, input.adSetId, input.campaignId]
    try {
      for (const id of ids)
        await metaGraph(id, accessToken, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) })
    } catch (error) {
      if (input.action === "activate") await Promise.all(ids.map(id => metaGraph(id, accessToken, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "PAUSED" }) }).catch(() => null)))
      throw error
    }
    await prisma.auditLog.create({ data: { organizationId: member.organizationId, userId: member.userId, actorType: "USER",
      action: `META_AD_${input.action.toUpperCase()}`, resource: "Campaign", resourceId: input.campaignId,
      metadata: { adAccountId: account.id, adSetId: input.adSetId, adId: input.adId } } })
    return NextResponse.json({ ok: true, status, message: status === "ACTIVE" ? "Ad is live and will start delivering after Meta's review." : "Ad paused." })
  } catch (error) { return failure(error) }
}
