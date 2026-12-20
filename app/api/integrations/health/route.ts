import { NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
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
    const [meta, wabas, google, onboardingChecklist] = await Promise.all([
      prisma.metaConnection.findFirst({ where: { organizationId }, orderBy: { updatedAt: "desc" }, select: { status: true, accessTokenEncrypted: true, tokenExpiresAt: true, lastSyncedAt: true } }),
      prisma.waba.findMany({ where: { organizationId }, select: { status: true, lastSuccessfulSyncAt: true, phoneNumbers: { select: { phoneNumberId: true, status: true, verificationStatus: true } } } }),
      prisma.googleAdsConnection.findUnique({ where: { organizationId }, select: { status: true, customerIds: true, lastSuccessfulSyncAt: true } }),
      getWhatsAppOnboardingChecklist(organizationId),
    ])

    const [metaHealth, whatsappHealth, googleHealth] = await Promise.all([
      (async (): Promise<Health> => {
        const checked = checkedAt()
        if (!meta?.accessTokenEncrypted || meta.status !== "CONNECTED") return health("disconnected", "Connect a Meta account to enable ads and WhatsApp setup.")
        let token: string
        try { token = decryptMetaToken(meta.accessTokenEncrypted) }
        catch { return health("attention", "The saved Meta token could not be decrypted. Reconnect Meta.", meta.lastSyncedAt) }
        try {
          await metaGraph<{ id: string }>("me?fields=id", token, { signal: AbortSignal.timeout(12_000) })
          return health("connected", `Meta authorization is responding${meta.lastSyncedAt ? `; last sync ${meta.lastSyncedAt.toISOString()}` : "; no sync timestamp recorded yet"}.`, meta.lastSyncedAt)
        } catch (error) {
          return health("attention", error instanceof Error ? error.message : "Meta authorization check failed.", meta.lastSyncedAt)
        }
      })(),
      (async (): Promise<Health> => {
        const checked = checkedAt()
        const connected = wabas.filter(item => item.status === "CONNECTED")
        const verifiedPhones = connected.flatMap(item => item.phoneNumbers).filter(phone => phone.status === "CONNECTED" && phone.verificationStatus === "VERIFIED")
        const lastSync = connected.map(item => item.lastSuccessfulSyncAt).filter((value): value is Date => Boolean(value)).sort((a,b) => b.getTime()-a.getTime())[0] || null
        if (!connected.length) return health("disconnected", "No active WhatsApp Business Account is selected.")
        if (!verifiedPhones.length) return health("attention", "An active WABA exists, but no connected, verified phone number was found.", lastSync)
        if (!meta?.accessTokenEncrypted) return health("attention", `${verifiedPhones.length} verified phone number(s) are configured, but Meta is not connected.`, lastSync)
        try {
          const token = decryptMetaToken(meta.accessTokenEncrypted)
          const phone = verifiedPhones[0]
          await metaGraph<{ id: string }>(`${phone.phoneNumberId}?fields=id`, token, { signal: AbortSignal.timeout(12_000) })
          return health("connected", `Meta verified access to a connected phone number; ${verifiedPhones.length} verified phone number(s) configured.`, lastSync)
        } catch (error) {
          return health("attention", error instanceof Error ? error.message : "Could not verify WhatsApp phone access through Meta.", lastSync)
        }
      })(),
      (async (): Promise<Health> => {
        const checked = checkedAt()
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
