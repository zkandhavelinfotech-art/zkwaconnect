import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { resolveMetaError } from "@/lib/meta/access"

export const runtime = "nodejs"

const schema = z.object({
  recipientPhone: z.string().min(10).max(20),
  mode: z.enum(["text", "template"]).default("text"),
  messageText: z.string().max(1000).optional().default("Hello from ZKWAConnect! Your WhatsApp Business API connection is verified and active. 🚀"),
  templateName: z.string().optional(),
  templateLanguage: z.string().optional().default("en_US"),
  templateParams: z.array(z.string()).optional(),
  headerMediaUrl: z.string().optional(),
  headerTextParam: z.string().optional(),
  buttonParams: z.array(z.object({
    index: z.union([z.number(), z.string()]),
    type: z.enum(["url", "quick_reply", "payload"]).default("url"),
    value: z.string(),
  })).optional(),
})

// POST /api/whatsapp/accounts/[id]/test-message
// Sends a live test outbound message via Meta Cloud API with 24-Hour Rule Guard support.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized. Please sign in." }, { status: 401 })
    }

    const { id } = await params
    const body = await request.json()
    const input = schema.parse(body)

    // Locate phone number
    const phone = await prisma.phoneNumber.findFirst({
      where: {
        OR: [{ id }, { phoneNumberId: id }],
        waba: { organizationId },
      },
      include: { waba: true },
    })

    if (!phone) {
      return NextResponse.json({ error: "Connected WhatsApp number not found." }, { status: 404 })
    }

    const accessToken = await getMetaAccessToken(organizationId)
    if (!accessToken) {
      return NextResponse.json({ error: "No active Meta authorization token found." }, { status: 400 })
    }

    let dbTpl: Awaited<ReturnType<typeof prisma.template.findFirst>> = null
    if (input.mode === "template") {
      if (!input.templateName?.trim()) {
        return NextResponse.json({ error: "Enter an approved template name before sending." }, { status: 400 })
      }
      dbTpl = await prisma.template.findFirst({
        where: {
          organizationId,
          wabaId: phone.wabaId,
          name: input.templateName.trim(),
          status: { in: ["APPROVED", "approved"] },
        },
      })
      if (!dbTpl) {
        return NextResponse.json({
          error: "This template is not synced as approved for the selected WhatsApp Business Account. Sync templates or verify the exact approved template name and language in Meta WhatsApp Manager.",
        }, { status: 400 })
      }
    }

    // Clean recipient phone number (remove spaces, dashes, leading plus)
    const cleanedRecipient = input.recipientPhone.replace(/[\s\-\(\)\+]/g, "")
    if (!/^[1-9]\d{7,14}$/.test(cleanedRecipient)) {
      return NextResponse.json({ error: "Enter a valid WhatsApp number with country code, such as +919876543210." }, { status: 400 })
    }
    const displayRecipient = `+${cleanedRecipient}`
    const contact = await prisma.contact.upsert({
      where: { organizationId_phone: { organizationId, phone: cleanedRecipient } },
      create: { organizationId, phone: cleanedRecipient, name: "WhatsApp setup test", source: "SETUP_TEST", optedIn: false,
        metadata: { setupTestOnly: true } },
      update: {},
    })
    const conversation = await prisma.conversation.create({
      data: { organizationId, channel: "WHATSAPP", phoneNumberId: phone.id, contactId: contact.id, status: "OPEN" },
    })
    const testMessage = await prisma.message.create({ data: {
      conversationId: conversation.id, direction: "OUTBOUND", type: input.mode === "template" ? "template" : "text",
      content: input.mode === "template" ? `Template: ${input.templateName || ""}` : input.messageText,
      status: "PENDING", metadata: { setupTest: true, recipientPhone: displayRecipient },
    } })

    let metaPayload: any

    if (input.mode === "template" && input.templateName) {
      // 24h Guard: Send approved template message to initiate / re-engage contact
      // Look up template in DB to get exact approved language (e.g. 'en' vs 'en_US')
      const resolvedLanguage = dbTpl?.language || (input.templateLanguage && input.templateLanguage !== "en_US" ? input.templateLanguage : "en")

      // Build template components dynamically (header, body, buttons)
      const components: any[] = []
      const rawComponents = Array.isArray(dbTpl?.components) ? (dbTpl.components as any[]) : []

      // 1. HEADER (Image, Video, Document, Text)
      const headerComp = rawComponents.find(c => c.type?.toUpperCase() === "HEADER")
      if (headerComp) {
        const headerFormat = (headerComp.format || "TEXT").toUpperCase()
        if (["IMAGE", "VIDEO", "DOCUMENT"].includes(headerFormat)) {
          const kind = headerFormat.toLowerCase()
          const mediaLink = input.headerMediaUrl || "https://images.unsplash.com/photo-1579208575657-c595a05383b7"
          components.push({
            type: "header",
            parameters: [
              {
                type: kind,
                [kind]: {
                  link: mediaLink,
                  ...(kind === "document" ? { filename: "document.pdf" } : {}),
                },
              },
            ],
          })
        } else if (headerFormat === "TEXT" && input.headerTextParam) {
          components.push({
            type: "header",
            parameters: [{ type: "text", text: input.headerTextParam }],
          })
        }
      }

      // 2. BODY parameters
      if (input.templateParams && input.templateParams.length > 0) {
        components.push({
          type: "body",
          parameters: input.templateParams.map(param => ({
            type: "text",
            text: param,
          })),
        })
      }

      // 3. BUTTONS (Dynamic URL or Quick Reply)
      if (input.buttonParams && input.buttonParams.length > 0) {
        for (const btn of input.buttonParams) {
          if (btn.type === "url") {
            components.push({
              type: "button",
              sub_type: "url",
              index: String(btn.index),
              parameters: [{ type: "text", text: btn.value }],
            })
          } else {
            components.push({
              type: "button",
              sub_type: "quick_reply",
              index: String(btn.index),
              parameters: [{ type: "payload", payload: btn.value }],
            })
          }
        }
      }

      metaPayload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanedRecipient,
        type: "template",
        template: {
          name: input.templateName,
          language: { code: resolvedLanguage },
          ...(components.length > 0 ? { components } : {}),
        },
      }
    } else {
      // Free-form text message (valid within 24h of customer's last message)
      metaPayload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanedRecipient,
        type: "text",
        text: {
          preview_url: false,
          body: input.messageText || "Hello from ZKWAConnect! Your WhatsApp connection is active.",
        },
      }
    }

    try {
      const response = await metaGraph<{ messages?: { id: string }[] }>(
        `${phone.phoneNumberId}/messages`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(metaPayload),
        }
      )

      const messageId = response?.messages?.[0]?.id || `test_${Date.now()}`
      await prisma.message.update({ where: { id: testMessage.id }, data: {
        externalMessageId: messageId, status: "SENT", sentAt: new Date(),
        metadata: { setupTest: true, recipientPhone: displayRecipient, mode: input.mode, templateName: input.templateName || null },
      } })

      return NextResponse.json({
        ok: true,
        messageId,
        recipient: cleanedRecipient,
        mode: input.mode,
        templateName: input.templateName || null,
        status: "SENT",
        senderNumber: phone.phoneNumber,
        message: input.mode === "template"
          ? `✓ Approved Template '${input.templateName}' dispatched successfully to +${cleanedRecipient}! (24-Hour window re-opened)`
          : `✓ Test message dispatched successfully to +${cleanedRecipient}! Delivery receipt pending.`,
      })
    } catch (metaErr: any) {
      const errMsg = metaErr.message || ""
      const resolution = resolveMetaError(metaErr)
      await prisma.message.update({ where: { id: testMessage.id }, data: {
        status: "FAILED", metadata: { setupTest: true, recipientPhone: displayRecipient, failure: resolution.message },
      } }).catch(() => null)
      const isWindowExpired =
        errMsg.includes("131047") ||
        errMsg.toLowerCase().includes("re-engagement") ||
        errMsg.toLowerCase().includes("24 hours")

      if (isWindowExpired) {
        return NextResponse.json(
          {
            ok: false,
            code: 131047,
            isWindowExpired: true,
            error: "Meta Policy #131047: Recipient is outside the 24-hour service window. Free-form text was rejected by Meta. Please switch to 'Approved Template' to re-open the window.",
            suggestTemplate: true,
          },
          { status: 400 }
        )
      }

      return NextResponse.json(
        {
          ok: false,
          code: resolution.code,
          subcode: resolution.subcode,
          title: resolution.title,
          error: resolution.message,
          action: resolution.action,
          retryable: resolution.retryable,
        },
        { status: 400 }
      )
    }
  } catch (error: any) {
    console.error("[WHATSAPP_TEST_MESSAGE_ERROR]", error)
    const resolution = resolveMetaError(error)
    return NextResponse.json(
      {
        ok: false,
        code: resolution.code,
        title: resolution.title,
        error: resolution.message,
        action: resolution.action,
      },
      { status: 500 }
    )
  }
}
