export function exceedsMessageQuota(limit: number | null, used: number, reserved: number, requested: number): boolean {
  return limit !== null && used + reserved + requested > limit
}
