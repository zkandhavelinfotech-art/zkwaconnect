import { NextRequest, NextResponse } from "next/server"
import { metaLoginConfig } from "@/lib/meta/config"
import { scopesForCapabilities } from "@/lib/meta/scopes"
import { requestOrigin } from "@/lib/auth/request-origin"
import { metaRedirectUri } from "@/lib/meta/graph"

export const runtime = "nodejs"

// GET /api/whatsapp/onboarding/config
// Supplies client SDK with Embedded Signup v5 launch parameters without exposing secrets.
export async function GET(request: NextRequest) {
  const config = await metaLoginConfig()
  // The browser SDK must use the same app whose secret is used by the server
  // to exchange the authorization code. Treat META_APP_ID as canonical.
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || ""
  const configId = process.env.NEXT_PUBLIC_META_CONFIG_ID || ""
  const graphVersion = process.env.META_GRAPH_API_VERSION || "v27.0"
  const agencyId = process.env.META_AGENCY_BUSINESS_ID || ""
  const redirectUri = metaRedirectUri(requestOrigin(request))

  return NextResponse.json({
    ok: true,
    // Do not send customers into Meta until all app-ID-scoped release gates
    // and the non-app-role OAuth test are recorded for this exact app.
    ready: config.ready && config.embeddedSignupReady,
    credentialsReady: config.credentialsReady,
    customerAccessVerified: config.ready,
    missing: [...config.missing, ...(!config.embeddedSignupReady ? ["valid WhatsApp Embedded Signup configuration ID"] : [])],
    appId,
    configId,
    graphVersion,
    sdkVersion: graphVersion,
    embeddedSignupVersion: "v5",
    techProviderName: "Zkandhavel Infotech Private Limited",
    agencyBusinessId: agencyId,
    redirectUri,
    scopes: scopesForCapabilities(["whatsapp"]).map(s => s.scope),
    features: {
      zeroCopyPartnerAssignment: true,
      automaticPhoneRegistration: true,
      embeddedSignupV5: true,
      twilioOptionalGateway: true,
    },
  })
}
