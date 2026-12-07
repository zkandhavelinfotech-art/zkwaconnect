import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { instagramAppId, instagramRedirectUri } from "@/lib/instagram/oauth"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"

export const runtime = "nodejs"

export async function GET(request: NextRequest) {
  const returnToValue = request.nextUrl.searchParams.get("returnTo") || "/app/meta-account"
  const returnTo = returnToValue.startsWith("/app/") && !returnToValue.startsWith("//") ? returnToValue.split("?")[0] : "/app/meta-account"
  try {
    const { organizationId } = await requireMember({ manager: true })
    const clientId = instagramAppId()
    if (!clientId) return NextResponse.redirect(requestUrl(request, `${returnTo}?instagram_error=instagram_login_not_configured`))

    const state = crypto.randomBytes(32).toString("hex")
    const stateHash = crypto.createHash("sha256").update(state).digest("hex")
    await prisma.oAuthState.create({ data: { organizationId, stateHash, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } })

    const url = new URL("https://www.instagram.com/oauth/authorize")
    url.searchParams.set("client_id", clientId)
    url.searchParams.set("redirect_uri", instagramRedirectUri(requestOrigin(request)))
    url.searchParams.set("response_type", "code")
    url.searchParams.set("scope", "instagram_business_basic,instagram_business_manage_messages")
    url.searchParams.set("state", state)

    const response = NextResponse.redirect(url)
    const secure = process.env.NODE_ENV === "production"
    response.cookies.set("zk_ig_login_state", state, { httpOnly: true, secure, sameSite: "lax", maxAge: 600, path: "/" })
    response.cookies.set("zk_ig_login_return", returnTo, { httpOnly: true, secure, sameSite: "lax", maxAge: 600, path: "/" })
    return response
  } catch (error) {
    const status = (error as { status?: number }).status
    return NextResponse.redirect(requestUrl(request, `${returnTo}?instagram_error=${status === 403 ? "workspace_manager_required" : "sign_in_required"}`))
  }
}
