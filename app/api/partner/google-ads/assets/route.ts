import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { googleAdsMutate, googleAdsRequest, refreshGoogleAdsToken } from "@/lib/google-ads/api"
import { partnerAccountAllowed, partnerClientScope, requirePartner } from "@/lib/partners/partners"
import { sessionUser, fail } from "@/lib/partners/http"

export const dynamic = "force-dynamic"
type Batch<T> = Array<{ results?: T[] }>
type AssetRow = { campaign?: { id: string; status?: string }; adGroup?: { id: string; name: string; status: string }; adGroupAd?: { resourceName?: string; status: string; ad?: { id: string; type: string; finalUrls?: string[]; responsiveSearchAd?: { headlines?: { text: string }[]; descriptions?: { text: string }[] } } } }

const context = z.object({ clientId: z.string().min(1), customerId: z.string().regex(/^\d{10}$/), campaignId: z.string().regex(/^\d+$/) })

async function authorize(input: z.infer<typeof context>) {
  const user = await sessionUser()
  const partner = await requirePartner(user.id, { active: true, permission: "campaigns.manage" })
  const client = await prisma.organization.findFirst({ where: { id: input.clientId, partnerId: partner.id }, select: { id: true } })
  if (!client) throw new Error("Client not found.")
  partnerClientScope(partner, partner.id, input.clientId)
  if (!partnerAccountAllowed(partner, input.clientId, "GOOGLE", input.customerId)) throw new Error("You do not have access to this Google Ads account.")
  const connection = await refreshGoogleAdsToken(input.clientId)
  if (!connection.customerIds.includes(input.customerId)) throw new Error("That Google Ads customer is not assigned to this client.")
  return { user, partner, ...connection }
}

export async function GET(request: Request) {
  try {
    const input = context.parse(Object.fromEntries(new URL(request.url).searchParams))
    const { accessToken, loginCustomerId } = await authorize(input)
    const [groupRows, adRows] = await Promise.all([
      googleAdsRequest<Batch<AssetRow>>(accessToken, input.customerId, `SELECT campaign.id, campaign.status, ad_group.id, ad_group.name, ad_group.status FROM ad_group WHERE campaign.id = ${input.campaignId} AND ad_group.status != 'REMOVED'`, loginCustomerId),
      googleAdsRequest<Batch<AssetRow>>(accessToken, input.customerId, `SELECT ad_group.id, ad_group_ad.resource_name, ad_group_ad.status, ad_group_ad.ad.id, ad_group_ad.ad.type, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions FROM ad_group_ad WHERE campaign.id = ${input.campaignId} AND ad_group.status != 'REMOVED' AND ad_group_ad.status != 'REMOVED'`, loginCustomerId),
    ])
    const groups = groupRows.flatMap(batch => batch.results || [])
    const ads = adRows.flatMap(batch => batch.results || [])
    return NextResponse.json({ assets: groups.flatMap(group => {
      const matchingAds = ads.filter(row => row.adGroup?.id === group.adGroup?.id)
      const rows = matchingAds.length ? matchingAds : [null]
      return rows.map(row => ({ campaignId: group.campaign?.id, campaignStatus: group.campaign?.status, adGroupId: group.adGroup?.id,
        adGroupName: group.adGroup?.name, adGroupStatus: group.adGroup?.status, adId: row?.adGroupAd?.ad?.id, adResourceName: row?.adGroupAd?.resourceName,
        adStatus: row?.adGroupAd?.status, adType: row?.adGroupAd?.ad?.type, finalUrls: row?.adGroupAd?.ad?.finalUrls || [], headlines: row?.adGroupAd?.ad?.responsiveSearchAd?.headlines?.map(item => item.text) || [],
        descriptions: row?.adGroupAd?.ad?.responsiveSearchAd?.descriptions?.map(item => item.text) || [] }))
    }) })
  } catch (error) { return fail(error) }
}

const mutation = z.discriminatedUnion("action", [
  z.object({ ...context.shape, action: z.literal("create_ad_group"), name: z.string().trim().min(3).max(128), keywords: z.array(z.string().trim().min(1).max(80)).min(1).max(100) }),
  z.object({ ...context.shape, action: z.literal("create_ad"), adGroupId: z.string().regex(/^\d+$/), finalUrl: z.string().url().max(2048), headlines: z.array(z.string().trim().min(1).max(30)).min(3).max(15), descriptions: z.array(z.string().trim().min(1).max(90)).min(2).max(4) }),
  z.object({ ...context.shape, action: z.enum(["pause_ad_group", "resume_ad_group"]), adGroupId: z.string().regex(/^\d+$/) }),
  z.object({ ...context.shape, action: z.enum(["pause_ad", "resume_ad", "remove_ad"]), adGroupId: z.string().regex(/^\d+$/), adId: z.string().regex(/^\d+$/) }),
])

