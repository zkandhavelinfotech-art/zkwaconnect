import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { requireMember } from "@/lib/auth/member"
import { errorStatus } from "@/lib/auth/member"
import { metaGraph } from "@/lib/meta/graph"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { refreshGoogleAdsToken, googleAdsRequest } from "@/lib/google-ads/api"
import { buildPartnerAdReport } from "@/lib/partners/ad-reports"
import { renderAdReport } from "@/lib/partners/ad-report-export"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Edge<T> = { data?: T[] }
type GoogleBatch<T> = Array<{ results?: T[] }>
const fail = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "Could not load advertising activity." }, { status: errorStatus(error) })

export async function GET(request: Request) {
  try {
    // Tenant scope is always the active workspace membership. No organization ID is accepted from the client.
    const { organizationId } = await requireMember()
    const url = new URL(request.url)
    const filters = z.object({ dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      granularity: z.enum(["daily", "weekly", "monthly"]).default("daily"), platform: z.enum(["ALL", "META", "GOOGLE"]).default("ALL") }).parse({
      dateFrom: url.searchParams.get("dateFrom"), dateTo: url.searchParams.get("dateTo"), granularity: url.searchParams.get("granularity") || "daily", platform: url.searchParams.get("platform") || "ALL",
    })
    const report = await buildPartnerAdReport("", { organizationId, ...filters })
    const campaigns: any[] = [], warnings = [...report.warnings]
    const platformAccess: { meta: { connected: boolean; accounts: { id: string; name: string; currency: string }[] }; google: { connected: boolean; accounts: { id: string; name: string; currency: string }[] } } = {
      meta: { connected: false, accounts: [] }, google: { connected: false, accounts: [] },
    }
    if (filters.platform === "ALL" || filters.platform === "META") {
      try {
        const token = await getMetaAccessToken(organizationId)
        if (token) {
          const raw = await metaGraph<Edge<any>>("me/adaccounts?fields=id,name,currency,account_status,business{id}&limit=100", token)
          const { accounts } = await getScopedAdAccounts(organizationId, raw.data || [])
          platformAccess.meta = { connected: accounts.length > 0, accounts: accounts.map(account => ({ id: account.id, name: account.name, currency: account.currency || "Unknown" })) }
          for (const account of accounts) {
            try {
              const result = await metaGraph<Edge<any>>(`${account.id}/campaigns?fields=id,name,status,effective_status,objective,daily_budget,lifetime_budget,start_time,stop_time&limit=500`, token)
              for (const campaign of result.data || []) campaigns.push({ platform: "META", accountId: account.id, accountName: account.name, currency: account.currency || "Unknown",
                id: String(campaign.id), name: campaign.name || "Campaign", status: campaign.effective_status || campaign.status || "UNKNOWN", objective: campaign.objective || "",
                dailyBudget: campaign.daily_budget ? Number(campaign.daily_budget) / 100 : null, lifetimeBudget: campaign.lifetime_budget ? Number(campaign.lifetime_budget) / 100 : null,
                startDate: campaign.start_time || null, endDate: campaign.stop_time || null })
            } catch { warnings.push(`Campaign status unavailable for Meta account ${account.name || account.id}.`) }
          }
        }
      } catch { warnings.push("Meta Ads is not connected or could not be reached.") }
    }
    if (filters.platform === "ALL" || filters.platform === "GOOGLE") {
      try {
        const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId }, select: { status: true, customerIds: true } })
        const ids = connection?.status === "CONNECTED" && Array.isArray(connection.customerIds) ? connection.customerIds.filter((id): id is string => typeof id === "string") : []
        const accessToken = ids.length ? (await refreshGoogleAdsToken(organizationId)).accessToken : null
        if (accessToken) {
          const accountRows: { id: string; name: string; currency: string }[] = []
          for (const customerId of ids) {
            try {
              const rows = await googleAdsRequest<GoogleBatch<any>>(accessToken, customerId,
                "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.start_date, campaign.end_date, campaign_budget.amount_micros, customer.currency_code FROM campaign WHERE campaign.status != 'REMOVED'")
              const resultRows = (rows || []).flatMap(batch => batch.results || [])
              const currency = resultRows[0]?.customer?.currencyCode || "Unknown"
              accountRows.push({ id: customerId, name: customerId, currency })
              for (const row of resultRows) campaigns.push({ platform: "GOOGLE", accountId: customerId, accountName: customerId, currency: row.customer?.currencyCode || "Unknown",
                id: String(row.campaign?.id || ""), name: row.campaign?.name || "Campaign", status: row.campaign?.status || "UNKNOWN", objective: row.campaign?.advertisingChannelType || "",
                dailyBudget: Number(row.campaignBudget?.amountMicros || 0) / 1_000_000, lifetimeBudget: null, startDate: row.campaign?.startDate || null, endDate: row.campaign?.endDate || null })
            } catch { warnings.push(`Campaign status unavailable for Google Ads customer ${customerId}.`) }
          }
          platformAccess.google = { connected: accountRows.length > 0, accounts: accountRows }
        }
      } catch { warnings.push("Google Ads is not connected or could not be reached.") }
    }
    const format = url.searchParams.get("format")?.toLowerCase()
    if (format === "pdf" || format === "xlsx") {
      const isPdf = format === "pdf", file = await renderAdReport(report, isPdf ? "PDF" : "XLSX")
      return new Response(new Uint8Array(file), { headers: { "Content-Type": isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="advertising-report-${filters.dateFrom}-to-${filters.dateTo}.${isPdf ? "pdf" : "xlsx"}"`, "Cache-Control": "private, no-store" } })
    }
    return NextResponse.json({ report, campaigns, platformAccess, warnings: [...new Set(warnings)] })
  } catch (error) { return fail(error) }
}
