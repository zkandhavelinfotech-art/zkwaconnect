import QRCode from "qrcode"
import { prisma } from "@/lib/db/prisma"

export type QrCampaign = {
  id: string
  name: string
  phoneNumber: string
  phoneNumberId?: string
  prefilledText: string
  utmSource: string // e.g. "packaging", "retail_store", "flyer"
  utmMedium: string // e.g. "print", "offline"
  utmCampaign: string // e.g. "scalp_oil_v2"
  utmContent?: string // e.g. "box_back_panel"
  brandColor: string // e.g. "#075e54"
  bgColor: string // e.g. "#ffffff"
  withLogo: boolean
  scansCount: number
  lastScannedAt?: string | null
  createdAt: string
  targetUrl: string
  shortUrl: string
}

const SETTING_PREFIX = "branded_qr_codes_"

export async function getQrCampaigns(organizationId: string): Promise<QrCampaign[]> {
  try {
    const row = await prisma.platformSetting.findUnique({
      where: { key: `${SETTING_PREFIX}${organizationId}` },
    })
    if (!row || !row.value) return []
    const parsed = typeof row.value === "string" ? JSON.parse(row.value) : row.value
    return Array.isArray(parsed) ? parsed : []
  } catch (err) {
    console.error("[QR_CAMPAIGNS_GET_ERROR]", err)
    return []
  }
}

export async function saveQrCampaign(organizationId: string, campaign: QrCampaign): Promise<QrCampaign[]> {
  const current = await getQrCampaigns(organizationId)
  const existingIdx = current.findIndex(c => c.id === campaign.id)
  let updated: QrCampaign[]
  if (existingIdx >= 0) {
    updated = [...current]
    updated[existingIdx] = campaign
  } else {
    updated = [campaign, ...current]
  }

  await prisma.platformSetting.upsert({
    where: { key: `${SETTING_PREFIX}${organizationId}` },
    update: { value: updated as any, updatedAt: new Date() },
    create: { key: `${SETTING_PREFIX}${organizationId}`, value: updated as any },
  })

  return updated
}

export async function deleteQrCampaign(organizationId: string, campaignId: string): Promise<QrCampaign[]> {
  const current = await getQrCampaigns(organizationId)
  const updated = current.filter(c => c.id !== campaignId)
  await prisma.platformSetting.upsert({
    where: { key: `${SETTING_PREFIX}${organizationId}` },
    update: { value: updated as any, updatedAt: new Date() },
    create: { key: `${SETTING_PREFIX}${organizationId}`, value: updated as any },
  })
  return updated
}

export async function recordQrScan(campaignId: string, userAgent?: string | null): Promise<string | null> {
  // Scan across platform settings for matching campaign
  const rows = await prisma.platformSetting.findMany({
    where: { key: { startsWith: SETTING_PREFIX } },
  })

  for (const row of rows) {
    const list: QrCampaign[] = typeof row.value === "string" ? JSON.parse(row.value) : row.value
    if (Array.isArray(list)) {
      const match = list.find(c => c.id === campaignId)
      if (match) {
        match.scansCount = (match.scansCount || 0) + 1
        match.lastScannedAt = new Date().toISOString()
        await prisma.platformSetting.update({
          where: { key: row.key },
          data: { value: list as any, updatedAt: new Date() },
        })
        return match.targetUrl
      }
    }
  }

  return null
}

export function buildWhatsAppTargetUrl(params: {
  phone: string
  text?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  utmContent?: string
}): string {
  const cleanPhone = params.phone.replace(/[^0-9]/g, "")
  let text = params.text || ""

  // Attach UTM parameters in message for offline tracking & webhook attribution
  const utmTokens: string[] = []
  if (params.utmSource) utmTokens.push(`src=${params.utmSource}`)
  if (params.utmMedium) utmTokens.push(`med=${params.utmMedium}`)
  if (params.utmCampaign) utmTokens.push(`cmp=${params.utmCampaign}`)
  if (params.utmContent) utmTokens.push(`cnt=${params.utmContent}`)

  if (utmTokens.length > 0) {
    const tag = ` [Ref: ${utmTokens.join("&")}]`
    if (!text.includes("[Ref:")) {
      text = text ? `${text.trim()}${tag}` : tag.trim()
    }
  }

  return `https://wa.me/${cleanPhone}${text ? `?text=${encodeURIComponent(text)}` : ""}`
}

export async function generateQrPng(
  data: string,
  options: {
    color?: string
    bgColor?: string
    width?: number
    margin?: number
  } = {}
): Promise<string> {
  const color = options.color || "#075e54"
  const bgColor = options.bgColor || "#ffffff"
  const width = options.width || 1024 // 1024px for print packaging quality
  const margin = options.margin ?? 2

  return QRCode.toDataURL(data, {
    errorCorrectionLevel: "H", // High error correction to allow center brand logo embedding
    width,
    margin,
    color: {
      dark: color,
      light: bgColor,
    },
  })
}

export async function generateQrSvg(
  data: string,
  options: {
    color?: string
    bgColor?: string
    margin?: number
  } = {}
): Promise<string> {
  const color = options.color || "#075e54"
  const bgColor = options.bgColor || "#ffffff"
  const margin = options.margin ?? 2

  return QRCode.toString(data, {
    type: "svg",
    errorCorrectionLevel: "H",
    margin,
    color: {
      dark: color,
      light: bgColor,
    },
  })
}
