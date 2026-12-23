import { prisma } from "@/lib/db/prisma"
import { getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { findOrCreateConversation } from "@/lib/whatsapp/conversation"
import { buildTemplateMessage } from "@/lib/whatsapp/template-media"
import { sendAndRecord } from "@/lib/whatsapp/send"

export type WhatsAppModuleEvent = "ORDER_CONFIRMATION" | "COD_CONFIRMATION" | "SHIPPING_UPDATE" | "ORDER_CANCELLED" | "PAYMENT_UPDATE" | "REMINDER" | "OTP"

/** Send a tenant-owned, approved WhatsApp template from a commerce/payment/reminder module. */
export async function sendWhatsAppModuleTemplateEvent(input: {
  organizationId: string
  phoneNumberId: string
  contactId: string
  templateId: string
  parameters: string[]
  summary: string
  event: WhatsAppModuleEvent
  eventId: string
  extraComponents?: Record<string, unknown>[]
  metadata?: Record<string, string | number | boolean | null>
}) {
  if (!input.eventId || input.eventId.length > 120) throw new Error("A stable event ID of at most 120 characters is required for idempotent module sends.")
  const [phone, contact] = await Promise.all([
    prisma.phoneNumber.findFirst({ where: { id: input.phoneNumberId, status: "CONNECTED", waba: { organizationId: input.organizationId, status: "CONNECTED" } },
      include: { waba: { select: { id: true, wabaId: true } } } }),
    prisma.contact.findFirst({ where: { id: input.contactId, organizationId: input.organizationId }, select: { id: true, phone: true, optedIn: true } }),
  ])
  if (!phone) throw new Error("The WhatsApp sending number is not connected to this workspace.")
  if (!contact) throw new Error("The event recipient is not a contact in this workspace.")
  const template = await prisma.template.findFirst({ where: { id: input.templateId, organizationId: input.organizationId, wabaId: phone.waba.id },
    select: { id: true, name: true, language: true, category: true, status: true, content: true, components: true, mediaAssets: true } })
  if (!template || !["APPROVED", "approved"].includes(template.status)) throw new Error("Choose an approved template belonging to the sending WhatsApp account.")
  if (template.category.toUpperCase() === "MARKETING" && !contact.optedIn)
    throw new Error("This contact has no recorded marketing opt-in, so this marketing event was not sent.")
  const variables = [...new Set([...(template.content || "").matchAll(/\{\{(\d+)\}\}/g)].map(match => Number(match[1])))].sort((a, b) => a - b)
  if (input.parameters.length < variables.length) throw new Error(`This template needs ${variables.length} parameter value(s).`)
  const accessToken = await getMetaAccessTokenForWaba(input.organizationId, phone.waba.wabaId)
  if (!accessToken) throw new Error("Reconnect the Meta Business Portfolio that owns this WhatsApp account.")
  const conversation = await findOrCreateConversation({ organizationId: input.organizationId, phoneNumberId: phone.id, contactId: contact.id, reopen: false })
  const target = { accessToken, metaPhoneNumberId: phone.phoneNumberId, to: contact.phone, conversationId: conversation.id }
  const payload = await buildTemplateMessage(template, input.parameters.slice(0, variables.length), target)
  if (input.extraComponents?.length) payload.components = [...(payload.components || []), ...input.extraComponents]
  const idempotencyKey = `module:${input.event}:${input.eventId}`
  if (idempotencyKey.length > 191) throw new Error("The module event ID is too long for the idempotency key.")
  const messageId = await sendAndRecord(target, { type: "template", template: payload }, input.summary, {
    source: "MODULE_EVENT", event: input.event, eventId: input.eventId, templateId: template.id, templateName: template.name,
    ...(input.metadata || {}),
  }, { idempotencyKey })
  return { status: messageId ? "sent" as const : "queued" as const, messageId, conversationId: conversation.id }
}
