import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"

const schema = z.object({
  pin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN."),
})

// POST /api/whatsapp/accounts/[id]/register
// Registers a phone number with Meta Cloud API using a 6-digit PIN.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized. Sign in to continue." }, { status: 401 })
    }

    const { id } = await params
    const body = await request.json().catch(() => ({}))
    const input = schema.parse(body)

    // Locate phone number or WABA
    const phone = await prisma.phoneNumber.findFirst({
      where: {
        OR: [{ id }, { phoneNumberId: id }],
        waba: { organizationId },
      },
      include: { waba: true },
    })

    if (!phone) {
      return NextResponse.json({ error: "Phone number not found in this workspace." }, { status: 404 })
    }

    const accessToken = await getMetaAccessToken(organizationId)
    if (!accessToken) {
      return NextResponse.json(
        { error: "No active Meta authorization token found. Please reconnect Meta." },
        { status: 400 }
      )
    }

    // Call Meta Cloud API 2-step registration endpoint
    try {
      await metaGraph<{ success?: boolean }>(
        `${phone.phoneNumberId}/register`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            pin: input.pin,
          }),
        }
      )
    } catch (regError: any) {
      const errMsg = (regError?.message || "").toLowerCase()
      const isPinMismatch = regError?.code === 133010 || errMsg.includes("133010") || errMsg.includes("pin") || errMsg.includes("two-step")
      const isAlreadyRegistered = regError?.code === 133006 || errMsg.includes("133006") || errMsg.includes("already registered")

      if (isPinMismatch) {
        return NextResponse.json(
          {
            ok: false,
            code: 133010,
            isPinInvalid: true,
            canReset: true,
            phoneNumberId: phone.phoneNumberId,
            phoneNumber: phone.phoneNumber,
            error: "Meta Error #133010: The Two-Step Verification PIN does not match the PIN set by your previous WhatsApp provider. Please use the 1-Click PIN Reset below to receive an SMS/Voice code and set a new PIN.",
            action: "request_reset_code",
          },
          { status: 400 }
        )
      }

      if (isAlreadyRegistered) {
        // Phone is already verified and registered on Meta Cloud API
        const updated = await prisma.phoneNumber.updateMany({
          where: { id: phone.id, waba: { organizationId } },
          data: { status: "CONNECTED", verificationStatus: "VERIFIED" },
        })
        if (updated.count !== 1) return NextResponse.json({ error: "Phone ownership changed during registration. Refresh and retry." }, { status: 409 })
        await prisma.onboarding.updateMany({
          where: { organizationId },
          data: {
            phoneRegistered: true,
            phoneVerified: true,
            currentStep: "COMPLETED",
            status: "COMPLETED",
            completedAt: new Date(),
          },
        })
        return NextResponse.json({
          ok: true,
          status: "CONNECTED",
          phoneNumberId: phone.phoneNumberId,
          phoneNumber: phone.phoneNumber,
          registered: true,
          alreadyRegistered: true,
          message: `Phone number ${phone.phoneNumber} is already registered and verified on Meta WhatsApp Cloud API!`,
        })
      }

      throw regError
    }

    // Update phone status in database
    const updated = await prisma.phoneNumber.updateMany({
      where: { id: phone.id, waba: { organizationId } },
      data: { status: "CONNECTED", verificationStatus: "VERIFIED" },
    })
    if (updated.count !== 1) return NextResponse.json({ error: "Phone ownership changed during registration. Refresh and retry." }, { status: 409 })

    // Mark onboarding complete
    await prisma.onboarding.updateMany({
      where: { organizationId },
      data: {
        phoneRegistered: true,
        phoneVerified: true,
        currentStep: "COMPLETED",
        status: "COMPLETED",
        completedAt: new Date(),
      },
    })

    return NextResponse.json({
      ok: true,
      status: "CONNECTED",
      phoneNumberId: phone.phoneNumberId,
      phoneNumber: phone.phoneNumber,
      registered: true,
      message: `Phone number ${phone.phoneNumber} registered successfully on WhatsApp Cloud API!`,
    })
  } catch (error: any) {
    console.error("[WHATSAPP_PHONE_REGISTER_ERROR]", error)
    return NextResponse.json(
      { error: error?.message || "Registration failed. Verify 6-digit PIN and OTP status." },
      { status: 500 }
    )
  }
}
