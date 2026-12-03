import crypto from "node:crypto"

const MAX_AGE_MS = 48 * 60 * 60 * 1000

function secret() {
  const key = process.env.APP_SECRET || process.env.ENCRYPTION_KEY || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!key || key.length < 32) throw new Error("Set a protected 32+ character APP_SECRET to enable candidate document links.")
  return key
}

export function issueCandidateDocumentToken(organizationId: string, contactId: string) {
  const expiresAt = Date.now() + MAX_AGE_MS
  const payload = Buffer.from(JSON.stringify({ organizationId, contactId, expiresAt, nonce: crypto.randomBytes(16).toString("hex") })).toString("base64url")
  const signature = crypto.createHmac("sha256", secret()).update(payload).digest("base64url")
  const token = `${payload}.${signature}`
  return { token, expiresAt, tokenHash: crypto.createHash("sha256").update(token).digest("hex") }
}

export function verifyCandidateDocumentToken(token: string) {
  if (token.length > 2048) return null
  const [payload, signature, ...extra] = token.split(".")
  if (!payload || !signature || extra.length) return null
  let expected: Buffer
  try { expected = crypto.createHmac("sha256", secret()).update(payload).digest() } catch { return null }
  let received: Buffer
  try { received = Buffer.from(signature, "base64url") } catch { return null }
  if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { organizationId?: unknown; contactId?: unknown; expiresAt?: unknown }
    if (typeof data.organizationId !== "string" || typeof data.contactId !== "string" || typeof data.expiresAt !== "number" || data.expiresAt <= Date.now()) return null
    return { organizationId: data.organizationId, contactId: data.contactId, expiresAt: data.expiresAt }
  } catch { return null }
}

export function tokenHash(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex")
}

export type CandidateDocument = { id: string; name: string; mime: string; size: number; storageKey: string; uploadedAt: string }

export function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
