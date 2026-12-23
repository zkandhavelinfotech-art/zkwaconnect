export type OnboardingStageStatus = "verified" | "failed" | "pending" | "not-started"

export type OnboardingStage = {
  key: string
  title: string
  detail: string
  status: OnboardingStageStatus
}

export type WhatsAppOnboardingEvidence = {
  businessProfile: { started: boolean; saved: boolean; detail: string }
  metaAuthorization: { started: boolean; verified: boolean; detail: string }
  portfolio: { started: boolean; selected: boolean; accessible: boolean; name: string | null }
  waba: { started: boolean; selected: boolean; accessible: boolean; name: string | null }
  phone: { started: boolean; selected: boolean; verified: boolean; registeredAndConnected: boolean; number: string | null }
  templates: { approvedCount: number; started: boolean; pending: boolean }
  webhook: { subscribed: boolean; inboundEventAt: Date | null; inboundEventType: string | null }
  testMessage: { attempted: boolean; status: string | null; sentAt: Date | null; deliveredAt: Date | null }
}

function getStageStatus(verified: boolean, started: boolean): OnboardingStageStatus {
  if (verified) return "verified"
  return started ? "failed" : "not-started"
}

export function buildWhatsAppOnboardingChecklist(evidence: WhatsAppOnboardingEvidence) {
  const stages: OnboardingStage[] = [
    {
      key: "business_profile",
      title: "Business profile saved",
      detail: evidence.businessProfile.detail,
      status: getStageStatus(evidence.businessProfile.saved, evidence.businessProfile.started),
    },
    {
      key: "meta_authorization",
      title: "Meta authorization valid",
      detail: evidence.metaAuthorization.detail,
      status: getStageStatus(evidence.metaAuthorization.verified, evidence.metaAuthorization.started),
    },
    {
      key: "business_portfolio",
      title: "Business portfolio accessible",
      detail: evidence.portfolio.selected
        ? evidence.portfolio.accessible
          ? `${evidence.portfolio.name || "Selected portfolio"} is accessible through the connected Meta account.`
          : `${evidence.portfolio.name || "Selected portfolio"} is saved, but Meta access could not be verified.`
        : "Select a Business Portfolio in Meta to continue.",
      status: getStageStatus(evidence.portfolio.selected && evidence.portfolio.accessible, evidence.portfolio.started),
    },
    {
      key: "waba_access",
      title: "WhatsApp Business Account accessible",
      detail: evidence.waba.selected
        ? evidence.waba.accessible
          ? `${evidence.waba.name || "Selected WABA"} is accessible through the connected Meta account.`
          : `${evidence.waba.name || "Selected WABA"} is saved, but Meta access could not be verified.`
        : "Select or connect a WhatsApp Business Account.",
      status: getStageStatus(evidence.waba.selected && evidence.waba.accessible, evidence.waba.started),
    },
    {
      key: "phone_verification",
      title: "Phone ownership verified",
      detail: evidence.phone.selected
        ? evidence.phone.verified
          ? `${evidence.phone.number || "Selected number"} is verified by Meta.`
          : `${evidence.phone.number || "Selected number"} is not verified by Meta.`
        : "Add or select the WhatsApp phone number you own.",
      status: getStageStatus(evidence.phone.selected && evidence.phone.verified, evidence.phone.started),
    },
    {
      key: "phone_registration",
      title: "Phone registered and connected",
      detail: evidence.phone.selected
        ? evidence.phone.registeredAndConnected
          ? `${evidence.phone.number || "Selected number"} is registered and connected.`
          : "Meta has not confirmed that the selected phone is registered and connected."
        : "Register the verified phone number with WhatsApp Business Platform.",
      status: getStageStatus(evidence.phone.selected && evidence.phone.registeredAndConnected, evidence.phone.started),
    },
    {
      key: "approved_template",
      title: "Approved template synced",
      detail: evidence.templates.approvedCount > 0
        ? `${evidence.templates.approvedCount} approved template${evidence.templates.approvedCount === 1 ? "" : "s"} available.`
        : "Sync at least one approved WhatsApp template from Meta.",
      status: evidence.templates.approvedCount > 0
        ? "verified"
        : evidence.templates.pending
          ? "pending"
          : getStageStatus(false, evidence.templates.started),
    },
    {
      key: "webhook_inbound",
      title: "Webhook receives inbound messages",
      detail: !evidence.webhook.subscribed
        ? "This app is not currently subscribed to the selected WABA."
        : evidence.webhook.inboundEventAt
          ? `Subscription is active; an inbound event was processed ${evidence.webhook.inboundEventAt.toISOString()}.`
          : "Subscription is active, but no processed inbound message has been observed yet.",
      status: evidence.webhook.subscribed && evidence.webhook.inboundEventAt
        ? "verified"
        : evidence.webhook.subscribed
          ? "pending"
          : getStageStatus(false, Boolean(evidence.webhook.inboundEventAt)),
    },
    {
      key: "test_message_delivery",
      title: "Test message delivered",
      detail: !evidence.testMessage.attempted
        ? "Send a test message and wait for Meta's delivery receipt."
        : evidence.testMessage.deliveredAt || ["DELIVERED", "READ"].includes((evidence.testMessage.status || "").toUpperCase())
          ? `Meta reported ${evidence.testMessage.status?.toUpperCase() || "DELIVERED"}${evidence.testMessage.deliveredAt ? ` at ${evidence.testMessage.deliveredAt.toISOString()}` : ""}.`
          : `Latest test attempt status: ${evidence.testMessage.status || "delivery pending"}. A delivery receipt is required.`,
      status: !evidence.testMessage.attempted
        ? "not-started"
        : ["DELIVERED", "READ"].includes((evidence.testMessage.status || "").toUpperCase()) || Boolean(evidence.testMessage.deliveredAt)
          ? "verified"
          : (evidence.testMessage.status || "").toUpperCase() === "FAILED"
            ? "failed"
            : "pending",
    },
  ]

  const verifiedCount = stages.filter(stage => stage.status === "verified").length
  const hasFailedStage = stages.some(stage => stage.status === "failed")

  return {
    stages,
    verifiedCount,
    summaryStatus: verifiedCount === stages.length ? "green" as const : hasFailedStage ? "red" as const : "orange" as const,
    evidence,
  }
}
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { isWabaSubscribed } from "@/lib/meta/waba"


