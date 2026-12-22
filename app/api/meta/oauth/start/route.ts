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
import { decryptMetaToken } from "@/lib/meta/token"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  const session = await getSession()
  const delegatedOrganizationId = request.nextUrl.searchParams.get("organizationId")
  const isSuperAdmin = session?.user?.status === "ACTIVE" && session.user.adminRole === "SUPER_ADMIN"
  if (delegatedOrganizationId && !isSuperAdmin)
    return NextResponse.json({ error: "Only a Super Admin can connect Meta for a tenant workspace." }, { status: 403 })
  const organizationId = delegatedOrganizationId || await getOnboardingOrganizationId()
  const popup = request.nextUrl.searchParams.get("popup") === "1"
  const origin = requestOrigin(request)
  if (!organizationId)
    return popup ? popupResult(origin, { ok: false, error: "session_expired" }, "/login")
      : NextResponse.redirect(requestUrl(request, "/login"))

  const requested = request.nextUrl.searchParams.get("returnTo") || ""
  const returnTo = (requested.startsWith("/onboarding") || requested.startsWith("/app") || (isSuperAdmin && requested.startsWith("/admin/onboarding"))) && !requested.startsWith("//") ? requested.split("?")[0] : ""
  // Permit a real OAuth attempt with configured credentials: a successful
  // non-role customer test is what the operator records after this flow.
  // The checklist remains unverified until that test succeeds and is recorded.
  if (!metaLoginConfig().credentialsReady)
    return popup ? popupResult(origin, { ok: false, error: "meta_config_missing" }, returnTo || "/onboarding/meta-connect")
      : NextResponse.redirect(requestUrl(request, `${returnTo || "/onboarding/meta-connect"}?error=meta_config_missing`))
  // A Super Admin may run a controlled, tenant-scoped diagnostic/repair OAuth
  // even before customer access is attested. Customer workspaces remain blocked.
  if (!metaLoginConfig().ready && !isSuperAdmin)
    return popup ? popupResult(origin, { ok: false, error: "meta_app_unavailable" }, returnTo || "/onboarding/meta-connect")
      : NextResponse.redirect(requestUrl(request, `${returnTo || "/onboarding/meta-connect"}?error=meta_app_unavailable`))
  const appId = process.env.META_APP_ID!
  const supported = new Set<MetaCapability>(["whatsapp", "instagram", "pages", "ads", "commerce"])
  const capabilities = (request.nextUrl.searchParams.get("capability") || "whatsapp")
    .split(",").filter((item): item is MetaCapability => supported.has(item as MetaCapability))

  const state = crypto.randomBytes(32).toString("hex")
  const stateHash = crypto.createHash("sha256").update(state).digest("hex")
  const targetOrganization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } })
  if (!targetOrganization) return NextResponse.json({ error: "Tenant workspace not found." }, { status: 404 })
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
  const requestedScopes = new Set(scopesForCapabilities(capabilities).map(item => item.scope))
  // A workspace stores one Meta token for its WhatsApp, Pages, Instagram and
  // Ads integrations. Carry forward permissions already granted so a later
  // Ads consent does not silently replace a working WhatsApp authorization.
  const existingConnection = await prisma.metaConnection.findFirst({
    where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: { updatedAt: "desc" },
    select: { accessTokenEncrypted: true },
  })
  if (existingConnection?.accessTokenEncrypted) {
    try {
      const existingToken = decryptMetaToken(existingConnection.accessTokenEncrypted)
      const currentPermissions = await metaGraph<{ data?: Array<{ permission: string; status: string }> }>("me/permissions?fields=permission,status&limit=200", existingToken, { signal: AbortSignal.timeout(10_000) })
      for (const item of currentPermissions.data || []) if (item.status === "granted") requestedScopes.add(item.permission)
    } catch {
      // Continue the consent flow. The callback rechecks the old token and will
      // refuse to replace it if its existing grants cannot be verified safely.
    }
  }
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
