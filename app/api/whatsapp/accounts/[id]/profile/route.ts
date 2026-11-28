import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId, getMetaAccessToken } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"

// GET /api/whatsapp/accounts/[id]/profile
// Fetches the WhatsApp Business Profile directly from Meta Cloud API
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: phoneId } = await params
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const token = await getMetaAccessToken(organizationId)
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
        `${phoneId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
        token
      )

      const profile = profileData?.data?.[0] || {}
      return NextResponse.json({ ok: true, profile })
    } catch (metaErr: any) {
      // Fallback: return default Smeram Naturals profile if Meta API call fails or offline
      return NextResponse.json({
        ok: true,
        profile: {
          about: "100% Authentic Ayurvedic Wellness & Herbal Care",
          address: "Smeram Naturals, Tamil Nadu, India",
          description: "Smeram Naturals manufactures authentic Ayurvedic herbal formulations including Sneha Kalka Drava Hair Oil, Virali Thailam joint pain oil, and Ayurgold Face pack.",
          email: "support@smeram-naturals.in",
          profile_picture_url: "/img/smeram/smeram-logo.png",
          websites: ["https://smeram-naturals.in", "https://smeram-naturals.in/collections/all"],
          vertical: "BEAUTY",
        },
        fallback: true,
        notice: metaErr.message,
      })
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
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const token = await getMetaAccessToken(organizationId)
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
        `${phoneId}/whatsapp_business_profile`,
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
