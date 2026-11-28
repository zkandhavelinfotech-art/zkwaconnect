import { prisma } from "@/lib/db/prisma"

export type RoutingStrategy = "LEAST_LOADED" | "ROUND_ROBIN" | "TIER_WEIGHTED"

export type MultiWabaRoutingConfig = {
  loadBalancingEnabled: boolean
  strategy: RoutingStrategy
  vipRoutingEnabled: boolean
  vipPhoneNumberId: string | null
  vipTags: string[]
  vipMinOrderSpend: number // in INR
  activePoolPhoneIds: string[]
  lastAssignedIndex?: number
}

const SETTING_KEY_PREFIX = "multi_waba_routing_"

export const DEFAULT_ROUTING_CONFIG: MultiWabaRoutingConfig = {
  loadBalancingEnabled: true,
  strategy: "LEAST_LOADED",
  vipRoutingEnabled: true,
  vipPhoneNumberId: null,
  vipTags: ["VIP", "High Value", "Wholesale", "Celebrity", "Premium", "Enterprise"],
  vipMinOrderSpend: 5000,
  activePoolPhoneIds: [],
  lastAssignedIndex: 0,
}

export async function getMultiWabaRoutingConfig(organizationId: string): Promise<MultiWabaRoutingConfig> {
  try {
    const row = await prisma.platformSetting.findUnique({
      where: { key: `${SETTING_KEY_PREFIX}${organizationId}` },
    })
    if (!row || !row.value) return { ...DEFAULT_ROUTING_CONFIG }
    const parsed = typeof row.value === "string" ? JSON.parse(row.value) : row.value
    return { ...DEFAULT_ROUTING_CONFIG, ...parsed }
  } catch (err) {
    console.error("[MULTI_WABA_ROUTING_GET_ERROR]", err)
    return { ...DEFAULT_ROUTING_CONFIG }
  }
}

export async function saveMultiWabaRoutingConfig(
  organizationId: string,
  config: Partial<MultiWabaRoutingConfig>
): Promise<MultiWabaRoutingConfig> {
  const current = await getMultiWabaRoutingConfig(organizationId)
  const updated: MultiWabaRoutingConfig = { ...current, ...config }

  await prisma.platformSetting.upsert({
    where: { key: `${SETTING_KEY_PREFIX}${organizationId}` },
    update: { value: updated as any, updatedAt: new Date() },
    create: { key: `${SETTING_KEY_PREFIX}${organizationId}`, value: updated as any },
  })

  return updated
}

export type PhoneLineHealth = {
  id: string
  phoneNumberId: string
  phoneNumber: string
  displayName: string | null
  wabaId: string
  status: string
  qualityRating: string
  messagingLimit: string
  isVipDedicated: boolean
  isInPool: boolean
  activeConversations24h: number
  outboundMessages24h: number
}

export async function getMultiWabaHealth(organizationId: string): Promise<{
  lines: PhoneLineHealth[]
  config: MultiWabaRoutingConfig
  totalConnected: number
}> {
  const config = await getMultiWabaRoutingConfig(organizationId)
  const phoneNumbers = await prisma.phoneNumber.findMany({
    where: { waba: { organizationId } },
    include: { waba: true },
    orderBy: { createdAt: "asc" },
  })

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

  // Gather 24h message stats & active conversation stats for each line
  const lines: PhoneLineHealth[] = await Promise.all(
    phoneNumbers.map(async p => {
      const [activeConversations, outboundMessages] = await Promise.all([
        prisma.conversation.count({
          where: {
            phoneNumberId: p.id,
            status: "OPEN",
            lastMessageAt: { gte: since },
          },
        }).catch(() => 0),
        prisma.message.count({
          where: {
            conversation: { phoneNumberId: p.id },
            direction: "OUTBOUND",
            createdAt: { gte: since },
          },
        }).catch(() => 0),
      ])

      const isVipDedicated = config.vipRoutingEnabled && config.vipPhoneNumberId === p.id
      const isInPool = config.activePoolPhoneIds.length === 0 || config.activePoolPhoneIds.includes(p.id)

      return {
        id: p.id,
        phoneNumberId: p.phoneNumberId,
        phoneNumber: p.phoneNumber,
        displayName: p.displayName,
        wabaId: p.waba.wabaId,
        status: p.status,
        qualityRating: p.qualityRating || "GREEN",
        messagingLimit: p.messagingLimit || "TIER_10K",
        isVipDedicated,
        isInPool: !isVipDedicated && isInPool,
        activeConversations24h: activeConversations,
        outboundMessages24h: outboundMessages,
      }
    })
  )

  return {
    lines,
    config,
    totalConnected: lines.filter(l => l.status === "CONNECTED").length,
  }
}

export type RoutingDecision = {
  phoneNumberId: string
  phoneRecordId: string
  phoneNumber: string
  displayName: string | null
  isVip: boolean
  strategy: string
  reason: string
}

