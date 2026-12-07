const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|(?:[a-z0-9-]+\.)*zkwaconnect\.local)(:\d+)?$/i

function isLocalUrl(value: string | undefined): boolean {
  if (!value) return false
  try {
    return LOCAL_ORIGIN_RE.test(new URL(value).origin)
  } catch {
    return false
  }
}

export function googleRedirectUri(origin: string) {
  const configuredRedirect = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim()
  const configuredRedirects = (process.env.GOOGLE_OAUTH_REDIRECT_URIS || "")
    .split(",").map(value => value.trim()).filter(Boolean)
  const registeredRedirects = [...new Set([...configuredRedirects, ...(configuredRedirect ? [configuredRedirect] : [])])]
  const callbackPath = "/api/auth/callback/google"
  const local = LOCAL_ORIGIN_RE.test(origin)
  if (local) {
    const localUrl = new URL(origin)
    // Google permits plain HTTP for loopback development. Proxy headers can
    // incorrectly report HTTPS locally, so normalize localhost explicitly.
    if (localUrl.hostname === "localhost" || localUrl.hostname === "127.0.0.1") {
      localUrl.protocol = "http:"
    }
    const matchingLocalRedirect = registeredRedirects.find(value => {
      try { const configured = new URL(value); return configured.origin === localUrl.origin && configured.pathname === callbackPath }
      catch { return false }
    })
    return matchingLocalRedirect || `${localUrl.origin}${callbackPath}`
  }

  const matchingHostRedirect = registeredRedirects.find(value => {
    try { const configured = new URL(value); return configured.origin === origin && configured.pathname === callbackPath }
    catch { return false }
  })
  if (matchingHostRedirect) return matchingHostRedirect
  if (configuredRedirect && !isLocalUrl(configuredRedirect)) return configuredRedirect.replace(/\/+$/, "")
  const publicAppUrl = process.env.APP_URL && !isLocalUrl(process.env.APP_URL) ? process.env.APP_URL : ""
  const configured = publicAppUrl || origin || "https://zkwaconnect.in"
  return `${configured.replace(/\/+$/, "")}${callbackPath}`
}

export function googleAppOrigin(origin: string) {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
  if (local) return origin
  const registeredRedirects = [
    ...(process.env.GOOGLE_OAUTH_REDIRECT_URIS || "").split(","),
    process.env.GOOGLE_OAUTH_REDIRECT_URI || "",
  ].map(value => value.trim()).filter(Boolean)
  const registeredOrigin = registeredRedirects.some(value => {
    try { return new URL(value).origin === origin }
    catch { return false }
  })
  if (registeredOrigin) return origin
  const publicAppUrl = process.env.APP_URL && !isLocalUrl(process.env.APP_URL) ? process.env.APP_URL : ""
  return (publicAppUrl || origin).replace(/\/+$/, "")
}
