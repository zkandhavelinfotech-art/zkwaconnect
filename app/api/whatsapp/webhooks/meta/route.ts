import { NextResponse } from "next/server"
import crypto from "crypto"
import { prisma } from "@/lib/db/prisma"
import { recordLifecycleLog } from "@/lib/whatsapp/lifecycle"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { downloadWhatsAppMedia, storeMedia } from "@/lib/whatsapp/media"
import { sendAwayMessageIfClosed, autoAssignConversation } from "@/lib/inbox/automation"
import { handleCodReply } from "@/lib/integrations/store"
import { trackOrderPurchaseCapi } from "@/lib/meta/capi"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { generateOrderPaymentLink } from "@/lib/commerce/payment-links"

export const runtime = "nodejs"

// GET /api/whatsapp/webhooks/meta
// Handles Meta's webhook verification challenge when subscribing webhook events in App Dashboard.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const mode = searchParams.get("hub.mode")
  const token = searchParams.get("hub.verify_token")
  const challenge = searchParams.get("hub.challenge")

  const expectedToken = process.env.META_VERIFY_TOKEN || "zkwaconnect_webhook_verify_token"

  if (mode === "subscribe" && token === expectedToken) {
    return new Response(challenge || "", { status: 200 })
  }

  return NextResponse.json({ error: "Forbidden verification token" }, { status: 403 })
}

// Validates X-Hub-Signature-256 header using SHA-256 HMAC
function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.META_APP_SECRET
  if (!appSecret || !signatureHeader) return true // skip if not configured in dev
  try {
    const [algorithm, signature] = signatureHeader.split("=")
    if (algorithm !== "sha256" || !signature) return false
    const hmac = crypto.createHmac("sha256", appSecret)
    const digest = hmac.update(rawBody).digest("hex")
    return crypto.timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(digest, "hex"))
  } catch {
    return false
  }
}

