export function googleRedirectUri(origin: string) {
  const configuredRedirect = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim()
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|(?:[a-z0-9-]+\.)*zkwaconnect\.local)(:\d+)?$/i.test(origin)
  if (local) {
    const localUrl = new URL(origin)
    // Google permits plain HTTP for loopback development. Proxy headers can
    // incorrectly report HTTPS locally, so normalize localhost explicitly.
    if (localUrl.hostname === "localhost" || localUrl.hostname === "127.0.0.1") {
      localUrl.protocol = "http:"
    }
    if (configuredRedirect) {
      try {
        const configured = new URL(configuredRedirect)
        if (configured.origin === localUrl.origin) return `${configured.origin}${configured.pathname}`
      } catch { /* Ignore malformed configured values for localhost development. */ }
    }
    return `${localUrl.origin}/api/auth/callback/google`
  }

  if (configuredRedirect) return configuredRedirect.replace(/\/+$/, "")
  const configured = process.env.APP_URL || "https://zkwaconnect.in"
  return `${configured.replace(/\/+$/, "")}/api/auth/callback/google`
}

export function googleAppOrigin(origin: string) {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  return local ? origin : (process.env.APP_URL || origin).replace(/\/+$/, "")
}
