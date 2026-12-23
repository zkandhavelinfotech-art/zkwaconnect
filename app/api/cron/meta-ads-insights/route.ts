import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { metaGraph } from "@/lib/meta/graph"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { getWorkspaceDefaultMetaAssets } from "@/lib/meta/workspace-default-assets"

export const runtime = "nodejs"
export const maxDuration = 180

type Edge<T> = { data?: T[] }
type AdAccount = { id: string; name?: string; account_status?: number; business?: { id?: string; name?: string } }
type Insight = Record<string, unknown>

// Run hourly with Authorization: Bearer <CRON_SECRET>. Each tenant's selected
// account is checked through the same portfolio/account boundary as the UI.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const connections = await prisma.metaConnection.findMany({
    where: { status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: { updatedAt: "desc" },
    distinct: ["organizationId"],
    take: 200,
    select: { organizationId: true, accessTokenEncrypted: true },
  })
  let synced = 0
  let skipped = 0
  const failures: Array<{ organizationId: string; reason: string }> = []

  for (const connection of connections) {
    try {
      const defaults = await getWorkspaceDefaultMetaAssets(connection.organizationId)
      if (!defaults?.adAccountId) { skipped++; continue }
      const token = decryptMetaToken(connection.accessTokenEncrypted!)
      const live = await metaGraph<Edge<AdAccount>>("me/adaccounts?fields=id,name,account_status,business{id,name}&limit=100", token, { signal: AbortSignal.timeout(15_000) })
      const scoped = await getScopedAdAccounts(connection.organizationId, live.data || [], { id: "meta-ads-insights-cron", adminRole: "NONE" })
      if (!scoped.accounts.some(account => account.id === defaults.adAccountId)) { skipped++; continue }

      const response = await metaGraph<Edge<Insight> & { paging?: { cursors?: { after?: string } } }>(
        `${defaults.adAccountId}/insights?level=campaign&fields=campaign_id,campaign_name,impressions,clicks,spend,reach,frequency,cpc,cpm,ctr,actions,date_start,date_stop&date_preset=last_30d&limit=500`,
        token,
        { signal: AbortSignal.timeout(30_000) },
      )
      const value = { fetchedAt: new Date().toISOString(), source: "META_LIVE_CRON", nextCursor: response.paging?.cursors?.after || null,
        records: response.data?.length || 0, rows: response.data || [] }
      const key = `meta_ads_insights_sync_${defaults.adAccountId}_${connection.organizationId}`
      await prisma.platformSetting.upsert({ where: { key }, create: { key, value: value as any }, update: { value: value as any } })
      synced++
    } catch (error) {
      failures.push({ organizationId: connection.organizationId, reason: (error instanceof Error ? error.message : "Meta Insights sync failed.").slice(0, 500) })
    }
  }

  return NextResponse.json({ ok: failures.length === 0, connections: connections.length, synced, skipped, failed: failures.length, failures })
}
