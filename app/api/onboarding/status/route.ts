import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { graphVersion, metaGraph } from "@/lib/meta/graph"
import { metaLoginConfig } from "@/lib/meta/config"
import { getWhatsAppOnboardingChecklist } from "@/lib/onboarding/checklist"

export const runtime = "nodejs"

export async function GET() {
  const session = await getSession()
  const membership = session?.user.status === "ACTIVE" ? session.user.memberships[0] : undefined
  if (!session || !membership) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
  const organizationId = membership.organizationId

  const [onboarding, connection, waba, organization, providerAdminCount] = await Promise.all([
    prisma.onboarding.findUnique({ where: { organizationId } }),
    prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null } },
      orderBy: { updatedAt: "desc" } }),
    prisma.waba.findFirst({ where: { organizationId, status: "CONNECTED" }, include: { phoneNumbers: true } }),
    prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true, legalName: true, businessType: true, industry: true, phone: true, country: true } }),
    prisma.user.count({ where: { adminRole: "SUPER_ADMIN", status: "ACTIVE" } }),
  ])

  // "Connected" means Meta still accepts the stored token right now, not just that we once saved one.
  let meta: { name: string | null; metaUserId: string | null; connectedAt: Date | null; tokenExpiresAt: Date | null } | null = null
  let metaError: string | null = null
  let metaToken: string | null = null
  if (connection?.accessTokenEncrypted) {
    try {
      metaToken = decryptMetaToken(connection.accessTokenEncrypted)
      const profile = await metaGraph<{ id: string; name?: string }>("me?fields=id,name", metaToken)
      meta = { name: profile.name || null, metaUserId: profile.id, connectedAt: connection.connectedAt, tokenExpiresAt: connection.tokenExpiresAt }
    } catch (error) {
      metaToken = null
      metaError = `Your Meta connection no longer works (${error instanceof Error ? error.message : "token rejected"}). Reconnect to continue.`
    }
  }
  const phone = waba?.phoneNumbers.find(item => item.status === "CONNECTED") || waba?.phoneNumbers[0]
  const metaLogin = await metaLoginConfig()
  const onboardingChecklist = await getWhatsAppOnboardingChecklist(organizationId)
  const coexistenceRequested = onboarding?.coexistenceStatus === "READY_FOR_EMBEDDED_SIGNUP"
  const configId = coexistenceRequested
    ? (process.env.META_COEXISTENCE_CONFIG_ID || "")
    : (process.env.NEXT_PUBLIC_META_CONFIG_ID || "")

  return NextResponse.json({
    account: { name: session.user.name, email: session.user.email, workspace: membership.organization.name, role: membership.role,
      isPlatformAdmin: session.user.adminRole !== "NONE", isSuperAdmin: session.user.adminRole === "SUPER_ADMIN",
      providerAdminConfigured: providerAdminCount > 0 },
    onboardingRequest: {
      wabaIntent: onboarding?.wabaIntent || "CREATE_OR_SELECT",
      hasMetaPortfolio: onboarding?.hasMetaPortfolio || null,
      currentProvider: onboarding?.currentProvider || null,
      migrationPhone: onboarding?.migrationPhone || null,
      existingWabaId: onboarding?.existingWabaId || null,
      issueType: onboarding?.issueType || null,
      issueDetails: onboarding?.issueDetails || null,
      coexistenceStatus: onboarding?.coexistenceStatus || null,
      coexistenceCheckedAt: onboarding?.coexistenceCheckedAt?.toISOString() || null,
      businessName: organization?.legalName || organization?.name || membership.organization.name,
      businessPhone: organization?.phone || null,
      businessCountry: organization?.country || "IN",
    },
    metaLogin,
    // Served at request time so admin changes to .env apply without rebuilding the browser bundle.
    embeddedSignup: metaLogin.ready && /^\d{5,25}$/.test(configId) && !/your-|replace-with|example|changeme/i.test(configId)
      ? { appId: process.env.META_APP_ID!, configId, graphVersion: graphVersion() } : null,
    coexistence: coexistenceRequested ? {
      requested: true,
      status: onboarding?.coexistenceStatus || null,
      syncStatus: onboarding?.coexistenceSyncStatus || "META_DECIDES_AFTER_SIGNUP",
      configReady: /^\d{5,25}$/.test(configId),
    } : null,
    metaConnected: Boolean(meta),
    meta,
    metaError,
    // Derived from the live records, not the saved flags, so switching accounts can't leave them stale.
    wabaCreated: onboardingChecklist.evidence.waba.accessible,
    phoneRegistered: onboardingChecklist.evidence.phone.registeredAndConnected,
    phoneVerified: onboardingChecklist.evidence.phone.verified,
    completedAt: onboarding?.completedAt?.toISOString() ?? null,
    waba: waba ? { name: waba.name, wabaId: waba.wabaId } : null,
    phone: phone ? { phoneNumber: phone.phoneNumber } : null,
    onboardingChecklist,
    goLive: {
      approvedTemplateCount: onboardingChecklist.evidence.templates.approvedCount,
      webhookSubscribed: onboardingChecklist.evidence.webhook.subscribed,
      webhookAppName: null,
      lastWebhookEvent: onboardingChecklist.evidence.webhook.inboundEventAt
        ? { eventType: onboardingChecklist.evidence.webhook.inboundEventType || "whatsapp.message", receivedAt: onboardingChecklist.evidence.webhook.inboundEventAt.toISOString(), status: "PROCESSED" }
        : null,
      testMessage: onboardingChecklist.evidence.testMessage.attempted
        ? { status: onboardingChecklist.evidence.testMessage.status || "UNKNOWN", sentAt: onboardingChecklist.evidence.testMessage.sentAt?.toISOString() || null, deliveredAt: onboardingChecklist.evidence.testMessage.deliveredAt?.toISOString() || null }
        : null,
    },
  })
}