const inboundMessageEventTypes = [
  "whatsapp.text", "whatsapp.image", "whatsapp.video", "whatsapp.audio", "whatsapp.document",
  "whatsapp.sticker", "whatsapp.interactive", "whatsapp.button", "whatsapp.location", "whatsapp.contacts",
  "whatsapp.order", "whatsapp.reaction",
]

/** Collects the canonical evidence used by every onboarding screen and API. */
export async function getWhatsAppOnboardingChecklist(organizationId: string) {
  const [organization, connection, connectedWaba, anyWaba] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true, country: true, businessType: true, industry: true } }),
    prisma.metaConnection.findFirst({
      where: { organizationId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, businessManagerId: true },
    }),
    prisma.waba.findFirst({
      where: { organizationId, status: "CONNECTED" },
      include: { phoneNumbers: { orderBy: { updatedAt: "desc" } } },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.waba.findFirst({
      where: { organizationId },
      include: { phoneNumbers: { orderBy: { updatedAt: "desc" } } },
      orderBy: { updatedAt: "desc" },
    }),
  ])
  const waba = connectedWaba || anyWaba
  const phone = waba?.phoneNumbers.find(item => item.status === "CONNECTED") || waba?.phoneNumbers[0] || null

  let metaAuthorizationVerified = false
  let metaAuthorizationDetail = "Connect Meta to verify account access."
  let metaToken: string | null = null
  try {
    metaToken = await getMetaAccessToken(organizationId)
    if (metaToken) {
      await metaGraph<{ id: string }>("me?fields=id", metaToken, { signal: AbortSignal.timeout(12_000) })
      metaAuthorizationVerified = true
      metaAuthorizationDetail = "Meta accepted the saved authorization."
    }
  } catch (error) {
    metaAuthorizationDetail = error instanceof Error ? error.message : "Meta authorization check failed."
  }

  let assetToken: string | null = null
  if (waba) {
    try {
      assetToken = await getMetaAccessTokenForWaba(organizationId, waba.wabaId)
    } catch {
      assetToken = null
    }
  }
  const portfolioId = waba?.metaBusinessId || connection?.businessManagerId || null
  const portfolioToken = assetToken || metaToken

  const [liveWaba, livePortfolio, livePhone, subscription, approvedTemplateCount, templateCount, pendingTemplateCount, inboundEvent, recentOutboundMessages] = await Promise.all([
    waba && assetToken
      ? metaGraph<{ id: string }>(`${waba.wabaId}?fields=id`, assetToken, { signal: AbortSignal.timeout(12_000) }).catch(() => null)
      : Promise.resolve(null),
    portfolioId && portfolioToken
      ? metaGraph<{ id: string }>(`${portfolioId}?fields=id`, portfolioToken, { signal: AbortSignal.timeout(12_000) }).catch(() => null)
      : Promise.resolve(null),
    phone && assetToken
      ? metaGraph<{ id: string; code_verification_status?: string; status?: string }>(`${phone.phoneNumberId}?fields=id,code_verification_status,status`, assetToken, { signal: AbortSignal.timeout(12_000) }).catch(() => null)
      : Promise.resolve(null),
    waba && assetToken
      ? isWabaSubscribed(waba.wabaId, assetToken).catch(() => ({ subscribed: false, apps: [] }))
      : Promise.resolve({ subscribed: false, apps: [] }),
    waba ? prisma.template.count({ where: { organizationId, wabaId: waba.id, status: "APPROVED" } }) : Promise.resolve(0),
    waba ? prisma.template.count({ where: { organizationId, wabaId: waba.id } }) : Promise.resolve(0),
    waba ? prisma.template.count({ where: { organizationId, wabaId: waba.id, status: { in: ["PENDING", "pending", "IN_APPEAL"] } } }) : Promise.resolve(0),
    waba ? prisma.webhookEvent.findFirst({
      where: { organizationId, wabaId: waba.wabaId, status: "PROCESSED", eventType: { in: inboundMessageEventTypes } },
      orderBy: { createdAt: "desc" },
      select: { eventType: true, createdAt: true },
    }) : Promise.resolve(null),
    phone ? prisma.message.findMany({
      where: {
        direction: "OUTBOUND",
        conversation: { organizationId, phoneNumberId: phone.id },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { status: true, deliveredAt: true, createdAt: true, metadata: true },
    }) : Promise.resolve(null),
  ])
  // Prisma's JSON path filter differs between PostgreSQL and MySQL. Fetch a
  // bounded, tenant-scoped recent set and identify the setup probe in JS.
  const latestSetupTest = Array.isArray(recentOutboundMessages)
    ? recentOutboundMessages.find((message) => Boolean(message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata) && "setupTest" in message.metadata && message.metadata.setupTest === true)) || null
    : null
  const portfolioAccessible = Boolean(portfolioId && livePortfolio?.id === portfolioId)
  const wabaAccessible = Boolean(waba && liveWaba?.id === waba.wabaId)
  // Successful local registration is recorded only after Meta accepts /register.
  // The Graph phone-number `status` field is not consistently available across
  // API versions; requiring it here kept Go Live locked after the UI confirmed
  // registration. Use persisted verification + registration evidence, with a
  // live Meta verification value as an additional confirmation when available.
  const phoneVerified = phone?.verificationStatus === "VERIFIED" || livePhone?.code_verification_status === "VERIFIED"
  const phoneRegisteredAndConnected = Boolean(phone?.status === "CONNECTED" && phoneVerified)
  const businessProfileSaved = Boolean(organization?.name.trim() && organization.country.trim() && organization.businessType?.trim() && organization.industry?.trim())
  const missingBusinessProfileFields = [
    !organization?.name.trim() ? "business/workspace name" : null,
    !organization?.country.trim() ? "country" : null,
    !organization?.businessType?.trim() ? "business type" : null,
    !organization?.industry?.trim() ? "industry" : null,
  ].filter((item): item is string => Boolean(item))
  const evidence: WhatsAppOnboardingEvidence = {
    businessProfile: {
      started: Boolean(organization?.name || organization?.country || organization?.businessType || organization?.industry),
      saved: businessProfileSaved,
      detail: businessProfileSaved ? `${organization!.name} business profile is saved.` : `Missing: ${missingBusinessProfileFields.join(", ")}. Save these workspace details in Business Profile settings.`,
    },
    metaAuthorization: {
      started: Boolean(connection),
      verified: metaAuthorizationVerified,
      detail: metaAuthorizationDetail,
    },
    portfolio: {
      started: Boolean(portfolioId),
      selected: Boolean(portfolioId),
      accessible: portfolioAccessible,
      name: portfolioId,
    },
    waba: { started: Boolean(waba), selected: Boolean(waba), accessible: wabaAccessible, name: waba?.name || null },
    phone: {
      started: Boolean(phone),
      selected: Boolean(phone),
      verified: phoneVerified,
      registeredAndConnected: phoneRegisteredAndConnected,
      number: phone?.phoneNumber || null,
    },
    templates: { approvedCount: approvedTemplateCount, started: templateCount > 0, pending: pendingTemplateCount > 0 },
    webhook: { subscribed: subscription.subscribed, inboundEventAt: inboundEvent?.createdAt || null, inboundEventType: inboundEvent?.eventType || null },
    testMessage: {
      attempted: Boolean(latestSetupTest),
      status: latestSetupTest?.status || null,
      sentAt: latestSetupTest?.createdAt || null,
      deliveredAt: latestSetupTest?.deliveredAt || null,
    },
  }

  return buildWhatsAppOnboardingChecklist(evidence)
}
