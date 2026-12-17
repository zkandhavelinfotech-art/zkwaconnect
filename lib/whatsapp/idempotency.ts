export const INBOUND_RECEIPT_LEASE_MS = 5 * 60_000

export function isRetryableInboundReceipt(status: string, processedAt: Date | null, lastAttemptAt: Date, now = Date.now()) {
  if (processedAt) return false
  if (status === "FAILED") return true
  return status.startsWith("PROCESSING:") && lastAttemptAt.getTime() < now - INBOUND_RECEIPT_LEASE_MS
}
