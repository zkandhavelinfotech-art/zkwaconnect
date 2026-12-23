import { NextResponse } from "next/server"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { prisma } from "@/lib/db/prisma"
import { metaLoginConfig } from "@/lib/meta/config"

export const runtime = "nodejs"

// POST /api/whatsapp/onboarding/initiate
// Initiates an automated WhatsApp onboarding session for the authenticated workspace.
export async function POST(request: Request) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized. Please sign in to continue." }, { status: 401 })
    }

    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        wabas: {
          include: {
            phoneNumbers: true,
          },
        },
      },
    })

    if (!org) {
      return NextResponse.json({ error: "Organization workspace not found." }, { status: 404 })
    }

    const platformConfig = await metaLoginConfig()
    const existingWaba = org.wabas[0] || null
    const existingPhone = existingWaba?.phoneNumbers[0] || null

    const sessionId = `ob_sess_${organizationId}_${Date.now()}`

    // Pre-flight readiness checks
    const readiness = {
      platformReady: platformConfig.ready,
      credentialsReady: platformConfig.credentialsReady,
      platformMissing: platformConfig.missing,
      embeddedSignupReady: platformConfig.embeddedSignupReady,
      // Keep the browser preflight consistent with the server-side OAuth app.
      appId: process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "",
      configId: process.env.NEXT_PUBLIC_META_CONFIG_ID || "",
      graphVersion: process.env.META_GRAPH_API_VERSION || "v27.0",
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
      },
      hasExistingConnection: Boolean(existingWaba && existingPhone?.status === "CONNECTED"),
      currentStatus: existingWaba
        ? existingPhone?.status === "CONNECTED"
          ? "CONNECTED"
          : "REGISTRATION_PENDING"
        : "NOT_STARTED",
      preflightChecklist: [
        {
          id: "fresh_phone",
          title: "Fresh / Eligible Phone Number",
          description: "Must be able to receive SMS or Voice OTP and not currently linked to WhatsApp consumer or business mobile app.",
          passed: true,
        },
        {
          id: "business_details",
          title: "Legal Business Name & Address",
          description: "Entity details matching official registration documents (e.g. GSTIN / PAN).",
          passed: Boolean(org.name),
        },
        {
          id: "portfolio_admin",
          title: "Meta Business Portfolio access",
          description: "The signed-in Facebook user must have access to the intended portfolio and WABA. Meta will show the assets available to select during authorization.",
          passed: Boolean(existingWaba),
        },
        {
          id: "meta_platform",
          title: "Verified WhatsApp integration",
          description: "Server credentials and a successful non-app-role customer login test are required. Meta Tech Provider verification and Advanced Access remain separate Meta console requirements.",
          passed: platformConfig.ready,
        },
        {
          id: "embedded_signup_config",
          title: "WhatsApp Embedded Signup configuration",
          description: "A real WhatsApp-only configuration ID is required for self-serve new WABA signup; a numeric format check does not prove it is correctly configured in Meta.",
          passed: platformConfig.embeddedSignupReady,
        },
      ],
    }

    return NextResponse.json({
      ok: true,
      sessionId,
      status: readiness.currentStatus === "CONNECTED" ? "CONNECTED" : "INITIATED",
      readiness,
      message: readiness.platformReady && readiness.embeddedSignupReady
        ? "Onboarding initialized. Meta will validate customer permissions and asset access during login."
        : !readiness.platformReady
        ? "Meta customer access has not been verified. Complete a successful non-app-role OAuth test before enabling customer login."
        : "WhatsApp Embedded Signup is unavailable until Super Admin sets a real WhatsApp configuration ID. Existing WABAs may be connected through scoped OAuth.",
    })
  } catch (error: any) {
    console.error("[WHATSAPP_ONBOARDING_INITIATE_ERROR]", error)
    return NextResponse.json(
      { error: error?.message || "Failed to initialize onboarding session." },
      { status: 500 }
    )
  }
}
