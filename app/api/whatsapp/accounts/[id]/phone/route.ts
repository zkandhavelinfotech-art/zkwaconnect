import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"

const addPhoneSchema = z.object({
  phoneNumber: z.string().min(8).max(20),
  displayName: z.string().min(2).max(100),
  pin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN."),
  phoneNumberId: z.string().regex(/^\d{5,30}$/).optional(),
  countryCode: z.string().default("91"),
})

// POST /api/whatsapp/accounts/[id]/phone
// Adds and registers a new phone number directly to a WABA in the workspace.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    }

    const body = await request.json()
    const input = addPhoneSchema.parse(body)

    const waba = await prisma.waba.findFirst({
      where: {
        OR: [{ id }, { wabaId: id }],
        organizationId,
      },
    })

    if (!waba) {
      return NextResponse.json({ error: "WhatsApp account (WABA) not found in workspace." }, { status: 404 })
    }

    const accessToken = await getMetaAccessToken(organizationId)
    if (!accessToken) {
      return NextResponse.json({ error: "No active Meta authorization token found." }, { status: 400 })
    }

    const cleanNumber = input.phoneNumber.replace(/[\s\-\(\)\+]/g, "")
    const cc = input.countryCode.replace(/\D/g, "") || "91"
    const nationalNumber = cleanNumber.startsWith(cc) ? cleanNumber.slice(cc.length) : cleanNumber

    let resolvedPhoneId = input.phoneNumberId?.trim() || null

    // If no Phone ID provided, add the number to the WABA on Meta
    if (!resolvedPhoneId) {
      try {
        const metaRes = await metaGraph<{ id: string }>(
          `${waba.wabaId}/phone_numbers`,
          accessToken,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cc,
              phone_number: nationalNumber,
              verified_name: input.displayName,
            }),
          }
        )
        resolvedPhoneId = metaRes?.id || null
      } catch (err: any) {
        // If already added, query WABA phone numbers to find its ID
        try {
          const list = await metaGraph<{ data: any[] }>(
            `${waba.wabaId}/phone_numbers`,
            accessToken
          )
          const matched = list.data?.find(
            p => p.display_phone_number?.replace(/\D/g, "") === cleanNumber
          )
          if (matched) resolvedPhoneId = matched.id
        } catch (_) {}

        if (!resolvedPhoneId) {
          throw err
        }
      }
    }

    if (!resolvedPhoneId) {
      return NextResponse.json({ error: "Failed to obtain a Phone Number ID from Meta." }, { status: 400 })
    }

    // A caller-supplied Meta phone ID must be proven to belong to this exact
    // WABA before registration or persistence. Never let an upsert move a
    // phone asset from another workspace into the selected WABA.
    if (input.phoneNumberId) {
      const phones = await metaGraph<{ data: { id: string }[] }>(`${waba.wabaId}/phone_numbers?fields=id&limit=100`, accessToken)
      if (!phones.data.some(item => item.id === resolvedPhoneId))
        return NextResponse.json({ error: "That phone number is not part of the selected WhatsApp Business Account." }, { status: 403 })
    }
    const priorPhone = await prisma.phoneNumber.findUnique({ where: { phoneNumberId: resolvedPhoneId }, select: { id: true, wabaId: true } })
    if (priorPhone && priorPhone.wabaId !== waba.id)
      return NextResponse.json({ error: "This phone number is already linked to another WhatsApp account. Ask a Super Admin to review its assignment." }, { status: 409 })

    // Register phone number on Meta Cloud API with 2-Step PIN
    try {
      await metaGraph(
        `${resolvedPhoneId}/register`,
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
    } catch (regErr: any) {
      console.warn("[PHONE_REGISTER_NOTE]", regErr.message)
      return NextResponse.json({
        error: "Meta did not confirm phone registration. No connected phone was saved. Check the number, PIN, and WhatsApp Business Account permissions, then retry.",
      }, { status: 502 })
    }

    // Upsert into local database
    const phone = priorPhone
      ? await prisma.phoneNumber.update({ where: { id: priorPhone.id, wabaId: waba.id }, data: {
          phoneNumber: cleanNumber,
          displayName: input.displayName,
          status: "CONNECTED",
        } })
      : await prisma.phoneNumber.create({ data: {
        wabaId: waba.id,
        phoneNumberId: resolvedPhoneId,
        phoneNumber: cleanNumber,
        displayName: input.displayName,
        status: "CONNECTED",
        verificationStatus: "VERIFIED",
        qualityRating: "GREEN",
      } })

    return NextResponse.json({
      ok: true,
      message: `✓ Phone number +${cleanNumber} (${input.displayName}) added and registered on Cloud API!`,
      phone: {
        id: phone.id,
        phoneNumberId: phone.phoneNumberId,
        phoneNumber: phone.phoneNumber,
        displayName: phone.displayName,
        status: phone.status,
      },
    })
  } catch (err: any) {
    console.error("[ADD_PHONE_ERROR]", err)
    return NextResponse.json(
      { error: err?.message || "Failed to add phone number." },
      { status: 500 }
    )
  }
}
