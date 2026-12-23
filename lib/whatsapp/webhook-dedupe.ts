import crypto from "node:crypto"

export function webhookDedupeKey(input: {
  organizationId: string | null
  wabaId: string | null
  eventType: string
  externalEventId: string | null
  payload: unknown
}) {
  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(input.payload)).digest("hex")
  return crypto.createHash("sha256").update([
    input.organizationId || "unmatched", input.wabaId || "unknown", input.eventType,
    input.externalEventId || "", fingerprint,
  ].join(":" )).digest("hex")
}
