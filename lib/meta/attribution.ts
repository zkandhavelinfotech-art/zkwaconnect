const revenueStatuses = new Set(["PAID", "SHIPPED", "DELIVERED", "RECOVERED"])

export function isRevenueOrder(status: string): boolean {
  return revenueStatuses.has(status.trim().toUpperCase())
}

export function isCancelledOrder(status: string): boolean {
  return status.trim().toUpperCase() === "CANCELLED"
}

export function lastTouchReferralBefore<T extends { createdAt: Date }>(referrals: readonly T[], conversionAt: Date): T | null {
  return referrals.reduce<T | null>((latest, referral) => {
    if (referral.createdAt > conversionAt) return latest
    return !latest || referral.createdAt > latest.createdAt ? referral : latest
  }, null)
}
