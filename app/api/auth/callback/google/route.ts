import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { createSession, setActiveWorkspace } from "@/lib/auth/session"
import { googleRedirectUri } from "@/app/api/auth/google/start/route"

export const runtime = "nodejs"

interface GoogleTokens {
  access_token: string
  expires_in: number
  id_token?: string
  token_type: string
  scope: string
  refresh_token?: string
}

interface GoogleUserInfo {
  sub: string
  email: string
  email_verified: boolean
  name?: string
  given_name?: string
  family_name?: string
  picture?: string
}

// GET /api/auth/callback/google
// Handles Google OAuth 2.0 authorization code exchange and auto-provisions session and workspace.
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin
  const code = request.nextUrl.searchParams.get("code")
  const error = request.nextUrl.searchParams.get("error")
  const state = request.nextUrl.searchParams.get("state")

  if (error) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(`Google sign-in error: ${error}`)}`, request.url)
    )
  }

  if (!code) {
    return NextResponse.redirect(
      new URL("/login?error=Missing+Google+authorization+code", request.url)
    )
  }

  // Parse state to recover returnTo destination
  let returnTo = "/app/dashboard"
  if (state) {
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString("utf-8"))
      if (decoded?.returnTo && typeof decoded.returnTo === "string" && decoded.returnTo.startsWith("/")) {
        returnTo = decoded.returnTo
      }
    } catch {
      // If state is not JSON base64url, keep default returnTo
    }
  }

  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ""
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || ""
  const redirectUri = googleRedirectUri(origin)

  try {
    // 1. Exchange authorization code for Google access token
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    })

    if (!tokenRes.ok) {
      const errText = await tokenRes.text()
      console.error("[Google OAuth] Token exchange failed:", errText)
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("Failed to exchange Google OAuth code. Please check credentials.")}`, request.url)
      )
    }

    const tokens = (await tokenRes.json()) as GoogleTokens

    // 2. Query Google User Info endpoint
    const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })

    if (!userRes.ok) {
      const errText = await userRes.text()
      console.error("[Google OAuth] UserInfo lookup failed:", errText)
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("Could not retrieve Google profile.")}`, request.url)
      )
    }

    const profile = (await userRes.json()) as GoogleUserInfo
    if (!profile.email) {
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("Google account did not return a valid email address.")}`, request.url)
      )
    }

    const email = profile.email.toLowerCase().trim()
    const name = profile.name || email.split("@")[0]

    // 3. Locate or create User
    let user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "asc" },
        },
      },
    })

    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          name,
          status: "ACTIVE",
          adminRole: "NONE",
          emailVerifiedAt: new Date(),
        },
        include: {
          memberships: {
            where: { status: "ACTIVE" },
            orderBy: { createdAt: "asc" },
          },
        },
      })
    }

    if (user.status !== "ACTIVE") {
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("Your account is currently suspended. Please contact support.")}`, request.url)
      )
    }

    // 4. Ensure user has at least one active Workspace Organization
    let targetOrgId = user.memberships[0]?.organizationId

    if (!targetOrgId) {
      const uniqueSuffix = crypto.randomBytes(3).toString("hex")
      const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace"
      const slug = `${baseSlug}-${uniqueSuffix}`

      const newOrg = await prisma.organization.create({
        data: {
          name: `${name}'s Workspace`,
          slug,
          country: "IN",
          timezone: "Asia/Kolkata",
          currency: "INR",
          billingExempt: false,
        },
      })

      await prisma.membership.create({
        data: {
          organizationId: newOrg.id,
          userId: user.id,
          role: "OWNER",
          status: "ACTIVE",
        },
      })

      targetOrgId = newOrg.id
    }

    // 5. Establish Session and Active Workspace Cookie
    await createSession(user.id)
    await setActiveWorkspace(targetOrgId)
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    })

    // 6. Redirect to destination and clear state cookie
    const response = NextResponse.redirect(new URL(returnTo, request.url))
    response.cookies.delete("zk_google_oauth_state")

    return response
  } catch (err: any) {
    console.error("[Google OAuth] Unexpected callback error:", err)
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(err.message || "An unexpected error occurred during Google Sign-In.")}`, request.url)
    )
  }
}
