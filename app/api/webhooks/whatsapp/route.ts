import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { handleInboundMessage } from "@/lib/flows/engine"
import { applyTemplateEvent } from "@/lib/whatsapp/template-events"
import { emitEvent } from "@/lib/developer/webhooks"
import { recordWhatsAppOrder } from "@/lib/commerce/orders"

export const runtime = "nodejs"

type IncomingMessage = {
  id: string
  from: string
  type: string
  timestamp?: string
  text?: { body?: string }
  interactive?: { button_reply?: { id?: string; title?: string }; list_reply?: { id?: string; title?: string } }
  button?: { text?: string; payload?: string }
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
      version: "v4.0.6",
      heartbeatAt: new Date().toISOString(),
    })
  }

  return NextResponse.json({ error: "Webhook verification failed." }, { status: 403 })
}

function signatureIsValid(rawBody: string, signature: string | null): boolean {
  const secret = process.env.META_APP_SECRET
  if (!secret || !signature?.startsWith("sha256=")) return false
  try {
    const expected = Buffer.from(`sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`)
    const received = Buffer.from(signature)
    return expected.length === received.length && crypto.timingSafeEqual(expected, received)
  } catch {
    return false
  }
}

function parseTimestamp(value?: string | number): Date {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? new Date(parsed * 1000) : new Date()
}

