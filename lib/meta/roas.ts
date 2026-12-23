import { prisma } from "@/lib/db/prisma"
import { isCancelledOrder, isRevenueOrder, lastTouchReferralBefore } from "@/lib/meta/attribution"
import { getWorkspaceDefaultMetaAssets } from "@/lib/meta/workspace-default-assets"

export interface AttributedOrder {
  id: string
  orderNumber?: string | null
  customerName?: string | null
  customerPhone?: string | null
  total: number
  status: string
  source: string
  createdAt: string
  items?: any
}

export interface CampaignRoasMetric {
  campaignId: string
  campaignName: string
  campaignType: string
  status: string
  spend: number
  clicks: number
  reach: number
  impressions: number
  attributedOrdersCount: number
  attributedRevenue: number
  roas: number
  roasFormatted: string
  cpa: number
  aov: number
  orders: AttributedOrder[]
}

export interface ClosedLoopRoasSummary {
  adAccountId: string
  dataSource: "META_LIVE_CRON" | "UNAVAILABLE"
  lastSyncedAt: string | null
  totalSpend: number
  totalAttributedRevenue: number
  blendedRoas: number
  blendedRoasFormatted: string
  totalOrdersCount: number
  blendedAov: number
  blendedCpa: number
  totalClicks: number
  totalReach: number
  totalImpressions: number
  conversionRate: number
  campaigns: CampaignRoasMetric[]
  funnel: {
    impressions: number
    clicks: number
    conversations: number
    checkouts: number
    paidOrders: number
    conversionRatePercent: number
  }
}

/**
 * Calculates closed-loop ROAS by matching Meta Campaign Ad Referrals with WhatsApp Commerce Orders.
 */
