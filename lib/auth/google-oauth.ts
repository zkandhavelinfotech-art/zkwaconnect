export function googleRedirectUri(origin: string) {
  const configuredRedirect = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim()
  if (configuredRedirect) return configuredRedirect.replace(/\/+$/, "")

  const local = /^https?:\/\/(localhost|127\.0\.0\.1|(?:[a-z0-9-]+\.)*zkwaconnect\.local)(:\d+)?$/i.test(origin)
  if (local) {
    const localUrl = new URL(origin)
    // Google permits plain HTTP for loopback development. Proxy headers can
    // incorrectly report HTTPS locally, so normalize localhost explicitly.
    if (localUrl.hostname === "localhost" || localUrl.hostname === "127.0.0.1") {
      localUrl.protocol = "http:"
    }
    return `${localUrl.origin}/api/auth/callback/google`
  }

  const configured = process.env.APP_URL || "https://watsapp.zkwaconnect.in"
  return `${configured.replace(/\/+$/, "")}/api/auth/callback/google`
}
