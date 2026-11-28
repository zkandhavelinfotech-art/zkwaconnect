import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

// GET /auth/callback
// Unified callback router: forwards Google OAuth requests to /api/auth/callback/google
// and Meta Embedded Signup / OAuth requests to /api/meta/oauth/callback.
export async function GET(request: NextRequest) {
  const hasGoogleCookie = Boolean(request.cookies.get("zk_google_oauth_state")?.value)
  const state = request.nextUrl.searchParams.get("state") || ""
  let isGoogleState = false

  if (state) {
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString("utf-8"))
      if (decoded?.nonce && decoded?.returnTo) {
        isGoogleState = true
      }
    } catch {}
  }

  const isGoogle = hasGoogleCookie || isGoogleState
  const targetPath = isGoogle ? "/api/auth/callback/google" : "/api/meta/oauth/callback"
  const target = new URL(targetPath, request.url)
  target.search = request.nextUrl.search
  return NextResponse.redirect(target)
}