// POST /api/whatsapp/webhooks/meta
// Ingests real-time events: incoming customer messages, delivery receipts, quality rating changes, and template status updates.
export async function POST(request: Request) {
  try {
    const rawBody = await request.text()
    const signature = request.headers.get("x-hub-signature-256")

    if (!verifyMetaSignature(rawBody, signature)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }

    const body = JSON.parse(rawBody)
    if (!body || body.object !== "whatsapp_business_account") {
      return NextResponse.json({ received: false }, { status: 404 })
    }

    const entries = body.entry || []
    for (const entry of entries) {
      const wabaId = entry.id
      const changes = entry.changes || []

      for (const change of changes) {
        const field = change.field
        const value = change.value || {}

        // 1. MESSAGES & DELIVERY STATUS RECEIPTS
        if (field === "messages") {
          const statuses = value.statuses || []
          const messages = value.messages || []
          const phoneNumberId = value.metadata?.phone_number_id

          // Process delivery receipts (sent, delivered, read, failed)
          for (const status of statuses) {
            const messageId = status.id
            const statusStr = status.status?.toUpperCase()
            const error = status.errors?.[0]

            if (messageId && statusStr) {
              await prisma.message.updateMany({
                where: { externalMessageId: messageId },
                data: {
                  status: statusStr === "READ" ? "READ" : statusStr === "DELIVERED" ? "DELIVERED" : statusStr === "FAILED" ? "FAILED" : "SENT",
                  ...(statusStr === "DELIVERED" ? { deliveredAt: new Date() } : {}),
                  ...(statusStr === "READ" ? { readAt: new Date() } : {}),
                  ...(error ? { metadata: { metaError: `Meta Error ${error.code}: ${error.title || error.message}` } } : {}),
                },
              })
            }
          }

          // Ingest incoming customer messages
          for (const msg of messages) {
            const senderPhone = msg.from
            const rawMsgType = (msg.type || "text").toLowerCase()
            const isMedia = ["image", "video", "audio", "document", "sticker"].includes(rawMsgType)
            const mediaPart = isMedia ? msg[rawMsgType] : null
            const textBody = msg.text?.body || msg.interactive?.button_reply?.title || mediaPart?.caption || mediaPart?.filename || ""

            // Find matching phone number and workspace
            if (phoneNumberId) {
              const phone = await prisma.phoneNumber.findUnique({
                where: { phoneNumberId },
                include: { waba: true },
              })

              if (phone) {
                // STOP / UNSUBSCRIBE Opt-Out Compliance (Meta & Telecom Policy)
                const normalizedText = textBody.trim().toUpperCase()
                let optedInChange: boolean | undefined = undefined
                if (["STOP", "UNSUBSCRIBE", "CANCEL", "QUIT", "OPTOUT"].includes(normalizedText)) {
                  optedInChange = false
                } else if (["START", "UNSTOP"].includes(normalizedText)) {
                  optedInChange = true
                }

                // Upsert Contact
                const contact = await prisma.contact.upsert({
                  where: {
                    organizationId_phone: {
                      organizationId: phone.waba.organizationId,
                      phone: senderPhone,
                    },
                  },
                  create: {
                    organizationId: phone.waba.organizationId,
                    phone: senderPhone,
                    name: value.contacts?.[0]?.profile?.name || senderPhone,
                    ...(optedInChange !== undefined ? { optedIn: optedInChange } : {}),
                  },
                  update: {
                    name: value.contacts?.[0]?.profile?.name || undefined,
                    ...(optedInChange !== undefined ? { optedIn: optedInChange } : {}),
                  },
                })

                // Find or create active conversation
                let conversation = await prisma.conversation.findFirst({
                  where: {
                    organizationId: phone.waba.organizationId,
                    contactId: contact.id,
                    phoneNumberId: phone.id,
                  },
                })

                if (!conversation) {
                  conversation = await prisma.conversation.create({
                    data: {
                      organizationId: phone.waba.organizationId,
                      contactId: contact.id,
                      phoneNumberId: phone.id,
                      lastMessageAt: new Date(),
                    },
                  })
                } else {
                  await prisma.conversation.update({
                    where: { id: conversation.id },
                    data: { lastMessageAt: new Date() },
                  })
                }

                // Download and persist incoming media if present
                let storedMediaKey: string | null = null
                if (isMedia && mediaPart?.id) {
                  try {
                    const accessToken = await getMetaAccessToken(phone.waba.organizationId)
                    if (accessToken) {
                      const downloaded = await downloadWhatsAppMedia(mediaPart.id, accessToken)
                      storedMediaKey = await storeMedia(downloaded.bytes, downloaded.mime)
                    }
                  } catch (mediaErr) {
                    console.warn(`[WEBHOOK_MEDIA_DOWNLOAD_WARN] Failed to download media ${mediaPart?.id}:`, mediaErr)
                  }
                }

                // Record inbound message
                await prisma.message.create({
                  data: {
                    conversationId: conversation.id,
                    externalMessageId: msg.id,
                    direction: "INBOUND",
                    type: rawMsgType.toUpperCase(),
                    content: textBody || (isMedia ? `[${rawMsgType.toUpperCase()}]` : ""),
                    mediaUrl: storedMediaKey,
                    status: "DELIVERED",
                    createdAt: new Date(Number(msg.timestamp) * 1000 || Date.now()),
                  },
                })

                // Automated Anti-RTO: 1-Click WhatsApp Cash on Delivery (COD) Confirmation / Cancellation / Prepay Conversion
                const replyPayload = msg.interactive?.button_reply?.id || msg.button?.payload || ""
                let codAction: string | null = null
                let codOrderId: string | null = null

                if (replyPayload && /^cod_(confirm|cancel|prepay):(.+)$/.test(replyPayload)) {
                  const match = /^cod_(confirm|cancel|prepay):(.+)$/.exec(replyPayload)
                  if (match) {
                    codAction = match[1]
                    codOrderId = match[2]
                  }
                } else if (textBody) {
                  const cleanLower = textBody.trim().toLowerCase()
                  if (["confirm order", "confirm", "yes, confirm order", "confirm my order", "✅ confirm order", "order confirmed"].includes(cleanLower)) {
                    codAction = "confirm"
                  } else if (["cancel order", "cancel", "no, cancel order", "cancel my order", "❌ cancel order", "order cancelled"].includes(cleanLower)) {
                    codAction = "cancel"
                  } else if (["pay online", "online payment", "prepaid", "₹50 off", "50 off", "convert to online", "pay online (₹50 off)"].some(k => cleanLower.includes(k))) {
                    codAction = "prepay"
                  }

                  if (codAction) {
                    const pendingCodOrder = await prisma.order.findFirst({
                      where: { organizationId: phone.waba.organizationId, contactId: contact.id, codStatus: "PENDING" },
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
                    const order = await prisma.order.findUnique({ where: { id: codOrderId } })
                    if (order) {
                      const originalTotal = Number(order.total)
                      const discountedTotal = Math.max(1, originalTotal - 50)
                      const payment = await generateOrderPaymentLink({
                        orderId: order.id,
                        organizationId: phone.waba.organizationId,
                        customAmount: discountedTotal,
                        discountNote: "Flat ₹50 OFF Prepaid Discount",
                      })

                      const orderNum = order.orderNumber || `WA-${order.id.slice(-6)}`
                      const replyText = `🎉 *Special Offer Applied: Flat ₹50 OFF!*\n\nConvert your COD order *#${orderNum}* to Online Payment and get instant *₹50 OFF*!\n\nOriginal Amount: ~₹${originalTotal.toFixed(2)}~\n*Discounted Amount: ₹${discountedTotal.toFixed(2)}*\n\n💳 *Pay instantly via UPI (GPay / PhonePe) / Cards / NetBanking:*\n👉 ${payment.paymentUrl}\n\n⚡ Once paid, your order gets *Same-Day Express Dispatch* & 100% Guaranteed Delivery! 🚀`

                      const token = await getMetaAccessToken(phone.waba.organizationId)
                      if (token) {
                        await sendAndRecord(
                          {
                            accessToken: token,
                            metaPhoneNumberId: phoneNumberId,
                            to: senderPhone,
                            conversationId: conversation.id,
                          },
                          { type: "text", text: { preview_url: true, body: replyText } },
                          replyText,
                          { source: "COD_PREPAY_CONVERT", orderId: codOrderId, discountedTotal }
                        ).catch(err => console.warn("[Meta Webhook] COD prepay WhatsApp reply error:", err))
                      }
                      continue
                    }
                  } catch (prepayErr) {
                    console.error("[Meta Webhook] Failed to process COD prepay offer:", prepayErr)
                  }
                }

                if (codAction && codOrderId) {
                  try {
                    const codResult = await handleCodReply(phone.waba.organizationId, `cod_${codAction}:${codOrderId}`)
                    if (codResult === "confirmed" || codResult === "cancelled") {
                      const isConfirmed = codResult === "confirmed"
                      const replyText = isConfirmed
                        ? `🎉 *Cash on Delivery Order Confirmed!*\n\nThank you for verifying your order! Our warehouse team is packing your items and will dispatch them shortly.\n\nWe'll send you tracking details as soon as it ships.`
                        : `❌ *Order Cancelled*\n\nYour Cash on Delivery order has been cancelled. If this was a mistake, you can place a new order anytime!`

                      const token = await getMetaAccessToken(phone.waba.organizationId)
                      if (token) {
                        await sendAndRecord(
                          {
                            accessToken: token,
                            metaPhoneNumberId: phoneNumberId,
                            to: senderPhone,
                            conversationId: conversation.id,
                          },
                          { type: "text", text: { preview_url: false, body: replyText } },
                          replyText,
                          { source: "COD_AUTO_REPLY", codResult, orderId: codOrderId }
                        ).catch(err => console.warn("[Meta Webhook] COD WhatsApp reply error:", err))
                      }

                      if (isConfirmed) {
                        trackOrderPurchaseCapi(phone.waba.organizationId, codOrderId).catch(capiErr =>
                          console.warn("[Meta Webhook] COD CAPI Purchase dispatch error:", capiErr)
                        )
                      }
                      continue
                    }
                  } catch (codErr) {
                    console.error("[Meta Webhook] Failed to process COD reply:", codErr)
                  }
                }

                // Evaluate Business Hours / Out-of-Office (OOO) Rules & Auto-Assignment
                try {
                  const awaySent = await sendAwayMessageIfClosed({
                    organizationId: phone.waba.organizationId,
                    conversationId: conversation.id,
                    contactId: contact.id,
                    contactName: contact.name,
                    to: senderPhone,
                    metaPhoneNumberId: phoneNumberId,
                    getAccessToken: async () => {
                      const accessToken = await getMetaAccessToken(phone.waba.organizationId)
                      if (!accessToken) throw new Error("No connected Meta token available.")
                      return accessToken
                    },
                  })
                  if (!awaySent) {
                    await autoAssignConversation(phone.waba.organizationId, conversation.id).catch(() => null)
                  }
                } catch (inboxErr) {
                  console.warn("[META_WEBHOOK_INBOX_WARN]", inboxErr)
                }
              }
            }
          }

          // Quality rating update
          if (phoneNumberId && value.quality_rating) {
            await prisma.phoneNumber.updateMany({
              where: { phoneNumberId },
              data: { qualityRating: value.quality_rating },
            })
          }
        }

        // 2. TEMPLATE STATUS UPDATES (APPROVED, REJECTED, PAUSED)
        if (field === "message_template_status_update") {
          const templateName = value.message_template_name
          const event = value.event?.toUpperCase()

          if (templateName && event) {
            await prisma.template.updateMany({
              where: { name: templateName },
              data: {
                status: event === "APPROVED" ? "APPROVED" : event === "REJECTED" ? "REJECTED" : "PAUSED",
              },
            })
          }
        }

        // 3. ACCOUNT REVIEW & STATUS UPDATES
        if (field === "account_update") {
          const phoneId = value.phone_number_id
          const newQuality = value.quality_rating

          if (phoneId && newQuality) {
            await prisma.phoneNumber.updateMany({
              where: { phoneNumberId: phoneId },
              data: { qualityRating: newQuality },
            })
          }
        }

        // 4. PHONE NUMBER DISPLAY NAME STATUS UPDATE
        if (field === "phone_number_name_update") {
          const phoneId = value.phone_number_id
          const decision = value.decision?.toUpperCase() // "APPROVED" or "DECLINED"
          const requestedName = value.requested_verified_name
          const rejectionReason = value.rejection_reason

          if (phoneId) {
            const phone = await prisma.phoneNumber.findUnique({
              where: { phoneNumberId: phoneId },
              include: { waba: true },
            })

            if (phone) {
              if (decision === "APPROVED" && requestedName) {
                await prisma.phoneNumber.update({
                  where: { phoneNumberId: phoneId },
                  data: {
                    displayName: requestedName,
                    verificationStatus: "VERIFIED",
                  },
                })
                await recordLifecycleLog({
                  organizationId: phone.waba.organizationId,
                  eventType: "DISPLAY_NAME_APPROVED",
                  statusTo: "CONNECTED",
                  sanitizedMessage: `Display name '${requestedName}' was officially approved by Meta.`,
                })
              } else if (decision === "DECLINED") {
                await recordLifecycleLog({
                  organizationId: phone.waba.organizationId,
                  eventType: "DISPLAY_NAME_DECLINED",
                  statusTo: "ACTION_REQUIRED",
                  rawError: { code: "DISPLAY_NAME_REJECTED", reason: rejectionReason },
                  sanitizedMessage: `Meta rejected display name '${requestedName || phone.displayName}'. Reason: ${rejectionReason || "Guidelines violation"}.`,
                })
              }
            }
          }
        }

        // 5. PHONE NUMBER QUALITY RATING & TIER CHANGE
        if (field === "phone_number_quality_update") {
          const phoneId = value.phone_number_id
          const currentLimit = value.current_limit
          const event = value.event // "FLAGGED", "RESTRICTED", etc.

          if (phoneId) {
            const phone = await prisma.phoneNumber.findUnique({
              where: { phoneNumberId: phoneId },
              include: { waba: true },
            })

            if (phone) {
              await prisma.phoneNumber.update({
                where: { phoneNumberId: phoneId },
                data: {
                  ...(currentLimit ? { messagingLimit: currentLimit } : {}),
                },
              })

              if (event) {
                await recordLifecycleLog({
                  organizationId: phone.waba.organizationId,
                  eventType: `QUALITY_${event.toUpperCase()}`,
                  statusTo: event === "RESTRICTED" ? "SUSPENDED" : "CONNECTED",
                  sanitizedMessage: `WhatsApp number quality status changed to ${event}. Daily limit: ${currentLimit || "Standard"}.`,
                })
              }
            }
          }
        }
      }
    }

    return NextResponse.json({ ok: true, received: true }, { status: 200 })
  } catch (error: any) {
    console.error("[WHATSAPP_WEBHOOK_META_ERROR]", error)
    return NextResponse.json({ error: error?.message || "Webhook processing error" }, { status: 500 })
  }
}