export async function POST(request: Request) {
  try {
    const input = mutation.parse(await request.json())
    const { user, partner, accessToken, loginCustomerId } = await authorize(input)
    const campaignRows = await googleAdsRequest<Batch<{ campaign?: { id: string; status: string; advertisingChannelType: string } }>>(accessToken, input.customerId,
      `SELECT campaign.id, campaign.status, campaign.advertising_channel_type FROM campaign WHERE campaign.id = ${input.campaignId} AND campaign.status != 'REMOVED'`, loginCustomerId)
    const campaign = campaignRows.flatMap(batch => batch.results || []).find(row => row.campaign?.id === input.campaignId)?.campaign
    if (!campaign || campaign.advertisingChannelType !== "SEARCH") return NextResponse.json({ error: "Only a connected Search campaign can be managed here." }, { status: 404 })
    if (campaign.status !== "PAUSED") return NextResponse.json({ error: "Pause the campaign through the client approval flow before changing its ad groups or ads." }, { status: 409 })
    const groupId = "adGroupId" in input ? input.adGroupId : null
    if (groupId) {
      const groups = await googleAdsRequest<Batch<{ adGroup?: { id: string } }>>(accessToken, input.customerId,
        `SELECT ad_group.id FROM ad_group WHERE campaign.id = ${input.campaignId} AND ad_group.id = ${groupId} AND ad_group.status != 'REMOVED'`, loginCustomerId)
      if (!groups.flatMap(batch => batch.results || []).some(row => row.adGroup?.id === groupId)) return NextResponse.json({ error: "That ad group does not belong to this campaign." }, { status: 403 })
    }
    if (input.action === "create_ad_group") {
      const temporaryGroup = `customers/${input.customerId}/adGroups/-1`
      await googleAdsMutate(accessToken, input.customerId, [
        { adGroupOperation: { create: { resourceName: temporaryGroup, campaign: `customers/${input.customerId}/campaigns/${input.campaignId}`, name: input.name, status: "PAUSED", type: "SEARCH_STANDARD", cpcBidMicros: "1000000" } } },
        ...input.keywords.map(text => ({ adGroupCriterionOperation: { create: { adGroup: temporaryGroup, status: "PAUSED", keyword: { text, matchType: "BROAD" } } } })),
      ], loginCustomerId)
    } else if (input.action === "create_ad") {
      if (new Set(input.headlines.map(text => text.toLocaleLowerCase())).size !== input.headlines.length || new Set(input.descriptions.map(text => text.toLocaleLowerCase())).size !== input.descriptions.length)
        return NextResponse.json({ error: "Google requires unique headline and description assets." }, { status: 400 })
      await googleAdsMutate(accessToken, input.customerId, [{ adGroupAdOperation: { create: { adGroup: `customers/${input.customerId}/adGroups/${input.adGroupId}`, status: "PAUSED",
        ad: { finalUrls: [input.finalUrl], responsiveSearchAd: { headlines: input.headlines.map(text => ({ text })), descriptions: input.descriptions.map(text => ({ text })) } } } } }], loginCustomerId)
    } else {
      const adGroupResource = `customers/${input.customerId}/adGroups/${input.adGroupId}`
      const status = input.action === "pause_ad_group" || input.action === "pause_ad" ? "PAUSED" : "ENABLED"
      const adId = "adId" in input ? input.adId : ""
      if ("adId" in input) {
        const ads = await googleAdsRequest<Batch<{ adGroupAd?: { ad?: { id: string } } }>>(accessToken, input.customerId,
          `SELECT ad_group_ad.ad.id FROM ad_group_ad WHERE campaign.id = ${input.campaignId} AND ad_group.id = ${input.adGroupId} AND ad_group_ad.ad.id = ${input.adId} AND ad_group_ad.status != 'REMOVED'`, loginCustomerId)
        if (!ads.flatMap(batch => batch.results || []).some(row => row.adGroupAd?.ad?.id === input.adId)) return NextResponse.json({ error: "That ad does not belong to this ad group." }, { status: 403 })
      }
      const operations = input.action === "pause_ad_group" || input.action === "resume_ad_group"
        ? [{ adGroupOperation: { update: { resourceName: adGroupResource, status }, updateMask: "status" } }]
        : [{ adGroupAdOperation: { ...(input.action === "remove_ad" ? { remove: `customers/${input.customerId}/adGroupAds/${input.adGroupId}~${adId}` } : { update: { resourceName: `customers/${input.customerId}/adGroupAds/${input.adGroupId}~${adId}`, status }, updateMask: "status" }) } }]
      await googleAdsMutate(accessToken, input.customerId, operations, loginCustomerId)
    }
    await prisma.auditLog.create({ data: { organizationId: partner.organizationId, userId: user.id, actorType: "USER", action: `GOOGLE_ADS_${input.action.toUpperCase()}`,
      resource: "Campaign", resourceId: input.campaignId, metadata: { clientId: input.clientId, accountId: input.customerId, adGroupId: groupId } } })
    return NextResponse.json({ ok: true, message: "Google Ads change applied. New ad assets were created paused; check policy review before enabling them." })
  } catch (error) { return fail(error) }
}
