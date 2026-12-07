import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"

export const runtime = "nodejs"

function redirectUri(origin: string) { return process.env.GOOGLE_ADS_OAUTH_REDIRECT_URI?.trim() || `${origin}/api/google-ads/callback` }

export async function GET(request: NextRequest) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const clientId = process.env.GOOGLE_CLIENT_ID
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET
    if (!clientId || !clientSecret) return NextResponse.redirect(requestUrl(request, "/app/integrations?google_ads_error=oauth_config_missing"))
    const state = crypto.randomBytes(32).toString("hex")
    const stateHash = crypto.createHash("sha256").update(state).digest("hex")
    await prisma.oAuthState.create({ data: { organizationId, stateHash, expiresAt: new Date(Date.now() + 10 * 60_000) } })
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth")
    url.searchParams.set("client_id", clientId)
    url.searchParams.set("redirect_uri", redirectUri(requestOrigin(request)))
    url.searchParams.set("response_type", "code")
    url.searchParams.set("scope", "openid email https://www.googleapis.com/auth/adwords")
    url.searchParams.set("access_type", "offline")
    url.searchParams.set("prompt", "consent select_account")
    url.searchParams.set("include_granted_scopes", "true")
    url.searchParams.set("state", state)
    const response = NextResponse.redirect(url)
    response.cookies.set("google_ads_oauth_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 600, path: "/" })
    return response
  } catch (error) {
    return NextResponse.redirect(requestUrl(request, `/app/integrations?google_ads_error=${encodeURIComponent(error instanceof Error ? error.message : "access_denied")}`))
  }
}
