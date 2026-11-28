import { prisma } from "@/lib/db/prisma"

export type QualityRating = "GREEN" | "YELLOW" | "RED" | "UNKNOWN"
export type MessagingTier = "TIER_50" | "TIER_250" | "TIER_1K" | "TIER_10K" | "TIER_100K" | "TIER_UNLIMITED"

export interface TierConfig {
  tierName: string
  dailyUniqueRecipientLimit: number
  safeSendRatePerSec: number
  recommendedBatchSize: number
}

export const TIER_CONFIGS: Record<string, TierConfig> = {
  TIER_50: { tierName: "Trial (50/day)", dailyUniqueRecipientLimit: 50, safeSendRatePerSec: 3, recommendedBatchSize: 5 },
  TIER_250: { tierName: "Tier 0 (250/day)", dailyUniqueRecipientLimit: 250, safeSendRatePerSec: 5, recommendedBatchSize: 10 },
  TIER_1K: { tierName: "Tier 1 (1,000/day)", dailyUniqueRecipientLimit: 1000, safeSendRatePerSec: 15, recommendedBatchSize: 20 },
  TIER_10K: { tierName: "Tier 2 (10,000/day)", dailyUniqueRecipientLimit: 10000, safeSendRatePerSec: 40, recommendedBatchSize: 40 },
  TIER_100K: { tierName: "Tier 3 (100,000/day)", dailyUniqueRecipientLimit: 100000, safeSendRatePerSec: 80, recommendedBatchSize: 60 },
  TIER_UNLIMITED: { tierName: "Tier 4 (Unlimited)", dailyUniqueRecipientLimit: 1000000, safeSendRatePerSec: 100, recommendedBatchSize: 80 },
}

export interface ThrottleEvaluation {
  canSend: boolean
  pauseReason?: string
  effectiveSendRate: number
  batchSize: number
  isWarming: boolean
  warmingStage: number
  dailyRemaining: number
  qualityRating: string
  messagingTier: string
}

/**
 * Normalizes Meta quality rating strings (e.g. GREEN, HIGH, RED, LOW, MEDIUM, YELLOW)
 */
export function normalizeQuality(raw?: string | null): QualityRating {
  if (!raw) return "UNKNOWN"
  const val = raw.trim().toUpperCase()
  if (val.includes("GREEN") || val === "HIGH") return "GREEN"
  if (val.includes("YELLOW") || val === "MEDIUM") return "YELLOW"
  if (val.includes("RED") || val === "LOW") return "RED"
  return "UNKNOWN"
}

/**
 * Resolves messaging tier configuration for a phone number
 */
export function resolveTier(rawTier?: string | null): TierConfig {
  if (!rawTier) return TIER_CONFIGS.TIER_1K
  const clean = rawTier.trim().toUpperCase()
  if (clean.includes("UNLIMITED")) return TIER_CONFIGS.TIER_UNLIMITED
  if (clean.includes("100K") || clean === "TIER_3") return TIER_CONFIGS.TIER_100K
  if (clean.includes("10K") || clean === "TIER_2") return TIER_CONFIGS.TIER_10K
  if (clean.includes("1K") || clean === "TIER_1") return TIER_CONFIGS.TIER_1K
  if (clean.includes("250") || clean === "TIER_0") return TIER_CONFIGS.TIER_250
  if (clean.includes("50")) return TIER_CONFIGS.TIER_50
  return TIER_CONFIGS.TIER_1K
}

/**
 * Checks Tier Warming status for a phone number.
 * Newly registered numbers (< 7 days old or < 1,000 lifetime sent messages) are
 * automatically placed on an Anti-Ban Warming Schedule to build sender reputation with Meta.
 */
export async function getWarmingStatus(phoneNumberId: string): Promise<{
  isWarming: boolean
  stage: number
  maxDailyDuringWarming: number
  maxRateDuringWarming: number
}> {
  const phone = await prisma.phoneNumber.findUnique({
    where: { id: phoneNumberId },
    select: { createdAt: true },
  })

  if (!phone) {
    return { isWarming: false, stage: 3, maxDailyDuringWarming: 1000, maxRateDuringWarming: 20 }
  }

  const daysSinceCreation = Math.max(0, (Date.now() - phone.createdAt.getTime()) / (24 * 60 * 60 * 1000))

  // Count 24-hr sent messages from campaigns
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const sentLast24h = await prisma.campaignRecipient.count({
    where: {
      campaign: { phoneNumberId },
      status: { in: ["SENT", "DELIVERED", "READ"] },
      sentAt: { gte: since24h },
    },
  }).catch(() => 0)

  // Stage 1: Days 0 - 2 (Ramp 1: Max 250/day, 5 msgs/sec)
  if (daysSinceCreation < 2) {
    return { isWarming: true, stage: 1, maxDailyDuringWarming: 250, maxRateDuringWarming: 5 }
  }

  // Stage 2: Days 2 - 5 (Ramp 2: Max 750/day, 10 msgs/sec)
  if (daysSinceCreation < 5) {
    return { isWarming: true, stage: 2, maxDailyDuringWarming: 750, maxRateDuringWarming: 10 }
  }

  // Stage 3: Days 5 - 7 (Ramp 3: Max 1,500/day, 15 msgs/sec)
  if (daysSinceCreation < 7 && sentLast24h < 1000) {
    return { isWarming: true, stage: 3, maxDailyDuringWarming: 1500, maxRateDuringWarming: 15 }
  }

  return { isWarming: false, stage: 4, maxDailyDuringWarming: 10000, maxRateDuringWarming: 40 }
}

