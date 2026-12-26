import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { handleInboundMessage } from "@/lib/flows/engine"
import { sendAwayMessageIfClosed, autoAssignConversation } from "@/lib/inbox/automation"
import { applyTemplateEvent } from "@/lib/whatsapp/template-events"
import { emitEvent } from "@/lib/developer/webhooks"
import { recordWhatsAppOrder } from "@/lib/commerce/orders"
import { trackContactLeadCapi, trackOrderPurchaseCapi } from "@/lib/meta/capi"
import { handleCodReply } from "@/lib/integrations/store"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { generateOrderPaymentLink } from "@/lib/commerce/payment-links"
import { handleInstagramEntry } from "@/lib/instagram/accounts"
import { emailAgencyAlert, recordPartnerAlert } from "@/lib/partners/alerts"
import { isRetryableInboundReceipt } from "@/lib/whatsapp/idempotency"
import { webhookDedupeKey } from "@/lib/whatsapp/webhook-dedupe"
import { recordBillableMessageUsage } from "@/lib/billing/messaging"
import { applyRecipientStatus } from "@/lib/campaigns/status"

export const runtime = "nodejs"

type IncomingMessage = {
  id: string
  from: string
  type: string
  timestamp?: string
  text?: { body?: string }
  interactive?: {
    button_reply?: { id?: string; title?: string }
    list_reply?: { id?: string; title?: string }
    nfm_reply?: {
      name?: string
      body?: string
      response_json?: string
    }
  }
  button?: { text?: string; payload?: string }
  referral?: {
    source_type?: string
    source_id?: string
    source_url?: string
    headline?: string
    body?: string
    media_type?: string
    image_url?: string
    video_url?: string
    thumbnail_url?: string
    ctwa_clid?: string
  }
  [key: string]: unknown
}

type IncomingStatus = {
  id: string
  status: string
  timestamp?: string
  recipient_id?: string
  conversation?: {
    id?: string
    origin?: { type?: string }
    expiration_timestamp?: string
  }
  pricing?: {
    billable?: boolean
    pricing_model?: string
    category?: string
  }
  errors?: {
    code?: number
    title?: string
    message?: string
    error_data?: { details?: string }
  }[]
}

type ChangeValue = {
  messaging_product?: string
  metadata?: { phone_number_id?: string; display_phone_number?: string }
  contacts?: { profile?: { name?: string }; wa_id?: string }[]
  messages?: IncomingMessage[]
  statuses?: IncomingStatus[]
  groups?: { group_id?: string; request_id?: string; subject?: string; invite_link?: string; type?: string; errors?: { message?: string }[] }[]
  // Template webhook events
  event?: string
  message_template_id?: number | string
  message_template_name?: string
  message_template_language?: string
  reason?: string | null
  new_category?: string
  // Quality & Name webhook events
  display_phone_number?: string
  phone_number_id?: string
  current_limit?: string
  quality_rating?: string
  decision?: string
  requested_verified_name?: string
  rejection_reason?: string | null
  // Account update events
  phone_number?: string
  ban_info?: Record<string, unknown>
}

type WebhookChange = {
  field?: string
  value?: ChangeValue
}

type WebhookEntry = {
  id?: string
  changes?: WebhookChange[]
}

type WebhookBody = {
  object?: string
  entry?: WebhookEntry[]
}

// GET /api/webhooks/whatsapp
// Verifies webhook subscription challenge from Meta Cloud API
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const mode = params.get("hub.mode")
  const token = params.get("hub.verify_token")
  const challenge = params.get("hub.challenge")

  if (mode === "subscribe" && token && token === process.env.META_VERIFY_TOKEN && challenge) {
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    })
  }

  // Health ping endpoint for monitors
  if (!mode && !challenge) {
    return NextResponse.json({
      ok: true,
      service: "whatsapp-webhook-pipeline",
      status: "ONLINE",
      version: "5.2.0",
      heartbeatAt: new Date().toISOString(),
    })
  }

  return NextResponse.json({ error: "Webhook verification failed." }, { status: 403 })
}

function signatureIsValid(rawBody: string, signature: string | null, secret = process.env.META_APP_SECRET): boolean {
  if (!secret || !signature?.startsWith("sha256=")) return false
  try {
    const expected = Buffer.from(`sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`)
    const received = Buffer.from(signature)
    return expected.length === received.length && crypto.timingSafeEqual(expected, received)
  } catch {
    return false
  }
}

async function claimWebhookEvent(input: {
  organizationId: string | null
  wabaId: string | null
  eventType: string
  externalEventId: string | null
  payload: Prisma.InputJsonValue
}) {
  const dedupeKey = webhookDedupeKey(input)
  try {
    return await prisma.webhookEvent.create({ data: { ...input, dedupeKey, status: "PROCESSING" }, select: { id: true } })
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      const prior = await prisma.webhookEvent.findUnique({ where: { dedupeKey }, select: { id: true, status: true, createdAt: true } })
      if (!prior || prior.status === "PROCESSED") return null
      if (prior.status === "PROCESSING" && Date.now() - prior.createdAt.getTime() < 2 * 60_000) return null
      const reclaimed = await prisma.webhookEvent.updateMany({
        where: { id: prior.id, dedupeKey, status: prior.status, createdAt: prior.createdAt },
        data: { status: "PROCESSING", error: null, processedAt: null, createdAt: new Date() },
      })
      return reclaimed.count ? { id: prior.id } : null
    }
    throw error
  }
}

function parseTimestamp(value?: string | number): Date {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? new Date(parsed * 1000) : new Date()
}

