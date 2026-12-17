import type { Category, MessagingSettings, Mode } from "@/lib/billing/messaging"

const round4 = (value: number) => Math.round(value * 10_000) / 10_000

// Rates are configured by the platform owner and must not be copied from a competitor's public price card.
export function priceOf(settings: MessagingSettings, mode: Mode, category: Category) {
  const meta = settings.metaRates[category]
  if (mode === "DIRECT") return { payToMeta: meta, wallet: 0 }
  if (mode === "PLATFORM_FEE") return { payToMeta: meta, wallet: round4(settings.platformFee[category]) }
  return { payToMeta: 0, wallet: round4(meta * (1 + settings.resellerMarkupPercent / 100)) }
}

export function walletRateCardReady(settings: MessagingSettings, mode: Mode, category: Category): boolean {
  if (mode === "DIRECT") return true
  if (!settings.rateCardReviewedAt || !settings.rateCardSource.trim() || settings.metaRates[category] <= 0) return false
  return mode !== "PLATFORM_FEE" || settings.platformFee[category] > 0
}