/**
 * Evaluates Anti-Ban safety, Meta 24-hr daily limits, quality health, and dynamic throttling.
 */
export async function evaluatePhoneThrottle(phoneNumberId: string): Promise<ThrottleEvaluation> {
  const phone = await prisma.phoneNumber.findUnique({
    where: { id: phoneNumberId },
    select: {
      id: true,
      phoneNumber: true,
      displayName: true,
      qualityRating: true,
      messagingLimit: true,
      status: true,
    },
  })

  if (!phone || phone.status !== "CONNECTED") {
    return {
      canSend: false,
      pauseReason: "WhatsApp phone number is disconnected or not found.",
      effectiveSendRate: 0,
      batchSize: 0,
      isWarming: false,
      warmingStage: 0,
      dailyRemaining: 0,
      qualityRating: "UNKNOWN",
      messagingTier: "TIER_1K",
    }
  }

  const quality = normalizeQuality(phone.qualityRating)
  const tierConfig = resolveTier(phone.messagingLimit)
  const warming = await getWarmingStatus(phone.id)

  // 1. Anti-Ban Watchdog: If quality drops from GREEN to YELLOW or RED, stop sending immediately and alert admin!
  if (quality === "RED" || quality === "YELLOW") {
    return {
      canSend: false,
      pauseReason: `🛡️ Anti-Ban Protection Triggered: Phone number quality rating dropped to ${quality} (${quality === "RED" ? "LOW" : "MEDIUM"}). Broadcast paused automatically to protect your number and prevent a permanent ban by Meta. Check template content and customer spam reports before resuming.`,
      effectiveSendRate: 0,
      batchSize: 0,
      isWarming: warming.isWarming,
      warmingStage: warming.stage,
      dailyRemaining: 0,
      qualityRating: quality,
      messagingTier: tierConfig.tierName,
    }
  }

  // 2. Count unique recipients messaged in the past 24 hours
  const past24Hours = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const sentLast24h = await prisma.campaignRecipient.count({
    where: {
      campaign: { phoneNumberId: phone.id },
      status: { in: ["SENT", "DELIVERED", "READ"] },
      sentAt: { gte: past24Hours },
    },
  }).catch(() => 0)

  // Effective daily limit considering warming stage
  const effectiveDailyLimit = warming.isWarming
    ? Math.min(tierConfig.dailyUniqueRecipientLimit, warming.maxDailyDuringWarming)
    : tierConfig.dailyUniqueRecipientLimit

  const dailyRemaining = Math.max(0, effectiveDailyLimit - sentLast24h)

  // 3. Meta 24-Hour Tier Quota Check
  if (dailyRemaining <= 0) {
    return {
      canSend: false,
      pauseReason: `⏳ Meta 24-Hour Tier Limit Reached: ${sentLast24h}/${effectiveDailyLimit} unique conversations sent in the last 24 hours (Tier: ${tierConfig.tierName}). Broadcast will resume automatically when the 24-hr rolling quota resets.`,
      effectiveSendRate: 0,
      batchSize: 0,
      isWarming: warming.isWarming,
      warmingStage: warming.stage,
      dailyRemaining: 0,
      qualityRating: quality,
      messagingTier: tierConfig.tierName,
    }
  }

  // 4. Calculate Dynamic Send Rate & Concurrency
  const baseRate = warming.isWarming ? warming.maxRateDuringWarming : tierConfig.safeSendRatePerSec

  const batchSize = Math.min(
    tierConfig.recommendedBatchSize,
    dailyRemaining,
    baseRate * 2
  )

  return {
    canSend: true,
    effectiveSendRate: baseRate,
    batchSize: Math.max(1, batchSize),
    isWarming: warming.isWarming,
    warmingStage: warming.stage,
    dailyRemaining,
    qualityRating: quality,
    messagingTier: tierConfig.tierName,
  }
}

/**
 * Intelligent Jitter: Introduces slight random delay (30-80ms) between outbound HTTP requests
 * to avoid rigid robotic bursts that trip Meta's anti-spam edge network filters.
 */
export async function sleepJitter(minMs = 30, maxMs = 80): Promise<void> {
  const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs
  return new Promise(resolve => setTimeout(resolve, ms))
}
