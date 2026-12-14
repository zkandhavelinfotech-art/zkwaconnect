/** One-time Christmas product launch offer: pay for ten months and receive a twelve-month term. */
export function isDecemberAnnualOffer(now = new Date()) {
  const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
  return indiaDate >= "2026-12-14" && indiaDate <= "2026-12-31"
}

export function annualPriceFor(monthlyPrice: number | string, now = new Date()) {
  const monthly = Number(monthlyPrice)
  return Math.round(monthly * (isDecemberAnnualOffer(now) ? 10 : 12) * 100) / 100
}