// Process Inbound Customer Message
async function processMessage(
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

  let body =
    message.text?.body ||
    message.interactive?.button_reply?.title ||
    message.interactive?.list_reply?.title ||
    message.button?.text ||
    ""
  const replyId =
    message.interactive?.button_reply?.id ||
    message.interactive?.list_reply?.id ||
    message.button?.payload

  const contact = await prisma.contact.upsert({
    where: { organizationId_phone: { organizationId, phone: message.from } },
    create: {
      organizationId,
      phone: message.from,
      name: profileName || null,
      source: "WHATSAPP_INBOUND",
      optedIn: true,
    },
    update: profileName ? { name: profileName } : {},
  })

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

  // Trigger automation flow engine if applicable
  if (body || replyId || message.type === "order") {
    try {
      await handleInboundMessage({
        organizationId,
        metaPhoneNumberId: phoneNumber.phoneNumberId,
        conversationId: conversation.id,
        flowState: conversation.flowState,
        contact,
        text: body,
        replyId,
        welcome: isNewConversation,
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
}

// POST /api/webhooks/whatsapp
// Main event intake for WhatsApp messages, delivery receipts, quality updates, and template status
export async function POST(request: NextRequest) {
  const rawBody = await request.text()
  if (!signatureIsValid(rawBody, request.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 })
  }

  let payload: WebhookBody
  try {
    payload = JSON.parse(rawBody) as WebhookBody
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 })
  }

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
              where: { OR: [{ phoneNumberId: phoneId }, { id: phoneId }] },
              include: { waba: true },
            })
          : null

        const organizationId = phoneNumber?.waba?.organizationId || null
        const wabaId = phoneNumber?.waba?.wabaId || entryWabaId

        // =========================================================================
        // 1. DELIVERY RECEIPTS & STATUS UPDATES (sent, delivered, read, failed)
        // =========================================================================
        if (value.statuses && value.statuses.length > 0) {
          for (const status of value.statuses) {
            const message = await prisma.message.findFirst({
              where: { externalMessageId: status.id },
              include: { conversation: true },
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
            await prisma.webhookEvent.create({
              data: {
                organizationId,
                wabaId,
                eventType: `whatsapp.status.${status.status.toLowerCase()}`,
                externalEventId: status.id,
                payload: status as Prisma.InputJsonValue,
                status: message ? "PROCESSED" : "UNMATCHED",
                processedAt: new Date(),
              },
            })
          }
        }

        // =========================================================================
        // 2. INCOMING MESSAGES (text, media, interactive, button, flows)
        // =========================================================================
        if (value.messages && value.messages.length > 0) {
          for (const message of value.messages) {
            const profile = value.contacts?.find(contact => contact.wa_id === message.from)?.profile?.name
            if (phoneNumber && organizationId) {
              await processMessage(organizationId, phoneNumber, message, profile)
            }

            const existing = await prisma.webhookEvent.findFirst({ where: { externalEventId: message.id } })
            if (existing) {
              await prisma.webhookEvent.update({
                where: { id: existing.id },
                data: {
                  status: phoneNumber ? "PROCESSED" : "UNMATCHED",
                  error: null,
                  processedAt: new Date(),
                },
              })
            } else {
              await prisma.webhookEvent.create({
                data: {
                  organizationId,
                  wabaId,
                  eventType: `whatsapp.${message.type}`,
                  externalEventId: message.id,
                  payload: message as Prisma.InputJsonValue,
                  status: phoneNumber ? "PROCESSED" : "UNMATCHED",
                  processedAt: new Date(),
                },
              })
            }
          }
        }

        // =========================================================================
        // 3. TEMPLATE STATUS UPDATES (message_template_status_update)
        // =========================================================================
        if (field === "message_template_status_update" || field === "template_category_update") {
          const wabaIdentifier = wabaId || entryWabaId || ""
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

          await prisma.webhookEvent.create({
            data: {
              organizationId,
              wabaId: wabaIdentifier || null,
              eventType: `whatsapp.template.${(value.event || "status").toLowerCase()}`,
              externalEventId: String(value.message_template_id || value.message_template_name || Date.now()),
              payload: value as Prisma.InputJsonValue,
              status: "PROCESSED",
              processedAt: new Date(),
            },
          })
        }

        // =========================================================================
        // 4. PHONE NUMBER QUALITY & LIMIT UPDATES (phone_number_quality_update)
        // =========================================================================
        if (field === "phone_number_quality_update") {
          const targetPhoneId = value.phone_number_id
          const currentLimit = value.current_limit
          const eventType = value.event // FLAGGED, UNFLAGGED, etc.

          if (targetPhoneId) {
            const phone = await prisma.phoneNumber.findFirst({
              where: { OR: [{ phoneNumberId: targetPhoneId }, { id: targetPhoneId }] },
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
              }
            }
          }

          await prisma.webhookEvent.create({
            data: {
              organizationId,
              wabaId,
              eventType: "whatsapp.phone.quality_update",
              externalEventId: String(targetPhoneId || Date.now()),
              payload: value as Prisma.InputJsonValue,
              status: "PROCESSED",
              processedAt: new Date(),
            },
          })
        }

        // =========================================================================
        // 5. PHONE NUMBER NAME UPDATES (phone_number_name_update)
        // =========================================================================
        if (field === "phone_number_name_update") {
          const targetPhoneId = value.phone_number_id
          const decision = (value.decision || "").toUpperCase()
          const verifiedName = value.requested_verified_name

          if (targetPhoneId) {
            const phone = await prisma.phoneNumber.findFirst({
              where: { OR: [{ phoneNumberId: targetPhoneId }, { id: targetPhoneId }] },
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
              }
            }
          }

          await prisma.webhookEvent.create({
            data: {
              organizationId,
              wabaId,
              eventType: "whatsapp.phone.name_update",
              externalEventId: String(targetPhoneId || Date.now()),
              payload: value as Prisma.InputJsonValue,
              status: "PROCESSED",
              processedAt: new Date(),
            },
          })
        }

        // =========================================================================
        // 6. ACCOUNT / WABA STATUS UPDATES (account_update, account_review_update)
        // =========================================================================
        if (field === "account_update" || field === "account_review_update") {
          await prisma.webhookEvent.create({
            data: {
              organizationId,
              wabaId,
              eventType: `whatsapp.account.${field}`,
              externalEventId: String(entry.id || Date.now()),
              payload: value as Prisma.InputJsonValue,
              status: "PROCESSED",
              processedAt: new Date(),
            },
          })
        }
      }
    }

    return NextResponse.json({ ok: true, received: true, processedAt: new Date().toISOString() })
  } catch (error) {
    console.error("[META_WEBHOOK_PROCESSING_ERROR]", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook processing encountered an error." },
      { status: 500 }
    )
  }
}
