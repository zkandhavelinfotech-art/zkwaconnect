import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

export function googleRedirectUri(origin: string) {
  // If running on localhost, use current machine origin
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  if (local) return `${origin}/api/auth/callback/google`
  const configured = process.env.APP_URL || "https://app.zkwaconnect.in"
  return `${configured.replace(/\/+$/, "")}/api/auth/callback/google`
}

// GET /api/auth/google/start
// Initiates official Google OAuth 2.0 Web Client authentication flow
export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
  if (!clientId) {
    return NextResponse.redirect(new URL("/login?error=Google+Sign-In+is+not+configured", request.url))
  }

  const origin = request.nextUrl.origin
  const redirectUri = googleRedirectUri(origin)

  const returnTo = request.nextUrl.searchParams.get("returnTo") || "/app/dashboard"
  const statePayload = JSON.stringify({
    nonce: crypto.randomBytes(16).toString("hex"),
    returnTo: returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/app/dashboard",
  })
  const state = Buffer.from(statePayload).toString("base64url")

  const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth")
  googleAuthUrl.searchParams.set("client_id", clientId)
  googleAuthUrl.searchParams.set("redirect_uri", redirectUri)
  googleAuthUrl.searchParams.set("response_type", "code")
  googleAuthUrl.searchParams.set("scope", "openid email profile")
  googleAuthUrl.searchParams.set("state", state)
  googleAuthUrl.searchParams.set("access_type", "online")
  googleAuthUrl.searchParams.set("prompt", "select_account")

  const response = NextResponse.redirect(googleAuthUrl)
  response.cookies.set("zk_google_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  })

  return response
}
