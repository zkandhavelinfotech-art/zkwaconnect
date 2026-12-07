const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|(?:[a-z0-9-]+\.)*zkwaconnect\.local)(:\d+)?$/i

/**
 * Resolve the public origin (scheme + host) for an incoming request,
 * honoring reverse-proxy headers (`x-forwarded-host`, `x-forwarded-proto`,
 * `cf-visitor`, `host`) instead of the internal listener `request.url`.
 */
export function requestOrigin(request: Request): string {
  let fallbackOrigin = "http://localhost:3000"
  let fallbackProtocol = "http"
  try {
    const parsed = new URL(request.url)
    fallbackOrigin = parsed.origin
    fallbackProtocol = parsed.protocol.replace(/:$/, "") || "http"
  } catch { /* keep defaults */ }

  const rawHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()

  if (!rawHost) return fallbackOrigin

  const isLocal = LOCAL_HOST_RE.test(rawHost)
  const hostname = rawHost.split(":")[0].toLowerCase()

  const forwardedProto = (request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase()

  let proto = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : ""
  if (!proto) {
    const cfVisitor = request.headers.get("cf-visitor") || ""
    if (cfVisitor.includes('"https"')) {
      proto = "https"
    } else if (!isLocal && process.env.NODE_ENV === "production") {
      proto = "https"
    } else {
      proto = fallbackProtocol
    }
  }

  // Loopback dev servers must stay http:// (Google OAuth rejects https://localhost).
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    proto = "http"
  }

  const normalizedHost =
    (proto === "https" && rawHost.endsWith(":443")) ||
    (proto === "http" && rawHost.endsWith(":80"))
      ? rawHost.replace(/:(443|80)$/, "")
      : rawHost

  return `${proto}://${normalizedHost}`
}

export function requestUrl(request: Request, path: string): URL {
  return new URL(path, requestOrigin(request))
}
