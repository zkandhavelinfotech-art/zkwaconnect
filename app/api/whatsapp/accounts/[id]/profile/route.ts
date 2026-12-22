import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { requireMember } from "@/lib/auth/member"

export const runtime = "nodejs"

// GET /api/whatsapp/accounts/[id]/profile
// Fetches the WhatsApp Business Profile directly from Meta Cloud API
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: phoneId } = await params
    const { organizationId } = await requireMember()
    // Callers may pass either the local phone row ID or Meta's phone_number_id.
    const phone = await prisma.phoneNumber.findFirst({ where: { OR: [{ id: phoneId }, { phoneNumberId: phoneId }], waba: { organizationId } }, include: { waba: { select: { wabaId: true } } } })
    if (!phone) return NextResponse.json({ error: "Phone number not found in this workspace." }, { status: 404 })

    const token = await getMetaAccessTokenForWaba(organizationId, phone.waba.wabaId)
    if (!token) {
      return NextResponse.json({ error: "Meta access token not configured" }, { status: 400 })
    }

    try {
      const profileData = await metaGraph<{
        data: Array<{
          about?: string
          address?: string
          description?: string
          email?: string
          profile_picture_url?: string
          websites?: string[]
          vertical?: string
        }>
      }>(
        `${phone.phoneNumberId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
        token
      )

      const profile = profileData?.data?.[0] || {}
      return NextResponse.json({ ok: true, profile })
    } catch (metaErr: any) {
      return NextResponse.json({ error: metaErr.message || "Meta profile is unavailable." }, { status: 502 })
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to fetch profile" }, { status: 500 })
  }
}

// POST /api/whatsapp/accounts/[id]/profile
// Updates the WhatsApp Business Profile on Meta Cloud API
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: phoneId } = await params
    const { organizationId } = await requireMember({ manager: true })
    const phone = await prisma.phoneNumber.findFirst({ where: { OR: [{ id: phoneId }, { phoneNumberId: phoneId }], waba: { organizationId } }, include: { waba: { select: { wabaId: true } } } })
    if (!phone) return NextResponse.json({ error: "Phone number not found in this workspace." }, { status: 404 })

    const token = await getMetaAccessTokenForWaba(organizationId, phone.waba.wabaId)
    if (!token) {
      return NextResponse.json({ error: "Meta access token not configured" }, { status: 400 })
    }

    const body = await request.json()
    const { about, address, description, email, websites, vertical } = body

    const payload: Record<string, any> = {
      messaging_product: "whatsapp",
    }
    if (about !== undefined) payload.about = (about || "").trim().slice(0, 139)
    if (address !== undefined) payload.address = (address || "").trim().slice(0, 256)
    if (description !== undefined) payload.description = (description || "").trim().slice(0, 512)
    if (email !== undefined) payload.email = (email || "").trim()
    if (vertical !== undefined) payload.vertical = vertical
    if (Array.isArray(websites)) {
      payload.websites = websites.filter(Boolean).slice(0, 2)
    }

    try {
      const updateRes = await metaGraph<{ success?: boolean }>(
        `${phone.phoneNumberId}/whatsapp_business_profile`,
        token,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      )

      return NextResponse.json({
        ok: true,
        message: "WhatsApp Business Profile updated successfully on Meta!",
        success: updateRes?.success ?? true,
      })
    } catch (metaErr: any) {
      return NextResponse.json(
        { error: `Meta API update rejected: ${metaErr.message || "Unknown error"}` },
        { status: 400 }
      )
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to update profile" }, { status: 500 })
  }
}
