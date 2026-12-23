import { NextResponse } from "next/server"
import { z } from "zod"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { exchangeCode, saveMetaConnection } from "@/lib/meta/connection"
import { metaGraph } from "@/lib/meta/graph"
import { WHATSAPP_CONNECTION_SCOPES } from "@/lib/meta/connection-policy"

export const runtime = "nodejs"

const schema = z.object({
  code: z.string().min(10).max(2000),
  sessionId: z.string().optional(),
})

// POST /api/whatsapp/onboarding/exchange-token
// Server-side exchange of Meta OAuth authorization code for verified system user token.
export async function POST(request: Request) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized. Sign in to continue." }, { status: 401 })
    }

    const body = await request.json()
    const input = schema.parse(body)

    // Securely exchange auth code via Graph API
    const token = await exchangeCode(input.code)

    // Save only after Meta confirms that this token has the required grants.
    // Never invent a successful permission result when Graph is unavailable.
    await saveMetaConnection(organizationId, token, {
      authorizationPurpose: "WHATSAPP",
      requiredScopes: WHATSAPP_CONNECTION_SCOPES,
    })
    const permissions = await metaGraph<{ data?: Array<{ permission: string; status: string }> }>(
      "me/permissions?fields=permission,status&limit=200", token.accessToken,
    )
    const grantedScopes = (permissions.data || []).filter(item => item.status === "granted").map(item => item.permission)

    return NextResponse.json({
      ok: true,
      tokenType: "bearer",
      expiresIn: token.expiresIn || 5184000,
      grantedScopes,
      status: "BUSINESS_SELECTION",
      message: "OAuth authorization code exchanged successfully. Scopes verified.",
    })
  } catch (error: any) {
    console.error("[WHATSAPP_TOKEN_EXCHANGE_ERROR]", error)
    return NextResponse.json(
      {
        error: error?.message || "Token exchange failed. Please restart Facebook login.",
        status: "FAILED",
      },
      { status: 400 }
    )
  }
}