export async function selectOptimalPhoneNumber(
  organizationId: string,
  contact: { id?: string; tags?: unknown; phone?: string },
  preferredPhoneNumberId?: string
): Promise<RoutingDecision | null> {
  const { lines, config } = await getMultiWabaHealth(organizationId)
  const connectedLines = lines.filter(l => l.status === "CONNECTED")

  if (connectedLines.length === 0) return null

  // If a specific preferred phone is requested and exists, use it
  if (preferredPhoneNumberId) {
    const preferred = connectedLines.find(
      l => l.id === preferredPhoneNumberId || l.phoneNumberId === preferredPhoneNumberId
    )
    if (preferred) {
      return {
        phoneNumberId: preferred.phoneNumberId,
        phoneRecordId: preferred.id,
        phoneNumber: preferred.phoneNumber,
        displayName: preferred.displayName,
        isVip: false,
        strategy: "MANUAL",
        reason: "User specified preferred phone line",
      }
    }
  }

  // 1. VIP Evaluation
  let isVip = false
  const tags = Array.isArray(contact.tags) ? (contact.tags as string[]) : []
  const hasVipTag = tags.some(tag => config.vipTags.some(vt => vt.toLowerCase() === String(tag).toLowerCase()))

  if (hasVipTag) {
    isVip = true
  } else if (contact.id && config.vipMinOrderSpend > 0) {
    // Check contact lifetime spend in orders
    try {
      const orders = await prisma.order.findMany({
        where: { contactId: contact.id, status: { in: ["CONFIRMED", "PAID", "DELIVERED"] } },
        select: { total: true },
      })
      const totalSpend = orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0)
      if (totalSpend >= config.vipMinOrderSpend) {
        isVip = true
      }
    } catch {}
  }

  // 2. VIP Dedicated Priority Routing
  if (isVip && config.vipRoutingEnabled && config.vipPhoneNumberId) {
    const vipLine = connectedLines.find(l => l.id === config.vipPhoneNumberId || l.phoneNumberId === config.vipPhoneNumberId)
    if (vipLine) {
      return {
        phoneNumberId: vipLine.phoneNumberId,
        phoneRecordId: vipLine.id,
        phoneNumber: vipLine.phoneNumber,
        displayName: vipLine.displayName,
        isVip: true,
        strategy: "VIP_DEDICATED",
        reason: `⭐ Routed to dedicated VIP priority line (${hasVipTag ? "Matching VIP Tag" : "High Lifetime Spend"})`,
      }
    }
  }

  // 3. Multi-Number Pool Load Balancing
  // Filter lines available for standard load balancing (exclude VIP dedicated line if configured)
  const pool = connectedLines.filter(l => !l.isVipDedicated && l.isInPool)
  const candidatePool = pool.length > 0 ? pool : connectedLines

  if (!config.loadBalancingEnabled || candidatePool.length <= 1) {
    const chosen = candidatePool[0]
    return {
      phoneNumberId: chosen.phoneNumberId,
      phoneRecordId: chosen.id,
      phoneNumber: chosen.phoneNumber,
      displayName: chosen.displayName,
      isVip: false,
      strategy: "DEFAULT",
      reason: "Single active phone line or load balancing disabled",
    }
  }

  // Load Balancing Algorithms:
  if (config.strategy === "LEAST_LOADED") {
    // Sort ascending by 24h active conversations
    const sorted = [...candidatePool].sort((a, b) => a.activeConversations24h - b.activeConversations24h)
    const chosen = sorted[0]
    return {
      phoneNumberId: chosen.phoneNumberId,
      phoneRecordId: chosen.id,
      phoneNumber: chosen.phoneNumber,
      displayName: chosen.displayName,
      isVip: false,
      strategy: "LEAST_LOADED",
      reason: `⚖️ Least-Loaded: Line has lowest load (${chosen.activeConversations24h} active chats in 24h)`,
    }
  }

  if (config.strategy === "TIER_WEIGHTED") {
    // Rank by messaging limit capacity
    const tierScore: Record<string, number> = {
      TIER_UNLIMITED: 100,
      TIER_100K: 75,
      TIER_10K: 50,
      TIER_1K: 25,
      TIER_50: 10,
    }
    const sorted = [...candidatePool].sort(
      (a, b) => (tierScore[b.messagingLimit] || 30) - (tierScore[a.messagingLimit] || 30)
    )
    const chosen = sorted[0]
    return {
      phoneNumberId: chosen.phoneNumberId,
      phoneRecordId: chosen.id,
      phoneNumber: chosen.phoneNumber,
      displayName: chosen.displayName,
      isVip: false,
      strategy: "TIER_WEIGHTED",
      reason: `⚖️ Tier-Weighted: Line has highest messaging capacity (${chosen.messagingLimit})`,
    }
  }

  // Fallback: Round Robin
  const nextIdx = ((config.lastAssignedIndex || 0) + 1) % candidatePool.length
  const chosen = candidatePool[nextIdx]
  // Update round robin pointer asynchronously
  saveMultiWabaRoutingConfig(organizationId, { lastAssignedIndex: nextIdx }).catch(() => null)

  return {
    phoneNumberId: chosen.phoneNumberId,
    phoneRecordId: chosen.id,
    phoneNumber: chosen.phoneNumber,
    displayName: chosen.displayName,
    isVip: false,
    strategy: "ROUND_ROBIN",
    reason: `⚖️ Round-Robin: Sequentially assigned across ${candidatePool.length} pool lines`,
  }
}
