import crypto from "node:crypto"

export function normalizeEnvSecret(raw: string | undefined): string {
  const trimmed = (raw || "").trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

export function safeEqualSecret(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, "utf8")
  const b = Buffer.from(expected, "utf8")
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function configuredSetupToken() {
  const token = normalizeEnvSecret(process.env.INITIAL_SETUP_TOKEN)
  return token.length >= 32 && !/(replace|example|changeme|your)/i.test(token) ? token : ""
}

export function hasValidSetupToken(candidate: string) {
  const expected = configuredSetupToken()
  if (!expected) return false
  return safeEqualSecret(normalizeEnvSecret(candidate), expected)
}
