export function getGoogleRedirectUri(origin: string) {
  // If running on localhost, use current machine origin
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  if (local) return `${origin}/api/auth/callback/google`
  const configured = process.env.APP_URL || "https://app.zkwaconnect.in"
  return `${configured.replace(/\/+$/, "")}/api/auth/callback/google`
}
