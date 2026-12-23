import { prisma } from "@/lib/db/prisma"
import { encryptMetaToken } from "@/lib/meta/token"
import { graphVersion, metaGraph, MetaApiError } from "@/lib/meta/graph"
import { resolveWorkspaceBusinessId } from "@/lib/meta/workspace-assets"
import { inferMetaAuthorizationPurpose, missingMetaScopes } from "@/lib/meta/connection-policy"

// Exchanges a Facebook Login authorization code for an access token. redirectUri is required for the
// redirect flow and must be omitted for codes from the JavaScript SDK (Embedded Signup).
export async function exchangeCode(code: string, redirectUri?: string) {
  const appId = process.env.META_APP_ID
  const appSecret = process.env.META_APP_SECRET
  if (!appId || !appSecret) throw new Error("Meta OAuth is not configured")
  const url = new URL(`https://graph.facebook.com/${graphVersion()}/oauth/access_token`)
  url.searchParams.set("client_id", appId)
  url.searchParams.set("client_secret", appSecret)
  if (redirectUri) url.searchParams.set("redirect_uri", redirectUri)
  url.searchParams.set("code", code)
  const response = await fetch(url, { cache: "no-store" })
  const body = await response.json() as { access_token?: string; expires_in?: number; error?: { message?: string; error_user_msg?: string; code?: number; error_subcode?: number; fbtrace_id?: string } }
  if (!response.ok || !body.access_token) throw new MetaApiError(body.error?.error_user_msg || body.error?.message || "Could not exchange Meta authorization code",
    typeof body.error?.code === "number" ? body.error.code : null, response.status, undefined,
    typeof body.error?.error_subcode === "number" ? body.error.error_subcode : null, undefined, body.error?.fbtrace_id)
  return { accessToken: body.access_token, expiresIn: body.expires_in }
}

export async function exchangeForLongLived(accessToken: string) {
  const url = new URL(`https://graph.facebook.com/${graphVersion()}/oauth/access_token`)
  url.searchParams.set("grant_type", "fb_exchange_token")
  url.searchParams.set("client_id", process.env.META_APP_ID || "")
  url.searchParams.set("client_secret", process.env.META_APP_SECRET || "")
  url.searchParams.set("fb_exchange_token", accessToken)
  const response = await fetch(url, { cache: "no-store" })
  const body = await response.json() as { access_token?: string; expires_in?: number; error?: { message?: string; error_user_msg?: string; code?: number; error_subcode?: number; fbtrace_id?: string } }
  if (!response.ok || !body.access_token) throw new MetaApiError(body.error?.error_user_msg || body.error?.message || "Could not obtain a long-lived Meta token",
    typeof body.error?.code === "number" ? body.error.code : null, response.status, undefined,
    typeof body.error?.error_subcode === "number" ? body.error.error_subcode : null, undefined, body.error?.fbtrace_id)
  return { accessToken: body.access_token, expiresIn: body.expires_in }
}

// Stores the workspace's Meta token (encrypted) and marks the Meta step of onboarding done.
export async function saveMetaConnection(organizationId: string, token: { accessToken: string; expiresIn?: number },
  context: { authorizationPurpose?: string; loginConfigId?: string; requiredScopes?: readonly string[] } = {}) {
  const profile = await metaGraph<{ id: string }>("me?fields=id", token.accessToken)
  let grantedScopes: string[] = []
  let permissionsChecked = false
  try {
    const permissions = await metaGraph<{ data?: Array<{ permission: string; status: string }> }>(
      "me/permissions?fields=permission,status&limit=200", token.accessToken,
    )
    grantedScopes = (permissions.data || []).filter(item => item.status === "granted").map(item => item.permission)
    permissionsChecked = true
  } catch (error) {
    // Keep the connection usable, but leave permissions unknown for the health check.
    if (context.requiredScopes?.length)
      throw new Error(`Meta permissions could not be verified, so this connection was not saved. ${error instanceof Error ? error.message : "Retry the connection."}`)
  }
  const required = context.requiredScopes || []
  const missing = missingMetaScopes(grantedScopes, required)
  if (missing.length) throw Object.assign(new Error(`Meta did not grant the required WhatsApp permission(s): ${missing.join(", ")}. The previous connection was kept.`), { status: 403 })
  const purpose = context.authorizationPurpose || inferMetaAuthorizationPurpose(grantedScopes)
  const data = {
    metaUserId: profile.id, accessTokenEncrypted: encryptMetaToken(token.accessToken), status: "CONNECTED" as const, connectedAt: new Date(),
    // Store an empty, verified grant list rather than retaining stale permissions from an older token.
    grantedScopes: permissionsChecked ? grantedScopes : undefined,
    authorizationPurpose: purpose,
    providerAppId: process.env.META_APP_ID || undefined,
    loginConfigId: context.loginConfigId || null,
    lastValidatedAt: new Date(),
    // Embedded Signup business tokens have no expiry; user tokens last about 60 days.
    tokenExpiresAt: token.expiresIn ? new Date(Date.now() + token.expiresIn * 1000) : null,
  }
  // Keep capability tokens in separate rows: WhatsApp-only Embedded Signup must
  // not replace an Ads/Instagram token (or vice versa) for the same workspace.
  const existing = await prisma.metaConnection.findFirst({ where: { organizationId, authorizationPurpose: purpose }, orderBy: { updatedAt: "desc" } })
  if (existing) await prisma.metaConnection.update({ where: { id: existing.id }, data })
  else await prisma.metaConnection.create({ data: { organizationId, ...data } })

  await resolveWorkspaceBusinessId(organizationId, token.accessToken).catch(() => null)

  const onboarding = await prisma.onboarding.findUnique({ where: { organizationId } })
  if (onboarding?.phoneVerified) {
    await prisma.onboarding.update({ where: { organizationId }, data: { metaConnected: true } })
  } else {
    await prisma.onboarding.upsert({
      where: { organizationId },
      create: { organizationId, metaConnected: true, currentStep: "WABA_PENDING", status: "WABA_PENDING" },
      update: { metaConnected: true, currentStep: "WABA_PENDING", status: "WABA_PENDING" },
    })
  }
  return profile.id
}
