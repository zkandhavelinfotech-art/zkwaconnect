import { NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessTokenForPurpose, getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { googleAdsRequest, refreshGoogleAdsToken } from "@/lib/google-ads/api"
import { getWhatsAppOnboardingChecklist } from "@/lib/onboarding/checklist"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type Health = { status: "connected" | "attention" | "disconnected" | "not_configured"; detail: string; checkedAt: string; lastSuccessfulSyncAt: string | null }
const checkedAt = () => new Date().toISOString()
const health = (status: Health["status"], detail: string, lastSuccessfulSyncAt?: Date | null): Health => ({ status, detail, checkedAt: checkedAt(), lastSuccessfulSyncAt: lastSuccessfulSyncAt?.toISOString() || null })

export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const [metaConnections, wabas, google, onboardingChecklist] = await Promise.all([
      prisma.metaConnection.findMany({ where: { organizationId }, orderBy: { updatedAt: "desc" }, select: { authorizationPurpose: true, lastSyncedAt: true } }),
      prisma.waba.findMany({ where: { organizationId }, select: { wabaId: true, name: true, status: true, lastSuccessfulSyncAt: true, phoneNumbers: { select: { phoneNumberId: true, status: true, verificationStatus: true } } } }),
      prisma.googleAdsConnection.findUnique({ where: { organizationId }, select: { status: true, customerIds: true, lastSuccessfulSyncAt: true } }),
      getWhatsAppOnboardingChecklist(organizationId),
    ])

    const metaSync = metaConnections.filter(item => item.authorizationPurpose === "META_ADS").map(item => item.lastSyncedAt)
      .filter((value): value is Date => Boolean(value)).sort((a, b) => b.getTime() - a.getTime())[0] || null
    const [metaHealth, whatsappHealth, googleHealth] = await Promise.all([
      (async (): Promise<Health> => {
        const token = await getMetaAccessTokenForPurpose(organizationId, "META_ADS") || await getMetaAccessTokenForPurpose(organizationId, "WHATSAPP")
        if (!token) return health(metaConnections.length ? "attention" : "disconnected", metaConnections.length ? "No valid Meta authorization token is available. Reconnect the platform account." : "Connect a Meta account to enable Ads and WhatsApp setup.", metaSync)
        try {
          await metaGraph<{ id: string }>("me?fields=id", token, { signal: AbortSignal.timeout(12_000) })
          return health("connected", `Meta authorization is responding${metaSync ? `; last sync ${metaSync.toISOString()}` : "; no sync timestamp recorded yet"}.`, metaSync)
        } catch (error) {
          return health("attention", error instanceof Error ? error.message : "Meta authorization check failed.", metaSync)
        }
      })(),
      (async (): Promise<Health> => {
        const connected = wabas.filter(item => item.status === "CONNECTED")
        const verifiedPhones = connected.flatMap(item => item.phoneNumbers).filter(phone => phone.status === "CONNECTED" && phone.verificationStatus === "VERIFIED")
        const lastSync = connected.map(item => item.lastSuccessfulSyncAt).filter((value): value is Date => Boolean(value)).sort((a, b) => b.getTime() - a.getTime())[0] || null
        if (!connected.length) return health("disconnected", "No active WhatsApp Business Account is selected.")
        if (!verifiedPhones.length) return health("attention", "An active WABA exists, but no connected, verified phone number was found.", lastSync)
        let verified = 0
        const checkedWabas: string[] = []
        for (const waba of connected) {
          const phone = waba.phoneNumbers.find(item => item.status === "CONNECTED" && item.verificationStatus === "VERIFIED")
          if (!phone) continue
          const token = await getMetaAccessTokenForWaba(organizationId, waba.wabaId)
          if (!token) continue
          try {
            await metaGraph<{ id: string }>(`${phone.phoneNumberId}?fields=id`, token, { signal: AbortSignal.timeout(12_000) })
            verified += 1
            checkedWabas.push(waba.name)
          } catch { /* keep checking other WABAs; report partial access below */ }
        }
        if (!verified) return health("attention", "Connected WhatsApp numbers exist, but no saved WABA-specific Meta credential can access them. Reconnect the Meta Business Portfolio for each WABA.", lastSync)
        const status = verified === connected.filter(item => item.phoneNumbers.some(phone => phone.status === "CONNECTED" && phone.verificationStatus === "VERIFIED")).length ? "connected" : "attention"
        return health(status, `Meta access verified for ${verified} WhatsApp account(s): ${checkedWabas.join(", ")}. ${verifiedPhones.length} verified number(s) are configured.`, lastSync)
      })(),
      (async (): Promise<Health> => {
        if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET)
          return health("not_configured", "Google Ads OAuth credentials are not configured on the server.")
        if (!google || google.status !== "CONNECTED") return health("disconnected", "Google Ads is not connected for this workspace.")
        try {
          const { accessToken, customerIds, loginCustomerId } = await refreshGoogleAdsToken(organizationId)
          if (!customerIds.length) return health("attention", "Authorization works, but no Google Ads customer account is selected.", google.lastSuccessfulSyncAt)
          const customerId = customerIds[0].replace(/\D/g, "")
          await googleAdsRequest(accessToken, customerId, "SELECT customer.id FROM customer LIMIT 1", loginCustomerId)
          return health("connected", `Google Ads responded; ${customerIds.length} customer account(s) selected.`, google.lastSuccessfulSyncAt)
        } catch (error) {
          return health("attention", error instanceof Error ? error.message : "Google Ads connection check failed.", google.lastSuccessfulSyncAt)
        }
      })(),
    ])
    return NextResponse.json({ checkedAt: checkedAt(), connections: { meta: metaHealth, whatsapp: whatsappHealth, googleAds: googleHealth }, onboardingChecklist }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not check integrations." }, { status: (error as { status?: number }).status || 400 })
  }
}
