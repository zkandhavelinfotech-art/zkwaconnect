import { metaGraph, metaGraphAll } from "@/lib/meta/graph"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { getGoogleAdsInsight, refreshGoogleAdsToken, googleAdsRequest } from "@/lib/google-ads/api"
import { prisma } from "@/lib/db/prisma"

type Edge<T> = { data?: T[] }
type GoogleBatch<T> = Array<{ results?: T[] }>
const actionMatch = /(^|\.)(purchase|lead|complete_registration|app_install|messaging_conversation_started)(_|$)/i
const purchaseMatch = /purchase/i
const sumActions = (rows: { action_type: string; value: string }[] | undefined, re: RegExp) => (rows || []).filter(row => re.test(row.action_type)).reduce((sum, row) => sum + Number(row.value || 0), 0)
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const validDate = (value: string) => datePattern.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`))

export type AdReportFilters = { organizationId?: string; clientId?: string; clientIds?: string[]; accountScope?: { organizationId: string; platform: string; accountId: string }[] | null; platform?: "ALL" | "META" | "GOOGLE"; dateFrom: string; dateTo: string; granularity?: "daily" | "weekly" | "monthly" }
export type AdReportRow = { date: string; platform: "META" | "GOOGLE"; clientId: string; clientName: string; accountId: string; accountName: string; campaignId: string; campaignName: string; currency: string;
  spend: number; impressions: number; clicks: number; reach: number | null; conversions: number; conversionValue: number | null }

function bucketDate(date: string, granularity: string) {
  const day = new Date(`${date}T00:00:00Z`)
  if (granularity === "monthly") return `${date.slice(0, 7)}-01`
  if (granularity === "weekly") { const weekday = (day.getUTCDay() + 6) % 7; day.setUTCDate(day.getUTCDate() - weekday) }
  return day.toISOString().slice(0, 10)
}

export async function buildPartnerAdReport(partnerId: string, filters: AdReportFilters) {
  if (!validDate(filters.dateFrom) || !validDate(filters.dateTo) || filters.dateFrom > filters.dateTo) throw new Error("Choose a valid date range.")
  if (Date.parse(filters.dateTo) - Date.parse(filters.dateFrom) > 366 * 86_400_000) throw new Error("Custom date ranges are limited to 366 days.")
  const from = filters.dateFrom, to = filters.dateTo, granularity = filters.granularity || "daily", platform = filters.platform || "ALL"
  const clients = await prisma.organization.findMany({ where: filters.organizationId ? { id: filters.organizationId } : { partnerId, ...(filters.clientId ? { id: filters.clientId } : filters.clientIds ? { id: { in: filters.clientIds } } : {}) }, select: { id: true, name: true } })
  const accountAllowed = (organizationId: string, platformName: string, accountId: string) => !filters.accountScope || filters.accountScope.some(scope => scope.organizationId === organizationId && scope.platform.toUpperCase() === platformName && scope.accountId === accountId)
  if (filters.clientId && !clients.length) throw Object.assign(new Error("Client not found."), { status: 404 })
  const rows: AdReportRow[] = [], warnings: string[] = []
  const reachByAccount: { clientId: string; clientName: string; accountId: string; currency: string; reach: number }[] = []

  for (const client of clients) {
    if (platform === "ALL" || platform === "META") {
      try {
        const token = await getMetaAccessToken(client.id)
        if (token) {
          const rawAccounts = await metaGraphAll<any>("me/adaccounts?fields=id,name,currency,account_status,business{id}&limit=100", token)
          const { accounts } = await getScopedAdAccounts(client.id, rawAccounts)
          for (const account of accounts.filter((item: any) => accountAllowed(client.id, "META", item.id))) {
            try {
              const timeRange = encodeURIComponent(JSON.stringify({ since: from, until: to }))
              const [insights, accountInsights] = await Promise.all([
                metaGraphAll<any>(`${account.id}/insights?level=campaign&fields=campaign_id,campaign_name,impressions,clicks,spend,actions,action_values,date_start&time_increment=1&time_range=${timeRange}&limit=500`, token),
                metaGraphAll<any>(`${account.id}/insights?level=account&fields=reach&time_range=${timeRange}&limit=1`, token).catch(() => []),
              ])
              const accountReach = Number(accountInsights[0]?.reach || 0)
              if (accountReach) reachByAccount.push({ clientId: client.id, clientName: client.name, accountId: account.id, currency: account.currency || "INR", reach: accountReach })
              for (const insight of insights) rows.push({ date: insight.date_start || from, platform: "META", clientId: client.id, clientName: client.name,
                accountId: account.id, accountName: account.name || account.id, campaignId: String(insight.campaign_id || ""), campaignName: insight.campaign_name || "Campaign",
                currency: account.currency || "INR", spend: Number(insight.spend || 0), impressions: Number(insight.impressions || 0), clicks: Number(insight.clicks || 0),
                reach: null, conversions: sumActions(insight.actions, actionMatch), conversionValue: sumActions(insight.action_values, purchaseMatch) || null })
            } catch { warnings.push(`${client.name}: Meta report unavailable for ${account.name || account.id}`) }
          }
        }
      } catch { warnings.push(`${client.name}: Meta is not connected or not authorized`) }
    }
    if (platform === "ALL" || platform === "GOOGLE") {
      try {
        const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId: client.id }, select: { status: true, customerIds: true, loginCustomerId: true } })
        const ids = connection?.status === "CONNECTED" && Array.isArray(connection.customerIds) ? connection.customerIds.filter((id): id is string => typeof id === "string") : []
        const googleConnection = ids.length ? await refreshGoogleAdsToken(client.id) : null
        const accessToken = googleConnection?.accessToken || null
        for (const id of ids.filter(id => accountAllowed(client.id, "GOOGLE", id))) {
          try {
            const query = `SELECT segments.date, campaign.id, campaign.name, customer.currency_code, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}' AND campaign.status != 'REMOVED'`
            const batches = await googleAdsRequest<GoogleBatch<any>>(accessToken!, id, query, googleConnection?.loginCustomerId)
            for (const row of (batches || []).flatMap(batch => batch.results || [])) {
              const metric = row.metrics || {}, value = Number(metric.conversionsValue || 0)
              rows.push({ date: row.segments?.date || from, platform: "GOOGLE", clientId: client.id, clientName: client.name, accountId: id, accountName: id,
                campaignId: String(row.campaign?.id || ""), campaignName: row.campaign?.name || "Campaign", currency: row.customer?.currencyCode || "Unknown",
                spend: Number(metric.costMicros || 0) / 1_000_000, impressions: Number(metric.impressions || 0), clicks: Number(metric.clicks || 0), reach: null,
                conversions: Number(metric.conversions || 0), conversionValue: value > 0 ? value : null })
            }
          } catch { warnings.push(`${client.name}: Google Ads report unavailable for customer ${id}`) }
        }
      } catch { warnings.push(`${client.name}: Google Ads is not connected or not authorized`) }
    }
  }

  const bucketed = new Map<string, AdReportRow>()
  for (const row of rows) {
    const date = bucketDate(row.date, granularity)
    const key = [date, row.platform, row.clientId, row.accountId, row.campaignId, row.currency].join("|")
    const existing = bucketed.get(key)
    if (existing) {
      existing.spend += row.spend; existing.impressions += row.impressions; existing.clicks += row.clicks; existing.conversions += row.conversions
      existing.conversionValue = existing.conversionValue === null && row.conversionValue === null ? null : (existing.conversionValue || 0) + (row.conversionValue || 0)
    } else bucketed.set(key, { ...row, date })
  }
  const reportRows = [...bucketed.values()].sort((a, b) => a.date.localeCompare(b.date) || a.clientName.localeCompare(b.clientName) || a.campaignName.localeCompare(b.campaignName))
  const summarize = (items: AdReportRow[]) => {
    const spend = items.reduce((sum, row) => sum + row.spend, 0), impressions = items.reduce((sum, row) => sum + row.impressions, 0), clicks = items.reduce((sum, row) => sum + row.clicks, 0), conversions = items.reduce((sum, row) => sum + row.conversions, 0)
    const value = items.reduce((sum, row) => sum + (row.conversionValue || 0), 0)
    return { spend, impressions, clicks, conversions, ctr: impressions ? clicks / impressions * 100 : 0, cpc: clicks ? spend / clicks : 0,
      costPerConversion: conversions ? spend / conversions : 0, conversionRate: clicks ? conversions / clicks * 100 : 0, conversionValue: value || null, roas: value && spend ? value / spend : null }
  }
  const byCurrency = new Map<string, AdReportRow[]>()
  reportRows.forEach(row => { const rows = byCurrency.get(row.currency) || []; rows.push(row); byCurrency.set(row.currency, rows) })
  const totals = summarize(reportRows)
  const seriesMap = new Map<string, AdReportRow[]>()
  reportRows.forEach(row => { const rows = seriesMap.get(row.date) || []; rows.push(row); seriesMap.set(row.date, rows) })
  const groupedSummary = (items: AdReportRow[]) => {
    const currencyGroups = new Map<string, AdReportRow[]>()
    items.forEach(row => { const rows = currencyGroups.get(row.currency) || []; rows.push(row); currencyGroups.set(row.currency, rows) })
    return { ...summarize(items), byCurrency: [...currencyGroups.entries()].map(([currency, currencyRows]) => ({ currency, ...summarize(currencyRows) })) }
  }
  const platforms = ["META", "GOOGLE"].map(name => ({ name, reach: name === "META" ? reachByAccount.reduce((sum, item) => sum + item.reach, 0) : null,
    ...groupedSummary(reportRows.filter(row => row.platform === name)) }))
  const clientsSummary = clients.map(client => ({ clientId: client.id, clientName: client.name,
    reach: reachByAccount.filter(item => item.clientId === client.id).reduce((sum, item) => sum + item.reach, 0),
    ...groupedSummary(reportRows.filter(row => row.clientId === client.id)) }))
  const currencies = [...byCurrency.entries()].map(([currency, items]) => ({ currency, ...summarize(items) }))
  const trend = [...seriesMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, items]) => ({ date, ...groupedSummary(items) }))
  const reach = reachByAccount.reduce((sum, item) => sum + item.reach, 0)
  return { filters: { ...filters, granularity, platform, dateFrom: from, dateTo: to }, totals, currencies, platforms, clients: clientsSummary, trend, rows: reportRows,
    reach, reachNote: "Reach is from Meta account-level insights and summed across accounts; the same person can be counted more than once. Google Ads reach is unavailable here.", warnings: [...new Set(warnings)] }
}

export function reportPeriod(now: Date, frequency: "DAILY" | "WEEKLY" | "MONTHLY") {
  const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  until.setUTCDate(until.getUTCDate() - 1)
  const since = new Date(until)
  if (frequency === "DAILY") since.setUTCDate(since.getUTCDate())
  else if (frequency === "WEEKLY") since.setUTCDate(since.getUTCDate() - 6)
  else { since.setUTCDate(1); since.setUTCMonth(since.getUTCMonth() - 1); until.setUTCDate(0) }
  return { dateFrom: since.toISOString().slice(0, 10), dateTo: until.toISOString().slice(0, 10) }
}
