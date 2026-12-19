import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { prisma } from "@/lib/db/prisma"
import { graphVersion, metaRedirectUri } from "@/lib/meta/graph"
import { popupResult } from "@/lib/meta/popup"
import { MetaCapability, scopesForCapabilities } from "@/lib/meta/scopes"
import { metaLoginConfig } from "@/lib/meta/config"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  const organizationId = await getOnboardingOrganizationId()
  const popup = request.nextUrl.searchParams.get("popup") === "1"
  const origin = requestOrigin(request)
  if (!organizationId)
    return popup ? popupResult(origin, { ok: false, error: "session_expired" }, "/login")
      : NextResponse.redirect(requestUrl(request, "/login"))

  const requested = request.nextUrl.searchParams.get("returnTo") || ""
  const returnTo = (requested.startsWith("/onboarding") || requested.startsWith("/app")) && !requested.startsWith("//") ? requested.split("?")[0] : ""
  // Permit a real OAuth attempt with configured credentials: a successful
  // non-role customer test is what the operator records after this flow.
  // The checklist remains unverified until that test succeeds and is recorded.
  if (!metaLoginConfig().credentialsReady)
    return popup ? popupResult(origin, { ok: false, error: "meta_config_missing" }, returnTo || "/onboarding/meta-connect")
      : NextResponse.redirect(requestUrl(request, `${returnTo || "/onboarding/meta-connect"}?error=meta_config_missing`))
  const appId = process.env.META_APP_ID!
  const supported = new Set<MetaCapability>(["whatsapp", "instagram", "pages", "ads", "commerce"])
  const capabilities = (request.nextUrl.searchParams.get("capability") || "whatsapp")
    .split(",").filter((item): item is MetaCapability => supported.has(item as MetaCapability))

  const state = crypto.randomBytes(32).toString("hex")
  const stateHash = crypto.createHash("sha256").update(state).digest("hex")
  await prisma.oAuthState.create({
    data: { organizationId, stateHash, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  })

  const oauthUrl = new URL(`https://www.facebook.com/${graphVersion()}/dialog/oauth`)
  oauthUrl.searchParams.set("client_id", appId)
  oauthUrl.searchParams.set("redirect_uri", metaRedirectUri(origin))
  oauthUrl.searchParams.set("state", state)
  oauthUrl.searchParams.set("response_type", "code")

  // Capability OAuth uses explicit scopes so one connection flow cannot silently
  // inherit a broader shared Login for Business configuration. Embedded Signup
  // uses its separate WhatsApp-only config_id through the Meta SDK.
  oauthUrl.searchParams.set("scope", scopesForCapabilities(capabilities).map(item => item.scope).join(","))
  oauthUrl.searchParams.set("auth_type", "rerequest")
  // Facebook's compact dialog for login in a popup window.
  if (popup) oauthUrl.searchParams.set("display", "popup")
  const response = NextResponse.redirect(oauthUrl)
  response.cookies.set("meta_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 600,
    path: "/",
  })
  // Lets the setup wizard (/onboarding) receive the user back instead of the separate step pages.
  response.cookies.set("meta_oauth_popup", popup ? "1" : "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: popup ? 600 : 0,
    path: "/",
  })
  if (returnTo)
    response.cookies.set("meta_oauth_return", returnTo, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 600,
      path: "/",
    })
  return response
}
