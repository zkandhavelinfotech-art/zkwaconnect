import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { metaRedirectUri, metaGraph, MetaApiError } from "@/lib/meta/graph"
import { exchangeCode, exchangeForLongLived, saveMetaConnection } from "@/lib/meta/connection"
import { decryptMetaToken } from "@/lib/meta/token"
import { popupResult } from "@/lib/meta/popup"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"
import { diagnoseMetaOAuthFailure } from "@/lib/meta/setup-diagnostics"
import { getSession } from "@/lib/auth/session"
import { scopesForCapabilities } from "@/lib/meta/scopes"

export const runtime = "nodejs"

function safePath(value: string | undefined) {
  return value && (value.startsWith("/onboarding") || value.startsWith("/app") || value.startsWith("/admin/onboarding") || value === "/admin/meta-setup") && !value.startsWith("//") ? value : null
}

function returnToSetup(request: NextRequest, error?: string, reason?: string | null) {
  const back = safePath(request.cookies.get("meta_oauth_return")?.value)
  const target = requestUrl(request, back || (error ? "/onboarding/meta-connect" : "/onboarding/waba-setup"))
  if (error) target.searchParams.set("error", error)
  if (reason) target.searchParams.set("reason", reason.slice(0, 200))
  // Popup logins report back to the opening tab instead of navigating.
  const response = request.cookies.get("meta_oauth_popup")?.value === "1"
    ? popupResult(requestOrigin(request), { ok: !error, error, reason: reason?.slice(0, 200) || null }, `${target.pathname}${target.search}`)
    : NextResponse.redirect(target)
  for (const name of ["meta_oauth_state", "meta_oauth_return", "meta_oauth_popup"]) {
    response.cookies.set(name, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/" })
    response.cookies.set(name, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/api/meta/oauth" })
  }
  return response
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get("code")
  const state = searchParams.get("state")
  if (searchParams.has("error") || !code || !state) {
    const diagnostic = diagnoseMetaOAuthFailure([
      searchParams.get("error"), searchParams.get("error_description"), searchParams.get("error_reason"),
    ].filter(Boolean).join(" "))
    return returnToSetup(request, diagnostic.code, diagnostic.message)
  }
  if (request.cookies.get("meta_oauth_state")?.value !== state)
    return returnToSetup(request, "oauth_state_invalid")

  const stateHash = crypto.createHash("sha256").update(state).digest("hex")
  const storedState = await prisma.oAuthState.findUnique({ where: { stateHash } })
  if (!storedState || storedState.expiresAt <= new Date()) {
    if (storedState) await prisma.oAuthState.delete({ where: { id: storedState.id } })
    return returnToSetup(request, "oauth_state_expired")
  }

  const consumed = await prisma.oAuthState.deleteMany({
    where: { stateHash, expiresAt: { gt: new Date() } },
  })
  if (consumed.count !== 1) return returnToSetup(request, "oauth_state_expired")

  try {
    const short = await exchangeCode(code, metaRedirectUri(requestOrigin(request)))
    const longLived = await exchangeForLongLived(short.accessToken)
    const [newProfile, newPermissions] = await Promise.all([
      metaGraph<{ id: string }>("me?fields=id", longLived.accessToken, { signal: AbortSignal.timeout(12_000) }),
      metaGraph<{ data?: Array<{ permission: string; status: string }> }>("me/permissions?fields=permission,status&limit=200", longLived.accessToken, { signal: AbortSignal.timeout(12_000) }),
    ])
    const newGranted = new Set((newPermissions.data || []).filter(item => item.status === "granted").map(item => item.permission))
    const requiredCapabilities = storedState.authorizationPurpose === "META_ADS" ? ["ads"] as const
      : storedState.authorizationPurpose === "META_SOCIAL" ? ["instagram", "pages"] as const
      : storedState.authorizationPurpose === "META_COMMERCE" ? ["commerce"] as const : ["whatsapp"] as const
    const requiredScopes = scopesForCapabilities([...requiredCapabilities]).map(item => item.scope)
    const missingRequired = requiredScopes.filter(scope => !newGranted.has(scope))
    if (missingRequired.length) {
      return returnToSetup(request, "oauth_required_permissions_missing",
        `Meta did not grant ${missingRequired.join(", ")} for this connection. The existing connection was kept.`)
    }
    if (storedState.authorizationPurpose === "META_READINESS_TEST") {
      const admin = await getSession()
      if (admin?.user.adminRole !== "SUPER_ADMIN") return returnToSetup(request, "meta_readiness_test_forbidden")
      const appId = process.env.META_APP_ID || ""
      const key = `meta_customer_oauth_test:${appId}`
      await prisma.platformSetting.upsert({
        where: { key },
        update: { value: JSON.stringify({
          appId,
          oauthSucceeded: true,
          nonAppRoleConfirmed: false,
          metaUserId: newProfile.id,
          grantedScopes: [...newGranted].sort(),
          testedAt: new Date().toISOString(),
        }) },
        create: { key, value: JSON.stringify({
          appId,
          oauthSucceeded: true,
          nonAppRoleConfirmed: false,
          metaUserId: newProfile.id,
          grantedScopes: [...newGranted].sort(),
          testedAt: new Date().toISOString(),
        }) },
      })
      await prisma.auditLog.create({ data: {
        userId: admin.user.id,
        actorType: "ADMIN",
        action: "META_CUSTOMER_OAUTH_TEST_SUCCEEDED",
        resource: "platform",
        metadata: { appId, metaUserId: newProfile.id, grantedScopes: [...newGranted].sort(), nonAppRoleConfirmed: false },
      } }).catch(() => null)
      // Never save the diagnostic access token as a tenant connection.
      return returnToSetup(request)
    }
    const existing = await prisma.metaConnection.findFirst({
      where: { organizationId: storedState.organizationId, authorizationPurpose: storedState.authorizationPurpose, status: "CONNECTED", accessTokenEncrypted: { not: null } },
      orderBy: { updatedAt: "desc" },
      select: { accessTokenEncrypted: true },
    })
    if (existing?.accessTokenEncrypted) {
      try {
        const previousToken = decryptMetaToken(existing.accessTokenEncrypted)
        const [previousProfile, previousPermissions] = await Promise.all([
          metaGraph<{ id: string }>("me?fields=id", previousToken, { signal: AbortSignal.timeout(12_000) }),
          metaGraph<{ data?: Array<{ permission: string; status: string }> }>("me/permissions?fields=permission,status&limit=200", previousToken, { signal: AbortSignal.timeout(12_000) }),
        ])
        if (previousProfile.id !== newProfile.id) {
          return returnToSetup(request, "oauth_meta_account_changed",
            "This login uses a different Facebook account. The existing workspace connection was kept. Disconnect it first if you intend to replace the connected Meta account.")
        }
        const previouslyGranted = (previousPermissions.data || []).filter(item => item.status === "granted").map(item => item.permission)
        const missingPreviouslyGranted = previouslyGranted.filter(permission => !newGranted.has(permission))
        if (missingPreviouslyGranted.length) {
          return returnToSetup(request, "oauth_permission_preservation_failed",
            `Meta did not return previously granted permission(s): ${missingPreviouslyGranted.join(", ")}. The existing workspace connection was kept; no token was replaced.`)
        }
      } catch (error) {
        // A revoked/expired old token can be replaced. Other failures mean we
        // cannot prove that the new token preserves WhatsApp or other access.
        if (!(error instanceof MetaApiError && error.code === 190)) {
          return returnToSetup(request, "oauth_existing_permissions_unverified",
            "Could not verify permissions on the saved Meta connection. The existing token was kept; retry after Meta access is healthy.")
        }
      }
    }
    const metaUserId = await saveMetaConnection(storedState.organizationId,
      { accessToken: longLived.accessToken, expiresIn: longLived.expiresIn ?? 5_184_000 },
      { authorizationPurpose: storedState.authorizationPurpose, requiredScopes })
    const actor = await getSession()
    await prisma.auditLog.create({ data: { organizationId: storedState.organizationId, userId: actor?.user.id || null,
      actorType: actor?.user.adminRole === "SUPER_ADMIN" ? "ADMIN" : "USER", action: "META_OAUTH_CONNECTED", resource: "meta_connection",
      metadata: { metaUserId, delegatedBySuperAdmin: actor?.user.adminRole === "SUPER_ADMIN" } } })
    return returnToSetup(request)
  } catch (error) {
    const diagnostic = diagnoseMetaOAuthFailure(error)
    return returnToSetup(request, diagnostic.code, `${diagnostic.message}${diagnostic.referenceId ? ` (Meta reference: ${diagnostic.referenceId})` : ""}`)
  }
}
