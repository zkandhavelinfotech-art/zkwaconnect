import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { graphVersion, metaGraph } from "@/lib/meta/graph"
import { metaLoginConfig } from "@/lib/meta/config"
import { isWabaSubscribed } from "@/lib/meta/waba"

export const runtime = "nodejs"

export async function GET() {
  const session = await getSession()
  const membership = session?.user.status === "ACTIVE" ? session.user.memberships[0] : undefined
  if (!session || !membership) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
  const organizationId = membership.organizationId

  const [onboarding, connection, waba, organization] = await Promise.all([
    prisma.onboarding.findUnique({ where: { organizationId } }),
    prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null } },
      orderBy: { updatedAt: "desc" } }),
    prisma.waba.findFirst({ where: { organizationId, status: "CONNECTED" }, include: { phoneNumbers: true } }),
    prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true, legalName: true, phone: true, country: true } }),
  ])

  // "Connected" means Meta still accepts the stored token right now, not just that we once saved one.
  let meta: { name: string | null; metaUserId: string | null; connectedAt: Date | null; tokenExpiresAt: Date | null } | null = null
  let metaError: string | null = null
  if (connection?.accessTokenEncrypted) {
    try {
      const profile = await metaGraph<{ id: string; name?: string }>("me?fields=id,name", decryptMetaToken(connection.accessTokenEncrypted))
      meta = { name: profile.name || null, metaUserId: profile.id, connectedAt: connection.connectedAt, tokenExpiresAt: connection.tokenExpiresAt }
    } catch (error) {
      metaError = `Your Meta connection no longer works (${error instanceof Error ? error.message : "token rejected"}). Reconnect to continue.`
    }
  }
  const phone = waba?.phoneNumbers.find(item => item.status === "CONNECTED")
  const [approvedTemplateCount, webhookSubscription, lastWebhookEvent, recentOutbound] = await Promise.all([
    waba ? prisma.template.count({ where: { organizationId, wabaId: waba.wabaId, status: "APPROVED" } }) : Promise.resolve(0),
    waba && connection?.accessTokenEncrypted
      ? isWabaSubscribed(waba.wabaId, decryptMetaToken(connection.accessTokenEncrypted)).catch(() => ({ subscribed: false, apps: [] }))
      : Promise.resolve({ subscribed: false, apps: [] }),
    waba ? prisma.webhookEvent.findFirst({ where: { organizationId, wabaId: waba.wabaId, status: "PROCESSED",
      eventType: { in: ["whatsapp.text", "whatsapp.image", "whatsapp.video", "whatsapp.audio", "whatsapp.document", "whatsapp.sticker", "whatsapp.interactive", "whatsapp.button", "whatsapp.location", "whatsapp.contacts", "whatsapp.order", "whatsapp.reaction"] } },
      orderBy: { createdAt: "desc" }, select: { eventType: true, createdAt: true, status: true } }) : Promise.resolve(null),
    phone ? prisma.message.findMany({ where: { direction: "OUTBOUND", conversation: { organizationId, phoneNumberId: phone.id } }, orderBy: { createdAt: "desc" }, take: 20,
      select: { status: true, createdAt: true, sentAt: true, deliveredAt: true, metadata: true } }) : Promise.resolve([]),
  ])
  const lastTestMessage = recentOutbound.find(message => message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
    && (message.metadata as Record<string, unknown>).setupTest === true) || null
  const metaLogin = metaLoginConfig()
  const coexistenceRequested = onboarding?.coexistenceStatus === "READY_FOR_EMBEDDED_SIGNUP"
  const configId = coexistenceRequested
    ? (process.env.META_COEXISTENCE_CONFIG_ID || "")
    : (process.env.NEXT_PUBLIC_META_CONFIG_ID || "")

  return NextResponse.json({
    account: { name: session.user.name, email: session.user.email, workspace: membership.organization.name, role: membership.role,
      isPlatformAdmin: session.user.adminRole !== "NONE" },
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
    embeddedSignup: metaLogin.credentialsReady && /^\d{5,25}$/.test(configId) && !/your-|replace-with|example|changeme/i.test(configId)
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
    wabaCreated: Boolean(waba),
    phoneRegistered: Boolean(phone),
    phoneVerified: Boolean(phone),
    completedAt: onboarding?.completedAt?.toISOString() ?? null,
    waba: waba ? { name: waba.name, wabaId: waba.wabaId } : null,
    phone: phone ? { phoneNumber: phone.phoneNumber } : null,
    goLive: {
      approvedTemplateCount,
      webhookSubscribed: webhookSubscription.subscribed,
      webhookAppName: webhookSubscription.apps.find(app => app.id === process.env.META_APP_ID)?.name || null,
      lastWebhookEvent: lastWebhookEvent ? { eventType: lastWebhookEvent.eventType, receivedAt: lastWebhookEvent.createdAt.toISOString(), status: lastWebhookEvent.status } : null,
      testMessage: lastTestMessage ? { status: lastTestMessage.status || "UNKNOWN", sentAt: lastTestMessage.sentAt?.toISOString() || lastTestMessage.createdAt.toISOString(), deliveredAt: lastTestMessage.deliveredAt?.toISOString() || null } : null,
    },
  })
}
