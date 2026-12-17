import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { saveGoogleAdsConnection } from "@/lib/google-ads/api"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"

export const runtime = "nodejs"

function done(request: NextRequest, error?: string) {
  const response = NextResponse.redirect(requestUrl(request, `/app/integrations?${error ? `google_ads_error=${encodeURIComponent(error)}` : "google_ads_connected=1"}`))
  response.cookies.set("google_ads_oauth_state", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/" })
  return response
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get("code")
  const state = searchParams.get("state")
  if (searchParams.has("error")) return done(request, "authorization_declined")
  if (!code || !state || request.cookies.get("google_ads_oauth_state")?.value !== state) return done(request, "oauth_state_invalid")
  const stateHash = crypto.createHash("sha256").update(state).digest("hex")
  const stored = await prisma.oAuthState.findUnique({ where: { stateHash } })
  if (!stored || stored.expiresAt <= new Date()) return done(request, "oauth_state_expired")
  if ((await prisma.oAuthState.deleteMany({ where: { stateHash, expiresAt: { gt: new Date() } } })).count !== 1) return done(request, "oauth_state_expired")
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  if (!clientId || !clientSecret) return done(request, "oauth_config_missing")
  try {
    const body = new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret,
      redirect_uri: process.env.GOOGLE_ADS_OAUTH_REDIRECT_URI?.trim() || `${requestOrigin(request)}/api/google-ads/callback`, grant_type: "authorization_code" })
    const exchange = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, cache: "no-store", signal: AbortSignal.timeout(15_000) })
    const tokens = await exchange.json() as { access_token?: string; refresh_token?: string; error?: string }
    if (!exchange.ok || !tokens.access_token) return done(request, tokens.error || "token_exchange_failed")
    let email: string | null = null
    try {
      const profile = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) })
      if (profile.ok) email = ((await profile.json()) as { email?: string }).email || null
    } catch { /* optional profile label */ }
    if (!tokens.refresh_token) {
      // Google may omit a refresh token when a user has previously authorized this client.
      const existing = await prisma.googleAdsConnection.findUnique({ where: { organizationId: stored.organizationId } })
      if (existing) {
        await prisma.googleAdsConnection.update({ where: { organizationId: stored.organizationId }, data: { googleEmail: email || existing.googleEmail, status: "CONNECTED", connectedAt: new Date() } })
        return done(request)
      }
      return done(request, "refresh_token_missing_reconnect")
    }
    await saveGoogleAdsConnection({ organizationId: stored.organizationId, refreshToken: tokens.refresh_token, email })
    return done(request)
  } catch (error) { return done(request, error instanceof Error ? error.message : "connection_failed") }
}