export async function getClosedLoopRoasMetrics(organizationId: string): Promise<ClosedLoopRoasSummary> {
  // Use only recent campaign metrics captured by a successful, scoped live Meta sync.
  // The legacy synced_campaigns setting also contains local drafts and edits, so it
  // cannot establish that campaign spend or delivery came from Meta.
  let campaignsList: any[] = []
  let adAccountId = ""
  let lastSyncedAt: string | null = null
  try {
    const defaults = await getWorkspaceDefaultMetaAssets(organizationId)
    adAccountId = defaults?.adAccountId || ""
    if (adAccountId) {
      const setting = await prisma.platformSetting.findUnique({ where: { key: `meta_ads_insights_sync_${adAccountId}_${organizationId}` } })
      let parsedValue: unknown = setting?.value
      if (typeof parsedValue === "string") {
        try { parsedValue = JSON.parse(parsedValue) } catch { parsedValue = null }
      }
      const value = parsedValue && typeof parsedValue === "object" && !Array.isArray(parsedValue) ? parsedValue as Record<string, unknown> : {}
      const fetchedAt = typeof value.fetchedAt === "string" ? new Date(value.fetchedAt) : null
      const isRecentLiveSync = value.source === "META_LIVE_CRON" && fetchedAt && Number.isFinite(fetchedAt.getTime())
        && Date.now() - fetchedAt.getTime() <= 36 * 60 * 60 * 1000
      if (isRecentLiveSync && Array.isArray(value.rows)) {
        lastSyncedAt = fetchedAt!.toISOString()
        campaignsList = value.rows.filter(row => row && typeof row === "object" && /^\d+$/.test(String((row as Record<string, unknown>).campaign_id || "")))
          .map((row: any) => ({ id: String(row.campaign_id), name: String(row.campaign_name || `Meta campaign ${row.campaign_id}`),
            campaignType: "META", deliveryStatus: "UNKNOWN", metrics: { spend: row.spend, clicks: row.clicks, reach: row.reach, impressions: row.impressions } }))
      } else {
        adAccountId = ""
      }
    }
  } catch (err) {
    console.warn("[ROAS] Failed to load verified Meta insights cache:", err)
    campaignsList = []
    adAccountId = ""
  }

  // 2. Fetch all orders and ad_referrals for the organization
  const [orders, referrals, contacts] = await Promise.all([
    prisma.order.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.adReferral.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    }),
    prisma.contact.findMany({
      where: { organizationId },
      select: { id: true, phone: true, name: true },
    }),
  ])

  // Build lookup maps
  const contactPhoneMap = new Map<string, string>() // contactId -> phone
  const phoneContactMap = new Map<string, string>() // phone -> contactId
  contacts.forEach(c => {
    if (c.phone) {
      const clean = c.phone.replace(/\D/g, "")
      contactPhoneMap.set(c.id, clean)
      phoneContactMap.set(clean, c.id)
    }
  })

  // Map referrals by contactId and by phone
  const contactToReferralMap = new Map<string, Array<(typeof referrals)[number]>>()
  referrals.forEach(ref => {
    const add = (key: string) => contactToReferralMap.set(key, [...(contactToReferralMap.get(key) || []), ref])
    if (ref.contactId) add(ref.contactId)
    const phone = contactPhoneMap.get(ref.contactId)
    if (phone) add(phone)
  })

  // Attribution bucket per campaign
  const campaignAttributionMap = new Map<string, { count: number; revenue: number; orders: AttributedOrder[] }>()
  campaignsList.forEach(c => {
    campaignAttributionMap.set(c.id, { count: 0, revenue: 0, orders: [] })
  })

  let paidOrdersCount = 0

  orders.forEach(order => {
    const totalAmount = Number(order.total) || 0
    const revenueOrder = isRevenueOrder(order.status)
    if (revenueOrder) paidOrdersCount += 1
    if (isCancelledOrder(order.status)) return
    let matchedCampaignId: string | null = null

    // 1. Try matching order.contactId with referral
    const referralKey = order.contactId || (order.customerPhone ? order.customerPhone.replace(/\D/g, "") : "")
    const lastTouchReferral = lastTouchReferralBefore(contactToReferralMap.get(referralKey) || [], order.createdAt)
    if (lastTouchReferral) matchedCampaignId = lastTouchReferral.sourceId

    // 2. Try matching order.customerPhone with referral
    if (!matchedCampaignId && order.customerPhone) matchedCampaignId = lastTouchReferralBefore(
      contactToReferralMap.get(order.customerPhone.replace(/\D/g, "")) || [], order.createdAt,
    )?.sourceId || null

    const orderObj: AttributedOrder = {
      id: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      total: totalAmount,
      status: order.status,
      source: order.source,
      createdAt: order.createdAt.toISOString(),
      items: order.items,
    }

    if (matchedCampaignId && campaignAttributionMap.has(matchedCampaignId)) {
      const bucket = campaignAttributionMap.get(matchedCampaignId)!
      if (revenueOrder) {
        bucket.count += 1
        bucket.revenue += totalAmount
      }
      bucket.orders.push(orderObj)
    }
  })

  // Build campaign metrics
  let totalSpend = 0
  let totalAttributedRevenue = 0
  let totalOrdersCount = 0
  let totalClicks = 0
  let totalReach = 0
  let totalImpressions = 0

  const campaignMetrics: CampaignRoasMetric[] = campaignsList.map(camp => {
    const spend = Number(camp.metrics?.spend) || 0
    const clicks = Number(camp.metrics?.clicks) || 0
    const reach = Number(camp.metrics?.reach) || 0
    const impressions = Number(camp.metrics?.impressions) || 0

    totalSpend += spend
    totalClicks += clicks
    totalReach += reach
    totalImpressions += impressions

    const attr = campaignAttributionMap.get(camp.id) || { count: 0, revenue: 0, orders: [] }
    const ordersCount = attr.count
    const revenue = Math.round(attr.revenue * 100) / 100

    totalAttributedRevenue += revenue
    totalOrdersCount += ordersCount

    const roas = spend > 0 ? Math.round((revenue / spend) * 100) / 100 : revenue > 0 ? 99.9 : 0
    const roasFormatted = roas > 0 ? `${roas.toFixed(2)}x` : "0.00x"
    const cpa = ordersCount > 0 ? Math.round((spend / ordersCount) * 100) / 100 : 0
    const aov = ordersCount > 0 ? Math.round((revenue / ordersCount) * 100) / 100 : 0

    return {
      campaignId: camp.id,
      campaignName: camp.name,
      campaignType: camp.campaignType || "CTWA",
      status: camp.deliveryStatus || "ACTIVE",
      spend,
      clicks,
      reach,
      impressions,
      attributedOrdersCount: ordersCount,
      attributedRevenue: revenue,
      roas,
      roasFormatted,
      cpa,
      aov,
      orders: attr.orders,
    }
  })

  const blendedRoas = totalSpend > 0 ? Math.round((totalAttributedRevenue / totalSpend) * 100) / 100 : 0
  const blendedRoasFormatted = blendedRoas > 0 ? `${blendedRoas.toFixed(2)}x` : "0.00x"
  const blendedAov = totalOrdersCount > 0 ? Math.round((totalAttributedRevenue / totalOrdersCount) * 100) / 100 : 0
  const blendedCpa = totalOrdersCount > 0 ? Math.round((totalSpend / totalOrdersCount) * 100) / 100 : 0
  const conversionRate = totalClicks > 0 ? Math.round((totalOrdersCount / totalClicks) * 10000) / 100 : 0

  return {
    adAccountId,
    dataSource: lastSyncedAt ? "META_LIVE_CRON" : "UNAVAILABLE",
    lastSyncedAt,
    totalSpend: Math.round(totalSpend * 100) / 100,
    totalAttributedRevenue: Math.round(totalAttributedRevenue * 100) / 100,
    blendedRoas,
    blendedRoasFormatted,
    totalOrdersCount,
    blendedAov,
    blendedCpa,
    totalClicks,
    totalReach,
    totalImpressions,
    conversionRate,
    campaigns: campaignMetrics,
    funnel: {
      impressions: totalImpressions,
      clicks: totalClicks,
      conversations: referrals.length,
      checkouts: orders.filter(order => order.status.toUpperCase() === "CHECKOUT").length,
      paidOrders: paidOrdersCount,
      conversionRatePercent: conversionRate,
    },
  }
}