// Process Inbound Customer Message
async function processInboundMessage(
  organizationId: string,
  phoneNumber: NonNullable<Awaited<ReturnType<typeof prisma.phoneNumber.findUnique>>>,
  message: IncomingMessage,
  profileName?: string
) {
  const prior = await prisma.message.findFirst({
    where: { externalMessageId: message.id, direction: "INBOUND" },
    select: { id: true },
  })
  if (prior) return

  let flowData: Record<string, any> | null = null
  if (message.interactive?.nfm_reply?.response_json) {
    try {
      flowData = JSON.parse(message.interactive.nfm_reply.response_json)
    } catch {
      flowData = null
    }
  }

  let body =
    message.text?.body ||
    message.interactive?.button_reply?.title ||
    message.interactive?.list_reply?.title ||
    (flowData ? `📋 Flow Form Submitted: ${Object.entries(flowData).map(([k, v]) => `${k}: ${v}`).join(", ")}` : "") ||
    message.button?.text ||
    ""
  const replyId =
    message.interactive?.button_reply?.id ||
    message.interactive?.list_reply?.id ||
    message.interactive?.nfm_reply?.name ||
    message.button?.payload

  const normalizedText = (body || "").trim().toUpperCase()
  // A user starting a service enquiry is not automatically opting in to marketing.
  let optedInValue = false
  let isOptOutChange = false

  if (["STOP", "UNSUBSCRIBE", "STOPPROMO", "CANCEL", "QUIT", "OPTOUT"].includes(normalizedText)) {
    optedInValue = false
    isOptOutChange = true
  } else if (["START", "UNSTOP", "RESUME"].includes(normalizedText)) {
    optedInValue = true
    isOptOutChange = true
  }

  const contact = await prisma.contact.upsert({
    where: { organizationId_phone: { organizationId, phone: message.from } },
    create: {
      organizationId,
      phone: message.from,
      name: profileName || null,
      source: "WHATSAPP_INBOUND",
      optedIn: optedInValue,
    },
    update: {
      ...(profileName ? { name: profileName } : {}),
    },
  })

  if (isOptOutChange) {
    const priorMetadata = contact.metadata && typeof contact.metadata === "object" && !Array.isArray(contact.metadata)
      ? contact.metadata as Record<string, unknown> : {}
    await prisma.contact.update({ where: { id: contact.id }, data: {
      optedIn: optedInValue,
      metadata: { ...priorMetadata, marketingConsent: {
        status: optedInValue ? "GRANTED" : "REVOKED", source: "WHATSAPP_KEYWORD",
        purpose: "MARKETING", capturedAt: new Date().toISOString(), keyword: normalizedText,
      } } as Prisma.InputJsonValue,
    } })
    await prisma.contactConsent.create({ data: {
      organizationId, contactId: contact.id, channel: "WHATSAPP", purpose: "MARKETING",
      action: optedInValue ? "OPT_IN" : "OPT_OUT", source: "WHATSAPP_KEYWORD",
      details: { keyword: normalizedText, inboundMessageId: message.id }, capturedAt: new Date(),
    } })
  }

  let isNewConversation = false
  let conversation = await prisma.conversation.findFirst({
    where: { organizationId, phoneNumberId: phoneNumber.id, contactId: contact.id, status: "OPEN" },
  })
  if (!conversation) {
    isNewConversation = true
    conversation = await prisma.conversation.create({
      data: {
        organizationId,
        phoneNumberId: phoneNumber.id,
        contactId: contact.id,
        status: "OPEN",
        lastMessageAt: parseTimestamp(message.timestamp),
      },
    })
  }

  // In-Chat Cart / Order handling (Meta WhatsApp Commerce for ZKCommerce)
  if (message.type === "order" && (message as any).order) {
    try {
      const token = await getMetaAccessToken(organizationId)
      const orderRes = await recordWhatsAppOrder({
        organizationId,
        contactId: contact.id,
        conversationId: conversation.id,
        messageId: message.id,
        order: (message as any).order,
        customerName: profileName || null,
        phone: message.from,
        token,
      })
      body = orderRes.summary || "🛒 Order Received"
    } catch (orderErr) {
      console.error("[Webhook] Failed to record WhatsApp order:", orderErr)
      body = "🛒 Incoming Cart / Order"
    }
  }

  const createdMessage = await prisma.message.create({
    data: {
      conversationId: conversation.id,
      externalMessageId: message.id,
      direction: "INBOUND",
      type: (message.type || "text").toUpperCase(),
      content: body || null,
      status: "RECEIVED",
      metadata: message as Prisma.InputJsonValue,
      sentAt: parseTimestamp(message.timestamp),
    },
  })

  await prisma.conversation.update({
    where: { id: conversation.id },
    data: {
      lastMessageAt: parseTimestamp(message.timestamp),
      unreadCount: { increment: 1 },
    },
  })

  // Automated Opt-Out Compliance (Meta & Telecom Policy: STOP, UNSUBSCRIBE, STOPPROMO)
  if (isOptOutChange) {
    const complianceText = !optedInValue
      ? "You have been successfully unsubscribed from promotional broadcasts. You will no longer receive marketing messages from this business. Reply START at any time to re-subscribe."
      : "Welcome back! 🙏 You have been successfully re-subscribed to promotional updates."

    try {
      const token = await getMetaAccessToken(organizationId)
      if (token) {
        await sendAndRecord(
          {
            accessToken: token,
            metaPhoneNumberId: phoneNumber.phoneNumberId,
            to: message.from,
            conversationId: conversation.id,
          },
          { type: "text", text: { preview_url: false, body: complianceText } },
          complianceText,
          { source: "OPT_OUT_COMPLIANCE", action: optedInValue ? "SUBSCRIBE" : "UNSUBSCRIBE" }
        ).catch(err => console.warn("[Webhook] Opt-out compliance reply error:", err))
      }
    } catch (e) {
      console.warn("[Webhook] Opt-out compliance reply error:", e)
    }
  }

  // Record Click-to-WhatsApp (CTWA) Ad Referral if arriving from an ad
  if (message.referral) {
    try {
      await prisma.adReferral.create({
        data: {
          organizationId,
          contactId: contact.id,
          conversationId: conversation.id,
          messageId: createdMessage.id,
          sourceType: message.referral.source_type || "ad",
          sourceId: message.referral.source_id ? String(message.referral.source_id) : null,
          sourceUrl: message.referral.source_url || null,
          headline: message.referral.headline || null,
          body: message.referral.body || null,
          mediaType: message.referral.media_type || null,
          ctwaClid: message.referral.ctwa_clid || null,
        },
      })
    } catch (refErr) {
      console.warn("[Webhook] Could not persist AdReferral:", refErr)
    }
  }

  // Meta WhatsApp Native Flow (In-Chat Form) Submission Handling
  if (flowData) {
    try {
      trackContactLeadCapi(organizationId, contact.id, 250).catch(err => console.warn("[Webhook] CAPI Flow Lead error:", err))

      const currentMeta = (contact.metadata && typeof contact.metadata === "object" && !Array.isArray(contact.metadata)) ? (contact.metadata as Record<string, any>) : {}
      const isCandidate = Boolean(flowData.job_role || flowData.experience || flowData.candidate_name)
      const serviceLabels: Record<string, string> = { cook: "Cook", baby_care: "Baby Care", maid: "Maid", elderly_care: "Elderly Care", home_nursing: "Home Nursing", physiotherapy: "Physiotherapy" }
      const scheduleLabels: Record<string, string> = { part_time_2: "Part-time (2 hours)", part_time_4: "Part-time (4 hours)", part_time_6: "Part-time (6 hours)",
        full_time_8: "Full-time (8 hours)", full_time_10: "Full-time (10 hours)", full_time_12: "Full-time (12 hours)", live_in_24: "Home stay / live-in (24 hours)" }
      const startLabels: Record<string, string> = { immediate: "Immediate", two_three_days: "In 2-3 days", one_week: "In 1 week", ten_days: "In 10 days", one_month: "In 1 month", just_enquiry: "Just enquiry" }
      const rawServiceType = String(flowData.service_type || flowData.service_subcategory || "")
      const serviceType = serviceLabels[rawServiceType] || rawServiceType
      const serviceCategory = /^(cook|baby_care|maid)$/i.test(rawServiceType) ? "Home Care"
        : /^(elderly care|home nursing|physiotherapy)$/i.test(serviceType) ? "Home Nursing" : String(flowData.service_category || "")
      const rawJobRole = String(flowData.job_role || "")
      const jobLabels: Record<string, string> = serviceLabels
      const jobRole = jobLabels[rawJobRole] || rawJobRole
      const nativeAttributes: Record<string, unknown> = isCandidate ? {
        job_role: jobRole, job_experience: flowData.experience || flowData.job_experience || "",
        job_area: flowData.work_area || flowData.job_area || "", job_age: flowData.candidate_age || flowData.job_age || "",
        job_availability: ({ part_time: "Part-time", full_time: "Full-time", live_in: "Live-in" } as Record<string, string>)[String(flowData.work_type || "")] || flowData.work_type || flowData.job_availability || "", job_languages: flowData.languages || flowData.job_languages || "",
        job_expected_salary: flowData.expected_pay || flowData.job_expected_salary || "", job_joining_date: flowData.joining_date || flowData.job_joining_date || "",
        lead_status: "Registered", verification_status: "Pending",
      } : {
        service_category: serviceCategory, service_subcategory: serviceType,
        service_shift: serviceType.toLowerCase() === "physiotherapy" ? `Part-time${flowData.physiotherapy_hours ? ` (${flowData.physiotherapy_hours} hours)` : " (hours to confirm)"}` : scheduleLabels[String(flowData.schedule || "")] || flowData.schedule || flowData.service_shift || "",
        service_area: flowData.service_area || "", service_start_date: startLabels[String(flowData.start_date || "")] || flowData.start_date || flowData.service_start_date || "",
        service_requirements: flowData.requirements || flowData.service_requirements || "",
        meal_preference: flowData.meal_preference || "", family_size: flowData.family_size || "",
        preferred_timing: flowData.preferred_timing || "", dietary_needs: flowData.dietary_needs || "",
        days_per_week: flowData.days_per_week || "", lead_status: "New",
      }
      const submittedName = String(flowData.candidate_name || flowData.customer_name || flowData.full_name || flowData.contact_name || "").trim()
      const oldTags = Array.isArray(contact.tags) ? contact.tags.filter((tag): tag is string => typeof tag === "string") : []
      const leadTag = isCandidate ? "job-seeker" : serviceType ? "customer-enquiry" : ""
      const tags = [...new Set([...oldTags, ...(leadTag ? [leadTag] : []), "whatsapp-native-flow"]) ]
      const hasMarketingChoice = Object.prototype.hasOwnProperty.call(flowData, "marketing_consent")
      const marketingAccepted = hasMarketingChoice && (Array.isArray(flowData.marketing_consent)
        ? flowData.marketing_consent.includes("accept_marketing")
        : ["accept_marketing", "yes", "true", "on"].includes(String(flowData.marketing_consent).toLowerCase()))
      await prisma.contact.update({
        where: { id: contact.id },
        data: {
          ...(submittedName ? { name: submittedName.slice(0, 120) } : {}),
          tags,
          ...(hasMarketingChoice ? { optedIn: marketingAccepted } : {}),
          metadata: {
            ...currentMeta,
            attributes: { ...(currentMeta.attributes || {}), ...flowData, ...nativeAttributes },
            lastFlowSubmission: { date: new Date().toISOString(), fields: flowData },
            ...(hasMarketingChoice ? { marketingConsent: {
              status: marketingAccepted ? "GRANTED" : "NOT_GRANTED", source: "WHATSAPP_NATIVE_FLOW",
              purpose: "MARKETING", capturedAt: new Date().toISOString(),
            } } : {}),
            ...(flowData.service_contact_consent ? { serviceContactConsent: {
              status: Array.isArray(flowData.service_contact_consent) && flowData.service_contact_consent.includes("agree_contact") ? "GRANTED" : "DECLINED",
              source: "WHATSAPP_NATIVE_FLOW", capturedAt: new Date().toISOString(),
            } } : {}),
          },
        },
      }).catch(() => null)
      if (hasMarketingChoice) {
        await prisma.contactConsent.create({ data: {
          organizationId, contactId: contact.id, channel: "WHATSAPP", purpose: "MARKETING",
          action: marketingAccepted ? "OPT_IN" : "DECLINED", source: "WHATSAPP_NATIVE_FLOW",
          details: { flowName: message.interactive?.nfm_reply?.name || null, inboundMessageId: message.id },
          capturedAt: parseTimestamp(message.timestamp),
        } }).catch(error => console.error("[Webhook] Flow consent evidence save failed:", error))
      }
    } catch (e) {
      console.warn("[Webhook] Flow lead update error:", e)
    }
  }

  // Record Icebreaker tap analytics for Click-to-WhatsApp referrals or configured campaign icebreakers
  if (body) {
    const rawText = body.trim()
    const cleanLower = rawText.toLowerCase()
    if (rawText) {
      (async () => {
        try {
          const automationsSetting = await prisma.platformSetting.findUnique({ where: { key: `campaign_automations_${organizationId}` } }).catch(() => null)
          const automationsMap: Record<string, { icebreakers?: unknown[] }> = automationsSetting?.value
            ? (typeof automationsSetting.value === "string" ? JSON.parse(automationsSetting.value) : automationsSetting.value)
            : {}
          const configuredIcebreakers = new Set(
            Object.values(automationsMap)
              .flatMap(item => (Array.isArray(item?.icebreakers) ? item.icebreakers : []))
              .filter((text): text is string => typeof text === "string")
              .map(text => text.trim().toLowerCase())
              .filter(Boolean),
          )
          const isIcebreakerTap = Boolean(message.referral) || configuredIcebreakers.has(cleanLower)
          if (!isIcebreakerTap) return

          const key = `icebreaker_analytics_${organizationId}`
          const setting = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
          const counts: Record<string, number> = setting?.value
            ? (typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value)
            : {}
          counts[rawText] = (counts[rawText] || 0) + 1
          await prisma.platformSetting.upsert({
            where: { key },
            create: { key, value: counts as any, updatedAt: new Date() },
            update: { value: counts as any, updatedAt: new Date() },
          })
        } catch {}
      })()
    }
  }

  // Emit developer webhook event
  await emitEvent(organizationId, "message.received", {
    messageId: createdMessage.id,
    externalMessageId: message.id,
    conversationId: conversation.id,
    from: message.from,
    name: profileName || null,
    text: body,
    type: message.type,
    timestamp: message.timestamp,
  })

  // Automated Anti-RTO: 1-Click WhatsApp Cash on Delivery (COD) Confirmation / Cancellation / Prepay Conversion
  let codAction: string | null = null
  let codOrderId: string | null = null

  if (replyId && /^cod_(confirm|cancel|prepay):(.+)$/.test(replyId)) {
    const match = /^cod_(confirm|cancel|prepay):(.+)$/.exec(replyId)
    if (match) {
      codAction = match[1]
      codOrderId = match[2]
    }
  } else if (body) {
    const cleanLower = body.trim().toLowerCase()
    if (["confirm order", "confirm", "yes, confirm order", "confirm my order", "✅ confirm order", "order confirmed"].includes(cleanLower)) {
      codAction = "confirm"
    } else if (["cancel order", "cancel", "no, cancel order", "cancel my order", "❌ cancel order", "order cancelled"].includes(cleanLower)) {
      codAction = "cancel"
    } else if (["pay online", "online payment", "prepaid", "₹50 off", "50 off", "convert to online", "pay online (₹50 off)"].some(k => cleanLower.includes(k))) {
      codAction = "prepay"
    }

    if (codAction) {
      const pendingCodOrder = await prisma.order.findFirst({
        where: { organizationId, contactId: contact.id, codStatus: "PENDING" },
        orderBy: { createdAt: "desc" },
      })
      if (pendingCodOrder) {
        codOrderId = pendingCodOrder.id
      }
    }
  }

  // Handle Convert to Online Payment (Get ₹50 Off)
  if (codAction === "prepay" && codOrderId) {
    try {
      const order = await prisma.order.findFirst({ where: { id: codOrderId, organizationId } })
      if (order) {
        const originalTotal = Number(order.total)
        const discountedTotal = Math.max(1, originalTotal - 50)
        const payment = await generateOrderPaymentLink({
          orderId: order.id,
          organizationId,
          customAmount: discountedTotal,
          discountNote: "Flat ₹50 OFF Prepaid Discount",
        })

        const orderNum = order.orderNumber || `WA-${order.id.slice(-6)}`
        const replyText = `🎉 *Special Offer Applied: Flat ₹50 OFF!*\n\nConvert your COD order *#${orderNum}* to Online Payment and get instant *₹50 OFF*!\n\nOriginal Amount: ~₹${originalTotal.toFixed(2)}~\n*Discounted Amount: ₹${discountedTotal.toFixed(2)}*\n\n💳 *Pay instantly via UPI (GPay / PhonePe) / Cards / NetBanking:*\n👉 ${payment.paymentUrl}\n\n⚡ Once paid, your order gets *Same-Day Express Dispatch* & 100% Guaranteed Delivery! 🚀`

        const token = await getMetaAccessToken(organizationId)
        if (token) {
          await sendAndRecord(
            {
              accessToken: token,
              metaPhoneNumberId: phoneNumber.phoneNumberId,
              to: message.from,
              conversationId: conversation.id,
            },
            { type: "text", text: { preview_url: true, body: replyText } },
            `💳 Sent ₹50 OFF Prepaid conversion link for Order #${orderNum}`,
            { source: "COD_PREPAY_CONVERT", orderId: codOrderId, discountedTotal }
          ).catch(err => console.warn("[Webhook] COD prepay WhatsApp reply error:", err))
        }
        return
      }
    } catch (prepayErr) {
      console.error("[Webhook] Failed to process COD prepay offer:", prepayErr)
    }
  }

  if (codAction && codOrderId) {
    try {
      const codResult = await handleCodReply(organizationId, `cod_${codAction}:${codOrderId}`)
      if (codResult === "confirmed" || codResult === "cancelled") {
        const isConfirmed = codResult === "confirmed"
        const replyText = isConfirmed
          ? `🎉 *Cash on Delivery Order Confirmed!*\n\nThank you for verifying your order! Our warehouse team is packing your items and will dispatch them shortly.\n\nWe'll send you tracking details as soon as it ships.`
          : `❌ *Order Cancelled*\n\nYour Cash on Delivery order has been cancelled. If this was a mistake, you can place a new order anytime!`

        const token = await getMetaAccessToken(organizationId)
        if (token) {
          await sendAndRecord(
            {
              accessToken: token,
              metaPhoneNumberId: phoneNumber.phoneNumberId,
              to: message.from,
              conversationId: conversation.id,
            },
            { type: "text", text: { preview_url: false, body: replyText } },
            replyText,
            { source: "COD_AUTO_REPLY", codResult, orderId: codOrderId }
          ).catch(err => console.warn("[Webhook] COD WhatsApp reply error:", err))
        }

        if (isConfirmed) {
          // Meta Conversions API (CAPI) Closed-Loop ROAS Purchase Event
          trackOrderPurchaseCapi(organizationId, codOrderId).catch(capiErr =>
            console.warn("[Webhook] COD CAPI Purchase dispatch error:", capiErr)
          )
        }
        return
      }
    } catch (codErr) {
      console.error("[Webhook] Failed to process COD reply:", codErr)
    }
  }

  // Trigger automation flow engine if applicable
  let flowHandled = false
  if (body || replyId || message.type === "order" || message.referral) {
    try {
      flowHandled = await handleInboundMessage({
        organizationId,
        metaPhoneNumberId: phoneNumber.phoneNumberId,
        conversationId: conversation.id,
        flowState: conversation.flowState,
        contact,
        text: body,
        replyId,
        welcome: isNewConversation,
        referral: message.referral
          ? {
              sourceType: message.referral.source_type || "ad",
              sourceId: message.referral.source_id ? String(message.referral.source_id) : undefined,
            }
          : undefined,
        order: message.type === "order" ? (message as any).order : undefined,
        getAccessToken: async () => {
          const accessToken = await getMetaAccessToken(organizationId)
          if (!accessToken) throw new Error("No connected Meta token is available to send the workflow reply.")
          return accessToken
        },
      })
    } catch (flowErr) {
      console.error("[WEBHOOK_FLOW_TRIGGER_ERROR]", flowErr)
    }
  }

  // If no automation workflow handled this inbound message, evaluate Business Hours & Out-of-Office (OOO) Rules
  if (!flowHandled) {
    try {
      const awaySent = await sendAwayMessageIfClosed({
        organizationId,
        conversationId: conversation.id,
        contactId: contact.id,
        contactName: profileName || contact.name,
        to: message.from,
        metaPhoneNumberId: phoneNumber.phoneNumberId,
        getAccessToken: async () => {
          const accessToken = await getMetaAccessToken(organizationId)
          if (!accessToken) throw new Error("No connected Meta token available.")
          return accessToken
        },
      })

      // If open during business hours (no away message sent), run agent auto-assignment if enabled
      if (!awaySent) {
        await autoAssignConversation(organizationId, conversation.id).catch(() => null)
      }
    } catch (inboxErr) {
      console.warn("[WEBHOOK_INBOX_AUTOMATION_WARN]", inboxErr)
    }
  }
}

