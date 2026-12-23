import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { prisma } from "@/lib/db/prisma"
import { graphVersion, metaRedirectUri } from "@/lib/meta/graph"
import { popupResult } from "@/lib/meta/popup"
import { MetaCapability, scopesForCapabilities } from "@/lib/meta/scopes"
import { metaLoginConfig } from "@/lib/meta/config"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"
import { getSession } from "@/lib/auth/session"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  const session = await getSession()
  const delegatedOrganizationId = request.nextUrl.searchParams.get("organizationId")
  const isSuperAdmin = session?.user?.status === "ACTIVE" && session.user.adminRole === "SUPER_ADMIN"
  if (delegatedOrganizationId && !isSuperAdmin)
    return NextResponse.json({ error: "Only a Super Admin can connect Meta for a tenant workspace." }, { status: 403 })
  const organizationId = delegatedOrganizationId || await getOnboardingOrganizationId()
  const popup = request.nextUrl.searchParams.get("popup") === "1"
  const readinessTest = request.nextUrl.searchParams.get("readinessTest") === "1"
  if (readinessTest && !isSuperAdmin)
    return NextResponse.json({ error: "Only the SaaS Super Admin can run the provider OAuth readiness test." }, { status: 403 })
  const origin = requestOrigin(request)
  if (!organizationId)
    return popup ? popupResult(origin, { ok: false, error: "session_expired" }, "/login")
      : NextResponse.redirect(requestUrl(request, "/login"))

  const requested = request.nextUrl.searchParams.get("returnTo") || ""
  const returnTo = (requested.startsWith("/onboarding") || requested.startsWith("/app") || (isSuperAdmin && (requested.startsWith("/admin/onboarding") || requested === "/admin/meta-setup"))) && !requested.startsWith("//") ? requested.split("?")[0] : ""
  // Permit a real OAuth attempt with configured credentials: a successful
  // non-role customer test is what the operator records after this flow.
  // The checklist remains unverified until that test succeeds and is recorded.
  const platformConfig = await metaLoginConfig()
  if (!platformConfig.credentialsReady)
    return popup ? popupResult(origin, { ok: false, error: "meta_config_missing" }, returnTo || "/onboarding/meta-connect")
      : NextResponse.redirect(requestUrl(request, `${returnTo || "/onboarding/meta-connect"}?error=meta_config_missing`))
  // A Super Admin may run a controlled, tenant-scoped diagnostic/repair OAuth
  // even before customer access is attested. Customer workspaces remain blocked.
  if (!platformConfig.ready && !isSuperAdmin)
    return popup ? popupResult(origin, { ok: false, error: "meta_app_unavailable" }, returnTo || "/onboarding/meta-connect")
      : NextResponse.redirect(requestUrl(request, `${returnTo || "/onboarding/meta-connect"}?error=meta_app_unavailable`))
  const appId = process.env.META_APP_ID!
  const supported = new Set<MetaCapability>(["whatsapp", "instagram", "pages", "ads", "commerce"])
  const capabilities = (request.nextUrl.searchParams.get("capability") || "whatsapp")
    .split(",").filter((item): item is MetaCapability => supported.has(item as MetaCapability))
  const authorizationPurpose = readinessTest ? "META_READINESS_TEST" : capabilities.includes("ads") ? "META_ADS"
    : capabilities.some(capability => capability === "instagram" || capability === "pages") ? "META_SOCIAL"
    : capabilities.includes("commerce") ? "META_COMMERCE" : "WHATSAPP"

  const state = crypto.randomBytes(32).toString("hex")
  const stateHash = crypto.createHash("sha256").update(state).digest("hex")
  const targetOrganization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } })
  if (!targetOrganization) return NextResponse.json({ error: "Tenant workspace not found." }, { status: 404 })
  await prisma.oAuthState.create({
    data: { organizationId, stateHash, authorizationPurpose, expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  })

  const oauthUrl = new URL(`https://www.facebook.com/${graphVersion()}/dialog/oauth`)
  oauthUrl.searchParams.set("client_id", appId)
  oauthUrl.searchParams.set("redirect_uri", metaRedirectUri(origin))
  oauthUrl.searchParams.set("state", state)
  oauthUrl.searchParams.set("response_type", "code")

  // Keep consent scoped to this capability. Every purpose has its own encrypted
  // token row, so Ads or Instagram reconnects cannot replace WhatsApp access.
  const requestedScopes = new Set(scopesForCapabilities(capabilities).map(item => item.scope))
  oauthUrl.searchParams.set("scope", [...requestedScopes].join(","))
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
