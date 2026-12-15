// Read per call: the admin Meta setup form can change it while the server runs.
export const graphVersion = () => process.env.META_GRAPH_API_VERSION || "v25.0"

// Keeps Meta's error code so callers can tell temporary failures (rate limits, outages) from permanent ones.
export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly code: number | null,
    readonly httpStatus: number,
    readonly details?: string,
    readonly subcode: number | null = null,
    readonly userTitle?: string,
    readonly traceId?: string,
  ) {
    super(message)
    this.name = "MetaApiError"
  }
}

export async function metaGraph<T>(path: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const url = /^https:\/\//i.test(path)
    ? new URL(path)
    : new URL(`https://graph.facebook.com/${graphVersion()}/${path.replace(/^\//, "")}`)
  // Pagination links come from Meta. Keep following them on the Graph API host only,
  // and keep credentials in the Authorization header rather than a query string.
  if (url.protocol !== "https:" || url.hostname !== "graph.facebook.com" || url.username || url.password)
    throw new Error("Meta returned an invalid Graph API URL.")
  url.searchParams.delete("access_token")
  const headers = new Headers(init.headers)
  headers.set("Authorization", `Bearer ${accessToken}`)

  const response = await fetch(url, { ...init, headers, cache: "no-store" })
  const body = await response.json().catch(() => ({})) as {
    error?: {
      message?: string
      error_user_msg?: string
      error_user_title?: string
      code?: number
      error_subcode?: number
      fbtrace_id?: string
      error_data?: { details?: string }
    }
  }

  if (!response.ok || body.error)
    throw new MetaApiError(body.error?.error_user_msg || body.error?.message || "Meta API request failed",
      typeof body.error?.code === "number" ? body.error.code : null,
      response.status,
      body.error?.error_data?.details,
      typeof body.error?.error_subcode === "number" ? body.error.error_subcode : null,
      body.error?.error_user_title,
      body.error?.fbtrace_id)

  return body as T
}

export type MetaGraphEdge<T> = { data?: T[]; paging?: { next?: string } }

/** Fetch every page of a Graph API edge, with an explicit ceiling against runaway pagination. */
export async function metaGraphAll<T>(path: string, accessToken: string, maxPages = 100): Promise<T[]> {
  const rows: T[] = []
  let next: string | null = path
  let page = 0
  while (next && page < maxPages) {
    const result: MetaGraphEdge<T> = await metaGraph<MetaGraphEdge<T>>(next, accessToken)
    rows.push(...(result.data || []))
    next = result.paging?.next || null
    page++
  }
  if (next) throw new Error(`Meta pagination exceeded the ${maxPages}-page safety limit.`)
  return rows
}

export function metaRedirectUri(origin: string) {
  const configured = process.env.META_OAUTH_REDIRECT_URI?.trim().replace(/^["']|["']$/g, "")
  // When testing on localhost, come back to this machine: the configured production URI would
  // land on the live site, where this browser's login state doesn't exist.
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  if (configured) {
    try {
      if (!(local && new URL(configured).origin !== origin)) return configured
    } catch { /* fall back to request origin callback */ }
  }
  return `${origin}/api/meta/oauth/callback`
}