// Claim each inbound Meta message in the database before any order, contact,
// opt-out, or inbox side effects. The unique key closes the concurrent-retry race.
async function processMessage(
  organizationId: string,
  phoneNumber: NonNullable<Awaited<ReturnType<typeof prisma.phoneNumber.findUnique>>>,
  message: IncomingMessage,
  profileName?: string
) {
  const externalMessageId = String(message.id || "")
  if (!externalMessageId) return
  const claimStatus = `PROCESSING:${crypto.randomUUID()}`
  let eventId: string | null = null
  try {
    const event = await prisma.inboundMessageReceipt.create({ data: {
      organizationId, externalMessageId, status: claimStatus,
    }, select: { id: true } })
    eventId = event.id
  } catch (error) {
    if ((error as { code?: string }).code !== "P2002") throw error
    const prior = await prisma.inboundMessageReceipt.findUnique({ where: { organizationId_externalMessageId: { organizationId, externalMessageId } } })
    if (!prior || prior.processedAt) return
    if (!isRetryableInboundReceipt(prior.status, prior.processedAt, prior.updatedAt)) return
    const claimed = await prisma.inboundMessageReceipt.updateMany({ where: { id: prior.id, status: prior.status, processedAt: null }, data: { status: claimStatus, error: null } })
    if (!claimed.count) return
    eventId = prior.id
  }

  try {
    await processInboundMessage(organizationId, phoneNumber, message, profileName)
    await prisma.inboundMessageReceipt.update({ where: { id: eventId }, data: { status: "PROCESSED", processedAt: new Date(), error: null } })
  } catch (error) {
    await prisma.inboundMessageReceipt.update({ where: { id: eventId }, data: {
      status: "FAILED", error: (error instanceof Error ? error.message : "Inbound message processing failed.").slice(0, 1000),
    } }).catch(() => null)
    throw error
  }
}

