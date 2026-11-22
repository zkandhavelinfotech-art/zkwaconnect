import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"

const schema = z.object({
  recipientPhone: z.string().min(10).max(20),
  mode: z.enum(["text", "template"]).default("text"),
  messageText: z.string().max(1000).optional().default("Hello from ZKWAConnect! Your WhatsApp Business API connection is verified and active. 🚀"),
  templateName: z.string().optional(),
  templateLanguage: z.string().optional().default("en_US"),
  templateParams: z.array(z.string()).optional(),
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

    // Clean recipient phone number (remove spaces, dashes, leading plus)
    const cleanedRecipient = input.recipientPhone.replace(/[\s\-\(\)\+]/g, "")

    let metaPayload: any

    if (input.mode === "template" && input.templateName) {
      // 24h Guard: Send approved template message to initiate / re-engage contact
      metaPayload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanedRecipient,
        type: "template",
        template: {
          name: input.templateName,
          language: { code: input.templateLanguage || "en_US" },
          ...(input.templateParams && input.templateParams.length > 0
            ? {
                components: [
                  {
                    type: "body",
                    parameters: input.templateParams.map(param => ({
                      type: "text",
                      text: param,
                    })),
                  },
                ],
              }
            : {}),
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

      throw metaErr
    }
  } catch (error: any) {
    console.error("[WHATSAPP_TEST_MESSAGE_ERROR]", error)
    return NextResponse.json(
      {
        error: error?.message || "Failed to send test message.",
      },
      { status: 500 }
    )
  }
}
