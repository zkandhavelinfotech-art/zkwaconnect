import { NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { metaGraph } from "@/lib/meta/graph"
import { googleAdsRequest, refreshGoogleAdsToken } from "@/lib/google-ads/api"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type Health = { status: "connected" | "attention" | "disconnected" | "not_configured"; detail: string; checkedAt: string }
const checkedAt = () => new Date().toISOString()

export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const [meta, wabas, google] = await Promise.all([
      prisma.metaConnection.findFirst({ where: { organizationId }, orderBy: { updatedAt: "desc" }, select: { status: true, accessTokenEncrypted: true, tokenExpiresAt: true, lastSyncedAt: true } }),
      prisma.waba.findMany({ where: { organizationId }, select: { status: true, phoneNumbers: { select: { phoneNumberId: true, status: true, verificationStatus: true } } } }),
      prisma.googleAdsConnection.findUnique({ where: { organizationId }, select: { status: true, customerIds: true, updatedAt: true } }),
    ])

    const [metaHealth, whatsappHealth, googleHealth] = await Promise.all([
      (async (): Promise<Health> => {
        const checked = checkedAt()
        if (!meta?.accessTokenEncrypted || meta.status !== "CONNECTED") return { status: "disconnected", detail: "Connect a Meta account to enable ads and WhatsApp setup.", checkedAt: checked }
        let token: string
        try { token = decryptMetaToken(meta.accessTokenEncrypted) }
        catch { return { status: "attention", detail: "The saved Meta token could not be decrypted. Reconnect Meta.", checkedAt: checked } }
        try {
          await metaGraph<{ id: string }>("me?fields=id", token, { signal: AbortSignal.timeout(12_000) })
          return { status: "connected", detail: `Meta authorization is responding${meta.lastSyncedAt ? `; last sync ${meta.lastSyncedAt.toISOString()}` : "; no sync timestamp recorded yet"}.`, checkedAt: checked }
        } catch (error) {
          return { status: "attention", detail: error instanceof Error ? error.message : "Meta authorization check failed.", checkedAt: checked }
        }
      })(),
      (async (): Promise<Health> => {
        const checked = checkedAt()
        const connected = wabas.filter(item => item.status === "CONNECTED")
        const verifiedPhones = connected.flatMap(item => item.phoneNumbers).filter(phone => phone.status === "CONNECTED" && phone.verificationStatus === "VERIFIED")
        if (!connected.length) return { status: "disconnected", detail: "No active WhatsApp Business Account is selected.", checkedAt: checked }
        if (!verifiedPhones.length) return { status: "attention", detail: "An active WABA exists, but no connected, verified phone number was found.", checkedAt: checked }
        if (!meta?.accessTokenEncrypted) return { status: "attention", detail: `${verifiedPhones.length} verified phone number(s) are configured, but Meta is not connected.`, checkedAt: checked }
        try {
          const token = decryptMetaToken(meta.accessTokenEncrypted)
          const phone = verifiedPhones[0]
          await metaGraph<{ id: string }>(`${phone.phoneNumberId}?fields=id`, token, { signal: AbortSignal.timeout(12_000) })
          return { status: "connected", detail: `Meta verified access to a connected phone number; ${verifiedPhones.length} verified phone number(s) configured.`, checkedAt: checked }
        } catch (error) {
          return { status: "attention", detail: error instanceof Error ? error.message : "Could not verify WhatsApp phone access through Meta.", checkedAt: checked }
        }
      })(),
      (async (): Promise<Health> => {
        const checked = checkedAt()
        if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET)
          return { status: "not_configured", detail: "Google Ads OAuth credentials are not configured on the server.", checkedAt: checked }
        if (!google || google.status !== "CONNECTED") return { status: "disconnected", detail: "Google Ads is not connected for this workspace.", checkedAt: checked }
        try {
          const { accessToken, customerIds, loginCustomerId } = await refreshGoogleAdsToken(organizationId)
          if (!customerIds.length) return { status: "attention", detail: "Authorization works, but no Google Ads customer account is selected.", checkedAt: checked }
          const customerId = customerIds[0].replace(/\D/g, "")
          await googleAdsRequest(accessToken, customerId, "SELECT customer.id FROM customer LIMIT 1", loginCustomerId)
          return { status: "connected", detail: `Google Ads responded; ${customerIds.length} customer account(s) selected.`, checkedAt: checked }
        } catch (error) {
          return { status: "attention", detail: error instanceof Error ? error.message : "Google Ads connection check failed.", checkedAt: checked }
        }
      })(),
    ])
    return NextResponse.json({ checkedAt: checkedAt(), connections: { meta: metaHealth, whatsapp: whatsappHealth, googleAds: googleHealth } }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not check integrations." }, { status: (error as { status?: number }).status || 400 })
  }
}