// POST /api/webhooks/whatsapp
// Main event intake for WhatsApp messages, delivery receipts, quality updates, and template status
export async function POST(request: NextRequest) {
  const rawBody = await request.text()
  let payload: WebhookBody
  try {
    payload = JSON.parse(rawBody) as WebhookBody
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 })
  }

  const signatureSecret = payload.object === "instagram"
    ? process.env.INSTAGRAM_APP_SECRET
    : process.env.META_APP_SECRET
  if (!signatureIsValid(rawBody, request.headers.get("x-hub-signature-256"), signatureSecret))
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 })

  if (payload.object === "instagram") {
    try {
      for (const entry of payload.entry || []) await handleInstagramEntry(entry as { id?: string; messaging?: Array<Record<string, any>> })
      return NextResponse.json({ ok: true, received: true })
    } catch (error) {
      console.error("[INSTAGRAM_WEBHOOK_ERROR]", error instanceof Error ? error.message : "Instagram webhook processing failed")
      return NextResponse.json({ error: "Instagram webhook processing failed." }, { status: 500 })
    }
  }
  if (payload.object !== "whatsapp") return NextResponse.json({ ok: true, ignored: true })

  let webhookOrganizationId: string | null = null
  try {
    for (const entry of payload.entry || []) {
      const entryWabaId = entry.id || null

      for (const change of entry.changes || []) {
        const field = change.field || "messages"
        const value = change.value || {}

        // Resolve phone number & organization context
        const phoneId = value.metadata?.phone_number_id || value.phone_number_id
        const phoneNumber = phoneId
          ? await prisma.phoneNumber.findFirst({
              where: { phoneNumberId: phoneId },
              include: { waba: true },
            })
          : null

        const eventWaba = entryWabaId
          ? await prisma.waba.findUnique({ where: { wabaId: entryWabaId }, select: { organizationId: true, wabaId: true } })
          : null
        // A phone number and the enclosing WABA must identify the same Meta asset.
        // Reject mismatched payloads before they can mutate another tenant's records.
        if (phoneNumber && entryWabaId && phoneNumber.waba.wabaId !== entryWabaId) {
          console.warn("[META_WEBHOOK_ASSET_MISMATCH] WhatsApp webhook phone and WABA do not match")
          const mismatchEvent = await claimWebhookEvent({ organizationId: eventWaba?.organizationId || null, wabaId: entryWabaId,
            eventType: "whatsapp.asset_mismatch", externalEventId: phoneId || null, payload: value as Prisma.InputJsonValue })
          if (mismatchEvent) await prisma.webhookEvent.update({ where: { id: mismatchEvent.id }, data: {
            status: "UNMATCHED", error: "Meta phone number does not belong to the WABA in this webhook event.", processedAt: new Date(),
          } })
          continue
        }
        const organizationId = phoneNumber?.waba?.organizationId || eventWaba?.organizationId || null
        if (organizationId) webhookOrganizationId = organizationId
        const wabaId = phoneNumber?.waba?.wabaId || eventWaba?.wabaId || entryWabaId

        if (field === "group_lifecycle_update" && organizationId && value.groups?.length) {
          const key = `whatsapp_groups_${organizationId}`
          const existing = await prisma.platformSetting.findUnique({ where: { key }, select: { value: true } })
          const groups = Array.isArray(existing?.value) ? existing.value as unknown as Array<Record<string, unknown>> : []
          for (const event of value.groups) {
            const index = event.request_id ? groups.findIndex(group => group.requestId === event.request_id) : -1
            const previous = index >= 0 ? groups[index] : {}
            const next = {
              ...previous,
              ...(event.group_id ? { groupId: event.group_id } : {}),
              ...(event.request_id ? { requestId: event.request_id } : {}),
              ...(event.subject ? { subject: event.subject } : {}),
              ...(event.invite_link ? { inviteLink: event.invite_link } : {}),
              phoneNumberId: phoneNumber?.id || previous.phoneNumberId,
              status: event.type?.toLowerCase().includes("failed") ? "FAILED" : "ACTIVE",
              ...(event.errors?.[0]?.message ? { error: event.errors[0].message } : {}),
            }
            if (index >= 0) groups[index] = next
            else groups.unshift(next)
          }
          await prisma.platformSetting.upsert({ where: { key }, create: { key, value: groups as Prisma.InputJsonValue }, update: { value: groups as Prisma.InputJsonValue } })
        }

        // =========================================================================
        // 1. DELIVERY RECEIPTS & STATUS UPDATES (sent, delivered, read, failed)
        // =========================================================================
        if (value.statuses && value.statuses.length > 0) {
          for (const status of value.statuses) {
            if (!organizationId) continue
            const billableMessage = status.pricing?.billable === true
              ? await prisma.message.findFirst({ where: { externalMessageId: status.id, conversation: {
                  organizationId, ...(wabaId ? { phoneNumber: { waba: { wabaId } } } : {}),
                } }, include: { conversation: true } })
              : null
            if (billableMessage && status.pricing?.category) {
              await recordBillableMessageUsage({ organizationId, providerMessageId: status.id, category: status.pricing.category,
                pricingModel: status.pricing.pricing_model || null, occurredAt: parseTimestamp(status.timestamp) })
            }
            const statusEvent = await claimWebhookEvent({ organizationId, wabaId, eventType: `whatsapp.status.${(status.status || "unknown").toLowerCase()}`,
              externalEventId: status.id || null, payload: status as Prisma.InputJsonValue })
            if (!statusEvent) continue
            const message = billableMessage || await prisma.message.findFirst({
              where: { externalMessageId: status.id, conversation: {
                organizationId, ...(wabaId ? { phoneNumber: { waba: { wabaId } } } : {}),
              } }, include: { conversation: true },
            })

            const nextStatus = (status.status || "").toUpperCase()
            const statusTimestamp = parseTimestamp(status.timestamp)

            if (message) {
              const currentMeta = (message.metadata && typeof message.metadata === "object" && !Array.isArray(message.metadata)
                ? (message.metadata as Record<string, unknown>)
                : {})

              const errorItem = status.errors?.[0]
              const hasError = Boolean(errorItem)

              const updatedMetadata: Record<string, unknown> = {
                ...currentMeta,
                lastStatusUpdate: nextStatus,
                statusTimestamp: status.timestamp,
                ...(status.conversation
                  ? {
                      metaConversationId: status.conversation.id,
                      metaConversationCategory: status.conversation.origin?.type,
                      metaExpirationTimestamp: status.conversation.expiration_timestamp,
                    }
                  : {}),
                ...(status.pricing ? { pricing: status.pricing } : {}),
                ...(hasError
                  ? {
                      metaErrorCode: errorItem?.code,
                      metaError: errorItem?.message || errorItem?.title || "Message delivery failed",
                      metaErrorDetails: errorItem?.error_data?.details,
                      isWindowExpired: errorItem?.code === 131047,
                    }
                  : {}),
              }

              await prisma.message.update({
                where: { id: message.id },
                data: {
                  status: nextStatus,
                  metadata: updatedMetadata as Prisma.InputJsonValue,
                  ...(status.status === "sent" && !message.sentAt ? { sentAt: statusTimestamp } : {}),
                  ...(status.status === "delivered" ? { deliveredAt: statusTimestamp } : {}),
                  ...(status.status === "read" ? { readAt: statusTimestamp } : {}),
                },
              })

              if (wabaId && currentMeta.campaignId) {
                await applyRecipientStatus(status, { organizationId, wabaId })
              }

              if (status.status === "failed" && organizationId) {
                const failureText = status.errors?.[0]?.message || status.errors?.[0]?.title || "Message delivery failed"
                void recordPartnerAlert({ organizationId, type: `WHATSAPP_DELIVERY_FAILURE_${status.errors?.[0]?.code || "UNKNOWN"}`, category: "whatsapp_delivery",
                  title: "WhatsApp message delivery failure", message: failureText, metadata: { code: status.errors?.[0]?.code, messageId: message.id } }).catch(() => null)
              }

              // Update campaign metrics if message is part of a broadcast
              const campaignId = currentMeta.campaignId
              if (typeof campaignId === "string" && organizationId) {
                await prisma.campaign.updateMany({
                  where: { id: campaignId, organizationId },
                  data:
                    status.status === "delivered"
                      ? { deliveredCount: { increment: 1 } }
                      : status.status === "read"
                      ? { readCount: { increment: 1 } }
                      : status.status === "failed"
                      ? { failedCount: { increment: 1 } }
                      : {},
                })
              }

              // Emit developer webhook
              if (organizationId) {
                await emitEvent(organizationId, "message.status", {
                  messageId: message.id,
                  externalMessageId: status.id,
                  conversationId: message.conversationId,
                  status: nextStatus,
                  timestamp: status.timestamp,
                  errors: status.errors || null,
                  recipient: status.recipient_id || null,
                })
              }
            }

            // Log status event to WebhookEvent table for audit & heartbeat diagnostics
            await prisma.webhookEvent.update({
              where: { id: statusEvent.id },
              data: { status: message ? "PROCESSED" : "UNMATCHED", processedAt: new Date() },
            })
          }
        }

        // =========================================================================
        // 2. INCOMING MESSAGES (text, media, interactive, button, flows)
        // =========================================================================
        if (value.messages && value.messages.length > 0) {
          for (const message of value.messages) {
            const messageEvent = await claimWebhookEvent({ organizationId, wabaId, eventType: `whatsapp.${message.type}`,
              externalEventId: message.id || null, payload: message as Prisma.InputJsonValue })
            if (!messageEvent) continue
            const profile = value.contacts?.find(contact => contact.wa_id === message.from)?.profile?.name
            if (phoneNumber && organizationId) {
              try {
                await processMessage(organizationId, phoneNumber, message, profile)
              } catch (error) {
                await prisma.webhookEvent.update({ where: { id: messageEvent.id }, data: {
                  status: "FAILED", error: (error instanceof Error ? error.message : "Inbound message processing failed.").slice(0, 1000),
                } }).catch(() => null)
                throw error
              }
            }

            await prisma.webhookEvent.update({
              where: { id: messageEvent.id },
              data: { status: phoneNumber ? "PROCESSED" : "UNMATCHED",
                error: phoneNumber ? null : `No tenant phone number matches Meta phone_number_id ${phoneId || "(missing)"}.`,
                processedAt: new Date() },
            })
          }
        }

        // =========================================================================
        // 3. TEMPLATE STATUS UPDATES (message_template_status_update)
        // =========================================================================
        if (field === "message_template_status_update" || field === "template_category_update") {
          const wabaIdentifier = wabaId || entryWabaId || ""
          const templateEvent = await claimWebhookEvent({ organizationId, wabaId: wabaIdentifier || null,
            eventType: `whatsapp.template.${(value.event || "status").toLowerCase()}`,
            externalEventId: String(value.message_template_id || value.message_template_name || "") || null,
            payload: value as Prisma.InputJsonValue })
          if (!templateEvent) continue
          if (wabaIdentifier) {
            await applyTemplateEvent(wabaIdentifier, field, {
              event: value.event,
              message_template_id: value.message_template_id,
              message_template_name: value.message_template_name,
              message_template_language: value.message_template_language,
              reason: value.reason,
              new_category: value.new_category,
            })
          }

          await prisma.webhookEvent.update({
            where: { id: templateEvent.id }, data: { status: "PROCESSED", processedAt: new Date() },
          })
        }

        // =========================================================================
        // 4. PHONE NUMBER QUALITY & LIMIT UPDATES (phone_number_quality_update)
        // =========================================================================
        if (field === "phone_number_quality_update") {
          const targetPhoneId = value.phone_number_id
          const qualityEvent = await claimWebhookEvent({ organizationId, wabaId,
            eventType: "whatsapp.phone.quality_update", externalEventId: targetPhoneId || null, payload: value as Prisma.InputJsonValue })
          if (!qualityEvent) continue
          const currentLimit = value.current_limit
          const eventType = value.event // FLAGGED, UNFLAGGED, etc.

          if (targetPhoneId) {
            const phone = await prisma.phoneNumber.findFirst({
              where: { phoneNumberId: targetPhoneId },
              include: { waba: true },
            })

            if (phone) {
              const newRating = value.quality_rating || (eventType === "FLAGGED" ? "RED" : eventType === "UNFLAGGED" ? "GREEN" : undefined)
              const newStatus = eventType === "FLAGGED" ? "RESTRICTED" : eventType === "UNFLAGGED" ? "CONNECTED" : undefined

              await prisma.phoneNumber.update({
                where: { id: phone.id },
                data: {
                  ...(currentLimit ? { messagingLimit: currentLimit } : {}),
                  ...(newRating ? { qualityRating: newRating } : {}),
                  ...(newStatus ? { status: newStatus as any } : {}),
                },
              })

              // Notify workspace admins
              if (phone.waba?.organizationId) {
                await prisma.notification.create({
                  data: {
                    organizationId: phone.waba.organizationId,
                    type: "WHATSAPP_QUALITY_UPDATE",
                    title: `WhatsApp Quality Update: ${phone.phoneNumber}`,
                    message: `Number status updated to ${eventType || "REVIEW"} (Quality: ${newRating || "Active"}, Limit: ${currentLimit || "Tier Standard"}).`,
                    metadata: {
                      phoneId: phone.id,
                      phoneNumberId: targetPhoneId,
                      event: eventType,
                      limit: currentLimit,
                    },
                  },
                }).catch(() => null)
                void emailAgencyAlert({ organizationId: phone.waba.organizationId, category: "whatsapp_phone_quality", title: `WhatsApp Quality Update: ${phone.phoneNumber}`,
                  message: `Number status updated to ${eventType || "REVIEW"} (Quality: ${newRating || "Active"}, Limit: ${currentLimit || "Tier Standard"}).` })
              }
            }
          }

          await prisma.webhookEvent.update({
            where: { id: qualityEvent.id }, data: { status: "PROCESSED", processedAt: new Date() },
          })
        }

        // =========================================================================
        // 5. PHONE NUMBER NAME UPDATES (phone_number_name_update)
        // =========================================================================
        if (field === "phone_number_name_update") {
          const targetPhoneId = value.phone_number_id
          const nameEvent = await claimWebhookEvent({ organizationId, wabaId,
            eventType: "whatsapp.phone.name_update", externalEventId: targetPhoneId || null, payload: value as Prisma.InputJsonValue })
          if (!nameEvent) continue
          const decision = (value.decision || "").toUpperCase()
          const verifiedName = value.requested_verified_name

          if (targetPhoneId) {
            const phone = await prisma.phoneNumber.findFirst({
              where: { phoneNumberId: targetPhoneId },
              include: { waba: true },
            })

            if (phone) {
              await prisma.phoneNumber.update({
                where: { id: phone.id },
                data: {
                  ...(decision === "APPROVED" && verifiedName ? { displayName: verifiedName } : {}),
                  verificationStatus: decision === "APPROVED" ? "VERIFIED" : decision === "REJECTED" ? "REJECTED" : undefined,
                },
              })

              if (phone.waba?.organizationId) {
                await prisma.notification.create({
                  data: {
                    organizationId: phone.waba.organizationId,
                    type: "WHATSAPP_NAME_UPDATE",
                    title: decision === "APPROVED" ? "Display Name Approved" : "Display Name Rejected",
                    message: `Verified display name '${verifiedName || phone.phoneNumber}' was ${decision.toLowerCase()} by Meta.`,
                    metadata: { decision, verifiedName, reason: value.rejection_reason },
                  },
                }).catch(() => null)
                void emailAgencyAlert({ organizationId: phone.waba.organizationId, category: "whatsapp_phone_quality",
                  title: decision === "APPROVED" ? "WhatsApp display name approved" : "WhatsApp display name rejected",
                  message: `Verified display name '${verifiedName || phone.phoneNumber}' was ${decision.toLowerCase()} by Meta.` })
              }
            }
          }

          await prisma.webhookEvent.update({
            where: { id: nameEvent.id }, data: { status: "PROCESSED", processedAt: new Date() },
          })
        }

        // =========================================================================
        // 6. ACCOUNT / WABA STATUS UPDATES (account_update, account_review_update)
        // =========================================================================
        if (field === "account_update" || field === "account_review_update") {
          const accountEvent = await claimWebhookEvent({ organizationId, wabaId, eventType: `whatsapp.account.${field}`,
            externalEventId: entry.id || null, payload: value as Prisma.InputJsonValue })
          if (!accountEvent) continue
          await prisma.webhookEvent.update({
            where: { id: accountEvent.id }, data: { status: "PROCESSED", processedAt: new Date() },
          })
        }
      }
    }

    return NextResponse.json({ ok: true, received: true, processedAt: new Date().toISOString() })
  } catch (error) {
    console.error("[META_WEBHOOK_PROCESSING_ERROR]", error)
    if (webhookOrganizationId) void recordPartnerAlert({ organizationId: webhookOrganizationId, type: "WHATSAPP_WEBHOOK_PROCESSING_ERROR", category: "whatsapp_webhook",
      title: "WhatsApp API webhook processing error", message: error instanceof Error ? error.message : "A WhatsApp API webhook could not be processed." }).catch(() => null)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook processing encountered an error." },
      { status: 500 }
    )
  }
}
