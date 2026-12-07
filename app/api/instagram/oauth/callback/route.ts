import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { encryptMetaToken } from "@/lib/meta/token"
import { graphVersion } from "@/lib/meta/graph"
import { instagramAppId, instagramAppSecret, instagramRedirectUri } from "@/lib/instagram/oauth"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"

export const runtime = "nodejs"

function returnTo(request: NextRequest, error?: string, warning?: string) {
  const path = request.cookies.get("zk_ig_login_return")?.value || "/app/meta-account"
  const target = requestUrl(request, path.startsWith("/app/") && !path.startsWith("//") ? path : "/app/meta-account")
  if (error) target.searchParams.set("instagram_error", error.slice(0, 180))
  else target.searchParams.set("instagram", "connected")
  if (warning) target.searchParams.set("instagram_warning", warning.slice(0, 180))
  const response = NextResponse.redirect(target)
  for (const name of ["zk_ig_login_state", "zk_ig_login_return"])
    response.cookies.set(name, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/" })
  return response
}

async function graphInstagram<T>(path: string, token?: string): Promise<T> {
  const url = new URL(`https://graph.instagram.com/${path.replace(/^\//, "")}`)
  const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : undefined, cache: "no-store", signal: AbortSignal.timeout(20000) })
  const body = await response.json().catch(() => ({})) as T & { error?: { message?: string } }
  if (!response.ok || body.error) throw new Error(body.error?.message || "Instagram Graph API request failed.")
  return body
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const state = searchParams.get("state") || ""
  if (searchParams.has("error")) return returnTo(request, searchParams.get("error_description") || searchParams.get("error") || "instagram_login_denied")
  if (!state || request.cookies.get("zk_ig_login_state")?.value !== state) return returnTo(request, "instagram_login_state_invalid")

  const stateHash = crypto.createHash("sha256").update(state).digest("hex")
  const savedState = await prisma.oAuthState.findUnique({ where: { stateHash } })
  if (!savedState || savedState.expiresAt <= new Date()) return returnTo(request, "instagram_login_state_expired")
  const consumed = await prisma.oAuthState.deleteMany({ where: { stateHash, expiresAt: { gt: new Date() } } })
  if (consumed.count !== 1) return returnTo(request, "instagram_login_state_expired")

  const code = searchParams.get("code")
  const clientId = instagramAppId()
  const clientSecret = instagramAppSecret()
  if (!code || !clientId || !clientSecret) return returnTo(request, "instagram_login_configuration_missing")

  try {
    const redirectUri = instagramRedirectUri(requestOrigin(request))
    const exchange = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "authorization_code", redirect_uri: redirectUri, code }),
      cache: "no-store", signal: AbortSignal.timeout(20000),
    })
    const short = await exchange.json().catch(() => ({})) as { access_token?: string; user_id?: string; error_message?: string; error_type?: string }
    if (!exchange.ok || !short.access_token) throw new Error(short.error_message || "Instagram authorization code exchange failed.")

    const longUrl = new URL("https://graph.instagram.com/access_token")
    longUrl.searchParams.set("grant_type", "ig_exchange_token")
    longUrl.searchParams.set("client_secret", clientSecret)
    longUrl.searchParams.set("access_token", short.access_token)
    const longResponse = await fetch(longUrl, { cache: "no-store", signal: AbortSignal.timeout(20000) })
    const long = await longResponse.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: { message?: string } }
    if (!longResponse.ok || !long.access_token) throw new Error(long.error?.message || "Could not obtain a long-lived Instagram token.")

    const profile = await graphInstagram<{ id?: string; user_id?: string; username?: string }>(`${graphVersion()}/me?fields=id,user_id,username`, long.access_token)
    const igUserId = profile.user_id || profile.id || short.user_id
    if (!igUserId) throw new Error("Instagram did not return an account ID.")
    const taken = await prisma.instagramAccount.findUnique({ where: { igUserId } })
    if (taken && taken.organizationId !== savedState.organizationId)
      return returnTo(request, "instagram_account_linked_to_another_workspace")

    const fields = {
      organizationId: savedState.organizationId,
      pageId: null,
      pageName: null,
      igUserId,
      username: profile.username || `instagram_${igUserId}`,
      pageTokenEncrypted: encryptMetaToken(long.access_token),
      connectionType: "INSTAGRAM_LOGIN",
      status: "CONNECTED",
    }
    if (taken) await prisma.instagramAccount.update({ where: { id: taken.id }, data: fields })
    else await prisma.instagramAccount.create({ data: fields })

    let warning = ""
    try {
      const subscribeUrl = new URL(`https://graph.instagram.com/${graphVersion()}/${igUserId}/subscribed_apps`)
      subscribeUrl.searchParams.set("subscribed_fields", "messages")
      const subscribed = await fetch(subscribeUrl, { method: "POST", headers: { Authorization: `Bearer ${long.access_token}` }, cache: "no-store" })
      const body = await subscribed.json().catch(() => ({})) as { error?: { message?: string } }
      if (!subscribed.ok || body.error) warning = "account_saved_webhook_subscription_needs_review"
    } catch { warning = "account_saved_webhook_subscription_needs_review" }

    // Keep the token lifetime visible to the operator without exposing the token itself.
    if (long.expires_in) console.info(`[Instagram Login] Connected account ${igUserId}; token expiry ${new Date(Date.now() + long.expires_in * 1000).toISOString()}`)
    return returnTo(request, undefined, warning || undefined)
  } catch (error) {
    console.error("[Instagram Login] OAuth exchange failed:", error instanceof Error ? error.message : "Unknown error")
    return returnTo(request, error instanceof Error ? error.message : "instagram_login_failed")
  }
}
