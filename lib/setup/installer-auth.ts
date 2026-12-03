import crypto from "node:crypto"

export function configuredSetupToken() {
  const token = (process.env.INITIAL_SETUP_TOKEN || "").trim()
  return token.length >= 32 && !/(replace|example|changeme|your)/i.test(token) ? token : ""
}

export function hasValidSetupToken(candidate: string) {
  const expected = configuredSetupToken()
  return Boolean(expected && candidate.length === expected.length && crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(expected)))
}
