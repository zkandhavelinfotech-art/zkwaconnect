import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { createSession, setActiveWorkspace } from "@/lib/auth/session"
import { recordWorkspaceLogin } from "@/lib/product/growth-tracking"
import { googleAppOrigin, googleRedirectUri } from "@/lib/auth/google-oauth"
import { requestOrigin } from "@/lib/auth/request-origin"
import { createWorkspace } from "@/lib/workspaces"

export const runtime = "nodejs"

interface GoogleTokens {
  access_token: string
  expires_in: number
  id_token?: string
  token_type: string
  scope: string
  refresh_token?: string
}

function tokenExchangeMessage(code: string | undefined, description: string | undefined) {
  switch (code) {
    case "invalid_client":
      return "Google rejected this OAuth client. Confirm GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET belong to the same Web application client, then restart the app."
    case "redirect_uri_mismatch":
      return "Google rejected the callback URL. Register the exact callback URL shown in the address bar under the OAuth client's Authorized redirect URIs."
    case "invalid_grant":
      return "Google rejected this sign-in code. It may have expired or already been used; start Google sign-in again. If it repeats, check that the start and callback URLs match exactly."
    case "unauthorized_client":
      return "This Google OAuth client is not allowed to use this sign-in flow. Check the client type and Google Auth Platform configuration."
    case "invalid_request":
      return "Google rejected the sign-in request. Check the OAuth callback URL and Web application client configuration."
    default:
      console.error("[Google OAuth] Token exchange failed with provider error:", (description || code || "unknown").slice(0, 300))
      return "Google could not complete sign-in. Start again; if it repeats, check the OAuth Web client credentials and registered callback URL."
  }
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

type SignupDraft = {
  jobTitle?: string; phone: string; businessName: string; legalName: string; businessType: string; industry: string
  businessWebsite?: string; country: string; state: string; gstin?: string
  billingAddress: string; billingCity: string; billingPostalCode: string
  wabaIntent: "CREATE_OR_SELECT" | "MIGRATE" | "ISSUE_HELP"; hasMetaPortfolio: "YES" | "NO" | "UNSURE"
  currentProvider?: string; migrationPhone?: string; existingWabaId?: string; issueType?: string; issueDetails?: string
  acceptTerms: true
}

function businessRegistrationUrl(appOrigin: string, email: string, name: string, reason: "new_google_account" | "missing_workspace") {
  const url = new URL("/register", appOrigin)
  // These values are display-only convenience values. Registration still has
  // to complete business data, accept the terms and run its server-side checks.
  url.searchParams.set("email", email)
  url.searchParams.set("name", name)
  url.searchParams.set("google", "verified")
  url.searchParams.set("reason", reason)
  return url
}

// GET /api/auth/callback/google
// Handles Google OAuth 2.0 authorization code exchange and auto-provisions session and workspace.
export async function GET(request: NextRequest) {
  const origin = requestOrigin(request)
  const appOrigin = googleAppOrigin(origin)
  const code = request.nextUrl.searchParams.get("code")
  const error = request.nextUrl.searchParams.get("error")
  const state = request.nextUrl.searchParams.get("state")
  const expectedState = request.cookies.get("zk_google_oauth_state")?.value
  const draftCookie = request.cookies.get("zk_google_signup_draft")?.value
  let signupDraft: SignupDraft | null = null

  if (error) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(`Google sign-in error: ${error}`)}`, appOrigin)
    )
  }

  if (!code) {
    return NextResponse.redirect(
      new URL("/login?error=Missing+Google+authorization+code", appOrigin)
    )
  }

  if (!state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/login?error=Google+sign-in+session+expired.+Please+try+again.", appOrigin))
  }

  // Parse state to recover returnTo destination
  let returnTo = "/app/dashboard"
  let signupFlow = false
  if (state) {
    try {
      const decoded = JSON.parse(Buffer.from(state, "base64url").toString("utf-8"))
      if (decoded?.returnTo && typeof decoded.returnTo === "string" && decoded.returnTo.startsWith("/")) {
        returnTo = decoded.returnTo
      }
      signupFlow = decoded?.mode === "signup"
    } catch {
      // If state is not JSON base64url, keep default returnTo
    }
  }
  // A registration draft is only valid for a state created by the business
  // registration form. This prevents a stale browser cookie from changing a
  // normal Google login into a client-workspace signup.
  if (signupFlow && draftCookie) {
    try { signupDraft = JSON.parse(Buffer.from(draftCookie, "base64url").toString("utf-8")) as SignupDraft }
    catch { signupDraft = null }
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
      let providerError: { error?: string; error_description?: string } = {}
      try { providerError = JSON.parse(errText) as typeof providerError } catch { /* Google normally returns JSON */ }
      console.error("[Google OAuth] Token exchange failed:", {
        error: providerError.error || "unknown",
        description: (providerError.error_description || "").slice(0, 300),
        redirectUri,
        clientIdConfigured: Boolean(clientId),
        clientSecretConfigured: Boolean(clientSecret),
      })
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent(tokenExchangeMessage(providerError.error, providerError.error_description))}`, appOrigin)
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
        new URL(`/login?error=${encodeURIComponent("Could not retrieve Google profile.")}`, appOrigin)
      )
    }

    const profile = (await userRes.json()) as GoogleUserInfo
    if (!profile.email || !profile.email_verified) {
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("Google did not confirm this email address as verified.")}`, appOrigin)
      )
    }

    const email = profile.email.toLowerCase().trim()
    const name = profile.name || email.split("@")[0]

    // 3. Look up the Google email in the client-account tables. A normal
    // Google sign-in must never silently create a user or a tenant: customers
    // first register their business and WABA requirement.
    let user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "asc" },
        },
      },
    })

    if (!user && !signupDraft) {
      return NextResponse.redirect(businessRegistrationUrl(appOrigin, email, name, "new_google_account"))
    }

    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          name,
          phone: signupDraft?.phone || null,
          jobTitle: signupDraft?.jobTitle || null,
          status: "ACTIVE",
          adminRole: "NONE",
          emailVerifiedAt: new Date(),
          termsAcceptedAt: signupDraft?.acceptTerms ? new Date() : null,
          termsVersion: signupDraft?.acceptTerms ? (process.env.TERMS_VERSION || "2026-11-28") : null,
          privacyVersion: signupDraft?.acceptTerms ? (process.env.PRIVACY_VERSION || "2026-11-28") : null,
        },
        include: {
          memberships: {
            where: { status: "ACTIVE" },
            orderBy: { createdAt: "asc" },
          },
        },
      })
    }

    if (user.status === "INACTIVE" && user.emailVerificationTokenHash) {
      user = await prisma.user.update({ where: { id: user.id }, data: {
        status: "ACTIVE", emailVerifiedAt: new Date(), emailVerificationTokenHash: null, emailVerificationExpiresAt: null,
      }, include: { memberships: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } } } })
    }
    if (user.status !== "ACTIVE") {
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("Your account is currently suspended. Please contact support.")}`, appOrigin)
      )
    }

    // Platform owners do not enter a tenant's WABA workspace after Google
    // sign-in. Their destination is the SaaS owner portal, regardless of
    // whether they also belong to internal/client workspaces. Ignore a signup
    // draft for an existing admin, so a stale/accidental registration flow
    // cannot alter one of their workspaces.
    if (user.adminRole !== "NONE") {
      signupDraft = null
      returnTo = "/admin/dashboard"
    }

    // 4. Ensure user has at least one active Workspace Organization
    let targetOrgId = user.memberships[0]?.organizationId

    if (!targetOrgId && !signupDraft) {
      return NextResponse.redirect(businessRegistrationUrl(appOrigin, email, name, "missing_workspace"))
    }

    if (!targetOrgId) {
      const newOrg = await createWorkspace(user.id, {
        name: signupDraft?.businessName || `${name}'s Business`, legalName: signupDraft?.legalName,
        businessType: signupDraft?.businessType, industry: signupDraft?.industry, website: signupDraft?.businessWebsite || undefined,
        email, phone: signupDraft?.phone, country: signupDraft?.country, state: signupDraft?.state, gstin: signupDraft?.gstin,
        billingAddress: signupDraft?.billingAddress, billingCity: signupDraft?.billingCity, billingPostalCode: signupDraft?.billingPostalCode,
        wabaIntent: signupDraft?.wabaIntent, currentProvider: signupDraft?.currentProvider,
        migrationPhone: signupDraft?.migrationPhone, existingWabaId: signupDraft?.existingWabaId,
        issueType: signupDraft?.issueType, issueDetails: signupDraft?.issueDetails,
        hasMetaPortfolio: signupDraft?.hasMetaPortfolio === "YES" ? true : signupDraft?.hasMetaPortfolio === "NO" ? false : undefined,
      })
      targetOrgId = newOrg.id
      if (signupDraft?.wabaIntent === "ISSUE_HELP") {
        await prisma.supportTicket.create({ data: {
          organizationId: newOrg.id, createdBy: user.id, subject: `[WABA Onboarding Registration Help] ${signupDraft.issueType || "WABA issue"}`,
          description: `${signupDraft.issueDetails || "Assistance requested during Google signup."}\n\nOwner: ${name} (${email}, ${signupDraft.phone})\nExisting WABA: ${signupDraft.existingWabaId || "Not provided"}`,
          priority: "HIGH", status: "OPEN",
        } })
        await prisma.onboarding.update({ where: { organizationId: newOrg.id }, data: { status: "MANUAL_REVIEW" } })
      }
    } else if (signupDraft) {
      await prisma.organization.update({ where: { id: targetOrgId }, data: {
        name: signupDraft.businessName, legalName: signupDraft.legalName, businessType: signupDraft.businessType,
        industry: signupDraft.industry, website: signupDraft.businessWebsite || null, phone: signupDraft.phone,
        country: signupDraft.country, state: signupDraft.state, gstin: signupDraft.gstin || null,
        billingAddress: signupDraft.billingAddress, billingCity: signupDraft.billingCity, billingPostalCode: signupDraft.billingPostalCode,
      } })
      await prisma.onboarding.upsert({ where: { organizationId: targetOrgId }, update: {
        wabaIntent: signupDraft.wabaIntent, currentProvider: signupDraft.currentProvider || null,
        migrationPhone: signupDraft.migrationPhone || null, existingWabaId: signupDraft.existingWabaId || null,
        issueType: signupDraft.issueType || null, issueDetails: signupDraft.issueDetails || null,
        hasMetaPortfolio: signupDraft.hasMetaPortfolio === "YES" ? true : signupDraft.hasMetaPortfolio === "NO" ? false : null,
        migrationStatus: signupDraft.wabaIntent === "MIGRATE" ? "REQUESTED" : null,
      }, create: { organizationId: targetOrgId, currentStep: "ACCOUNT_CREATED", status: "ACCOUNT_CREATED",
        wabaIntent: signupDraft.wabaIntent, currentProvider: signupDraft.currentProvider, migrationPhone: signupDraft.migrationPhone,
        existingWabaId: signupDraft.existingWabaId, issueType: signupDraft.issueType, issueDetails: signupDraft.issueDetails,
        hasMetaPortfolio: signupDraft.hasMetaPortfolio === "YES" ? true : signupDraft.hasMetaPortfolio === "NO" ? false : null,
      } })
      if (signupDraft.wabaIntent === "ISSUE_HELP") {
        const duplicate = await prisma.supportTicket.findFirst({ where: { organizationId: targetOrgId, status: { in: ["OPEN", "IN_PROGRESS"] }, subject: { contains: signupDraft.issueType || "WABA issue" } } })
        if (!duplicate) await prisma.supportTicket.create({ data: {
          organizationId: targetOrgId, createdBy: user.id, subject: `[WABA Onboarding Registration Help] ${signupDraft.issueType || "WABA issue"}`,
          description: `${signupDraft.issueDetails || "Assistance requested during Google signup."}\n\nOwner: ${name} (${email}, ${signupDraft.phone})\nExisting WABA: ${signupDraft.existingWabaId || "Not provided"}`,
          priority: "HIGH", status: "OPEN",
        } })
        await prisma.onboarding.update({ where: { organizationId: targetOrgId }, data: { status: "MANUAL_REVIEW" } })
      }
    }

    // 5. Establish Session and Active Workspace Cookie
    await createSession(user.id)
    await setActiveWorkspace(targetOrgId)
    await recordWorkspaceLogin(user.id).catch(error => console.warn("[growth] Could not record workspace login", error))
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    })

    // 6. Redirect to destination and clear state cookie
    const response = NextResponse.redirect(new URL(returnTo, appOrigin))
    const callbackHost = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "")
      .split(",")[0].trim().toLowerCase().split(":")[0]
    const sharedDomain = process.env.NODE_ENV === "production" && (callbackHost === "zkwaconnect.in" || callbackHost.endsWith(".zkwaconnect.in"))
      ? ".zkwaconnect.in"
      : undefined
    response.cookies.set("zk_google_oauth_state", "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/",
      ...(sharedDomain ? { domain: sharedDomain } : {}),
    })
    response.cookies.set("zk_google_signup_draft", "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/",
      ...(sharedDomain ? { domain: sharedDomain } : {}),
    })

    return response
  } catch (err: any) {
    console.error("[Google OAuth] Unexpected callback error:", err)
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(err.message || "An unexpected error occurred during Google Sign-In.")}`, appOrigin)
    )
  }
}
