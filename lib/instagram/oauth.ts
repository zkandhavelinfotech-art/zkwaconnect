export function instagramRedirectUri(origin: string) {
  const configured = process.env.INSTAGRAM_OAUTH_REDIRECT_URI?.trim()
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  if (local) {
    const localOrigin = new URL(origin)
    localOrigin.protocol = "http:"
    if (configured) {
      try {
        const value = new URL(configured)
        if (value.origin === localOrigin.origin) return `${value.origin}${value.pathname}`
      } catch { /* Use the local callback when a production value is set during development. */ }
    }
    return `${localOrigin.origin}/api/instagram/oauth/callback`
  }
  if (configured) return configured.replace(/\/+$/, "")
  return `${(process.env.APP_URL || origin).replace(/\/+$/, "")}/api/instagram/oauth/callback`
}

export function instagramAppId() {
  return process.env.INSTAGRAM_APP_ID?.trim() || ""
}

export function instagramAppSecret() {
  return process.env.INSTAGRAM_APP_SECRET?.trim() || ""
}
