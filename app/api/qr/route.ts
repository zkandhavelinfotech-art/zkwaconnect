import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { requireMember, errorStatus } from "@/lib/auth/member"
import {
  getQrCampaigns,
  saveQrCampaign,
  deleteQrCampaign,
  buildWhatsAppTargetUrl,
  generateQrPng,
  generateQrSvg,
  type QrCampaign,
} from "@/lib/whatsapp/qr"

export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const [campaigns, phoneNumbers] = await Promise.all([
      getQrCampaigns(organizationId),
      prisma.phoneNumber.findMany({
        where: { waba: { organizationId }, status: "CONNECTED" },
        select: { id: true, phoneNumberId: true, phoneNumber: true, displayName: true },
      }),
    ])

    return NextResponse.json({ campaigns, phoneNumbers })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load QR campaigns" },
      { status: errorStatus(error) }
    )
  }
}

export async function POST(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const body = await request.json()
    const {
      name,
      phoneNumber,
      phoneNumberId,
      prefilledText,
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      brandColor,
      bgColor,
      withLogo,
      action,
      campaignId,
    } = body

    if (action === "delete" && campaignId) {
      const updated = await deleteQrCampaign(organizationId, campaignId)
      return NextResponse.json({ ok: true, campaigns: updated })
    }

    if (!name || !phoneNumber) {
      return NextResponse.json(
        { error: "Campaign name and WhatsApp phone number are required." },
        { status: 400 }
      )
    }

    const cleanPhone = String(phoneNumber).replace(/[^0-9]/g, "")
    const id = campaignId || `qr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`

    const targetUrl = buildWhatsAppTargetUrl({
      phone: cleanPhone,
      text: prefilledText,
      utmSource: utmSource || "packaging",
      utmMedium: utmMedium || "offline",
      utmCampaign: utmCampaign || "promo",
      utmContent,
    })

    // Public tracking redirect link
    const origin = process.env.NEXTAUTH_URL || "http://localhost:3002"
    const shortUrl = `${origin}/api/qr/scan/${id}`

    // We encode the tracking URL into the QR code so every physical packaging scan is tracked
    const [pngDataUrl, svgVector] = await Promise.all([
      generateQrPng(shortUrl, { color: brandColor || "#075e54", bgColor: bgColor || "#ffffff", width: 1024 }),
      generateQrSvg(shortUrl, { color: brandColor || "#075e54", bgColor: bgColor || "#ffffff" }),
    ])

    const campaign: QrCampaign = {
      id,
      name,
      phoneNumber: cleanPhone,
      phoneNumberId,
      prefilledText: prefilledText || "",
      utmSource: utmSource || "packaging",
      utmMedium: utmMedium || "offline",
      utmCampaign: utmCampaign || "promo",
      utmContent: utmContent || "",
      brandColor: brandColor || "#075e54",
      bgColor: bgColor || "#ffffff",
      withLogo: Boolean(withLogo),
      scansCount: 0,
      createdAt: new Date().toISOString(),
      targetUrl,
      shortUrl,
    }

    const updated = await saveQrCampaign(organizationId, campaign)

    return NextResponse.json({
      ok: true,
      campaign,
      pngDataUrl,
      svgVector,
      campaigns: updated,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate QR code" },
      { status: errorStatus(error) }
    )
  }
}
