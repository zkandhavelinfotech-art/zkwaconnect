import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"

const pinSchema = z.object({
  action: z.enum(["set_pin", "request_reset_code", "verify_reset_code"]).default("set_pin"),
  pin: z.string().regex(/^\d{6}$/, "PIN must be exactly 6 digits").refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN.").optional(),
  codeMethod: z.enum(["SMS", "VOICE"]).optional().default("SMS"),
  resetCode: z.string().min(4).max(10).optional(),
}).superRefine((value, context) => {
  if (value.action !== "request_reset_code" && !value.pin) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["pin"], message: "A new 6-digit PIN is required." })
  }
})

// POST /api/whatsapp/accounts/[id]/pin
// Sets, resets, or verifies the Two-Step Verification PIN on Meta Cloud API for a phone number.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    }

    const { id } = await params
    const body = await request.json()
    const input = pinSchema.parse(body)

    const phone = await prisma.phoneNumber.findFirst({
      where: {
        OR: [{ id }, { phoneNumberId: id }],
        waba: { organizationId },
      },
    })

    if (!phone) {
      return NextResponse.json({ error: "Phone number not found." }, { status: 404 })
    }

    const accessToken = await getMetaAccessToken(organizationId)
    if (!accessToken) {
      return NextResponse.json({ error: "No active Meta authorization token found." }, { status: 400 })
    }

    // Action A: Request Reset Code via SMS/VOICE
    if (input.action === "request_reset_code") {
      await metaGraph<{ success?: boolean }>(
        `${phone.phoneNumberId}/request_code`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code_method: input.codeMethod || "SMS",
            language: "en_US",
          }),
        }
      )

      return NextResponse.json({
        ok: true,
        action: "request_reset_code",
        phoneNumber: phone.phoneNumber,
        message: `✓ Two-step verification reset code sent via ${input.codeMethod || "SMS"} to ${phone.phoneNumber}! Enter the code to reset your PIN.`,
      })
    }

    // Action B: Verify Reset Code & Set New PIN
    if (input.action === "verify_reset_code") {
      if (!input.resetCode) {
        return NextResponse.json({ error: "Verification code is required." }, { status: 400 })
      }

      await metaGraph<{ success?: boolean }>(
        `${phone.phoneNumberId}/verify_code`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: input.resetCode,
          }),
        }
      )

      // After verifying code, register / set the new PIN
      await metaGraph<{ success?: boolean }>(
        `${phone.phoneNumberId}/register`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            pin: input.pin!,
          }),
        }
      )

      const updated = await prisma.phoneNumber.updateMany({
        where: { id: phone.id, waba: { organizationId } },
        data: { verificationStatus: "VERIFIED", status: "CONNECTED" },
      })
      if (updated.count !== 1) return NextResponse.json({ error: "Phone ownership changed during PIN verification. Refresh and retry." }, { status: 409 })

      return NextResponse.json({
        ok: true,
        action: "verify_reset_code",
        phoneNumber: phone.phoneNumber,
        message: `🎉 PIN successfully reset and registered! Number ${phone.phoneNumber} is verified and LIVE on WhatsApp Cloud API!`,
      })
    }

    // Action C: Direct Update PIN
    await metaGraph<{ success?: boolean }>(
      `${phone.phoneNumberId}`,
      accessToken,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pin: input.pin!,
        }),
      }
    )

    const updated = await prisma.phoneNumber.updateMany({
      where: { id: phone.id, waba: { organizationId } },
      data: { verificationStatus: "VERIFIED", status: "CONNECTED" },
    })
    if (updated.count !== 1) return NextResponse.json({ error: "Phone ownership changed during PIN update. Refresh and retry." }, { status: 409 })

    return NextResponse.json({
      ok: true,
      message: `✓ 6-Digit Two-Step Verification PIN updated successfully for ${phone.phoneNumber}!`,
    })
  } catch (error: any) {
    console.error("[WHATSAPP_UPDATE_PIN_ERROR]", error)
    return NextResponse.json(
      { error: error?.message || "Failed to update Two-Step Verification PIN on Meta." },
      { status: 500 }
    )
  }
}
