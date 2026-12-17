import { NextResponse } from "next/server"
import { z } from "zod"
import { metaGraph, metaGraphAll } from "@/lib/meta/graph"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { partnerAccountAllowed, partnerClientScope, requirePartner } from "@/lib/partners/partners"
import { sessionUser, fail } from "@/lib/partners/http"
import { prisma } from "@/lib/db/prisma"
import { getGoogleAdsInsight, refreshGoogleAdsToken } from "@/lib/google-ads/api"
import { recordPartnerAlert } from "@/lib/partners/alerts"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Edge<T> = { data?: T[] }
type Insight = { spend?: string; impressions?: string; reach?: string; clicks?: string; actions?: { action_type: string; value: string }[]; action_values?: { action_type: string; value: string }[] }
type Account = { id: string; name?: string; currency?: string; account_status?: number; business?: { id?: string } }
type Totals = { spend: number; impressions: number; reach: number; clicks: number; conversions: number; conversionValue: number; conversionValueAvailable: boolean; accounts: number; googleAccounts: number; warnings: string[] }

const insightFields = "spend,impressions,reach,clicks,actions,action_values"
const conversionType = /(^|\.)(purchase|lead|complete_registration|app_install|messaging_conversation_started)(_|$)/i
const purchaseType = /purchase/i
const sumActions = (items: Insight["actions"], filter: RegExp) => (items || []).filter(item => filter.test(item.action_type)).reduce((sum, item) => sum + (Number(item.value) || 0), 0)

export async function GET(request: Request) {
  try {
    const user = await sessionUser()
    const partner = await requirePartner(user.id, { permission: "reports.read" })
    const datePreset = z.enum(["last_7d", "last_30d", "this_month", "last_month", "maximum"]).catch("last_30d").parse(new URL(request.url).searchParams.get("datePreset") || "last_30d")
    const clients = await prisma.organization.findMany({ where: partnerClientScope(partner, partner.id), orderBy: { name: "asc" }, select: { id: true, name: true, currency: true, agencyMonthlyBudget: true } })
    type CurrencyMetrics = { spend: number; clicks: number; conversions: number; conversionValue: number; conversionValueAvailable: boolean }
    const clientRows: Array<{ id: string; name: string; metrics: Totals; currencies: Record<string, CurrencyMetrics> }> = []
    const currencyTotals: Record<string, CurrencyMetrics> = {}
    const overall: Totals = { spend: 0, impressions: 0, reach: 0, clicks: 0, conversions: 0, conversionValue: 0, conversionValueAvailable: false, accounts: 0, googleAccounts: 0, warnings: [] }

    for (const client of clients) {
      const metrics: Totals = { spend: 0, impressions: 0, reach: 0, clicks: 0, conversions: 0, conversionValue: 0, conversionValueAvailable: false, accounts: 0, googleAccounts: 0, warnings: [] }
      const currencies: Record<string, CurrencyMetrics> = {}
      try {
        const token = await getMetaAccessToken(client.id)
        if (!token) { metrics.warnings.push("Meta account not connected"); void recordPartnerAlert({ organizationId: client.id, type: "AD_ACCOUNT_CONNECTION_META", category: "account_connection", title: "Meta Ads connection needs attention", message: `${client.name}: connect or reauthorize Meta Ads to resume reporting.` }).catch(() => null) }
        else {
          const accountList = await metaGraphAll<Account>("me/adaccounts?fields=id,name,currency,account_status,business{id}&limit=100", token)
          const { accounts } = await getScopedAdAccounts(client.id, accountList)
          for (const account of accounts.filter(item => partnerAccountAllowed(partner, client.id, "META", item.id))) {
            try {
              const result = await metaGraph<Edge<Insight>>(`${account.id}/insights?level=account&fields=${insightFields}&date_preset=${datePreset}&limit=1`, token)
              const row = result.data?.[0]
              if (!row) continue
              const spend = Number(row.spend || 0)
              const impressions = Number(row.impressions || 0)
              const reach = Number(row.reach || 0)
              const clicks = Number(row.clicks || 0)
              const conversions = sumActions(row.actions, conversionType)
              const purchaseValue = sumActions(row.action_values, purchaseType)
              const valueAvailable = Boolean(row.action_values?.some(item => purchaseType.test(item.action_type)))
              const currency = account.currency || "Unknown"
              metrics.spend += spend; metrics.impressions += impressions; metrics.reach += reach; metrics.clicks += clicks; metrics.conversions += conversions
              metrics.conversionValue += purchaseValue; metrics.conversionValueAvailable ||= valueAvailable
              metrics.accounts++
              const c = currencies[currency] ||= { spend: 0, clicks: 0, conversions: 0, conversionValue: 0, conversionValueAvailable: false }
              c.spend += spend; c.clicks += clicks; c.conversions += conversions; c.conversionValue += purchaseValue; c.conversionValueAvailable ||= valueAvailable
            } catch { metrics.warnings.push(`Could not load insights for ${account.name || account.id}`) }
          }
          if (!accounts.length) metrics.warnings.push("No accessible Meta ad accounts")
        }
      } catch { metrics.warnings.push("Could not connect to Meta reporting"); void recordPartnerAlert({ organizationId: client.id, type: "AD_ACCOUNT_CONNECTION_META", category: "account_connection", title: "Meta Ads connection needs attention", message: `${client.name}: Meta Ads reporting could not connect. Reconnect the advertising account.` }).catch(() => null) }
      try {
        const google = await prisma.googleAdsConnection.findUnique({ where: { organizationId: client.id }, select: { status: true, customerIds: true, loginCustomerId: true } })
        const allCustomerIds = google?.status === "CONNECTED" && Array.isArray(google.customerIds) ? google.customerIds.filter((id): id is string => typeof id === "string") : []
        const customerIds = allCustomerIds.filter(id => partnerAccountAllowed(partner, client.id, "GOOGLE", id))
        if (!allCustomerIds.length) void recordPartnerAlert({ organizationId: client.id, type: "AD_ACCOUNT_CONNECTION_GOOGLE", category: "account_connection", title: "Google Ads connection needs attention", message: `${client.name}: no authorized Google Ads accounts are available for this client.` }).catch(() => null)
        const accessToken = customerIds.length ? (await refreshGoogleAdsToken(client.id)).accessToken : null
        for (const id of customerIds) {
          try {
            const item = await getGoogleAdsInsight(client.id, id, datePreset, accessToken || undefined, google?.loginCustomerId)
            const c = currencies[item.currency] ||= { spend: 0, clicks: 0, conversions: 0, conversionValue: 0, conversionValueAvailable: false }
            c.spend += item.spend; c.clicks += item.clicks; c.conversions += item.conversions; c.conversionValue += item.conversionValue; c.conversionValueAvailable ||= item.conversionValueAvailable
            metrics.spend += item.spend; metrics.impressions += item.impressions; metrics.clicks += item.clicks; metrics.conversions += item.conversions
            metrics.conversionValue += item.conversionValue; metrics.conversionValueAvailable ||= item.conversionValueAvailable; metrics.googleAccounts++
          } catch { metrics.warnings.push(`Could not load Google Ads customer ${id}`); void recordPartnerAlert({ organizationId: client.id, type: "AD_TOKEN_RECONNECT_GOOGLE", category: "token_expiry", title: "Google Ads may need reconnection", message: `${client.name}: Google Ads customer ${id} could not be refreshed. Check authorization and reconnect if needed.` }).catch(() => null) }
        }
      } catch { metrics.warnings.push("Could not load Google Ads connection"); void recordPartnerAlert({ organizationId: client.id, type: "AD_ACCOUNT_CONNECTION_GOOGLE", category: "account_connection", title: "Google Ads connection needs attention", message: `${client.name}: Google Ads reporting could not connect. Reconnect the advertising account.` }).catch(() => null) }
      for (const [currency, item] of Object.entries(currencies)) {
        const t = currencyTotals[currency] ||= { spend: 0, clicks: 0, conversions: 0, conversionValue: 0, conversionValueAvailable: false }
        t.spend += item.spend; t.clicks += item.clicks; t.conversions += item.conversions; t.conversionValue += item.conversionValue; t.conversionValueAvailable ||= item.conversionValueAvailable
      }
      overall.spend += metrics.spend; overall.impressions += metrics.impressions; overall.reach += metrics.reach; overall.clicks += metrics.clicks
      overall.conversions += metrics.conversions; overall.conversionValue += metrics.conversionValue; overall.conversionValueAvailable ||= metrics.conversionValueAvailable; overall.accounts += metrics.accounts; overall.googleAccounts += metrics.googleAccounts
      overall.warnings.push(...metrics.warnings.map(message => `${client.name}: ${message}`))
      if (datePreset === "this_month" && client.agencyMonthlyBudget) {
        const clientCurrencySpend = currencies[client.currency]?.spend || 0
        const target = Number(client.agencyMonthlyBudget)
        if (target > 0 && clientCurrencySpend >= target * 0.8) void recordPartnerAlert({ organizationId: client.id, type: "AD_BUDGET_THRESHOLD", category: "budget_threshold",
          title: `Advertising budget threshold reached: ${client.name}`, message: `${client.currency} ${clientCurrencySpend.toFixed(2)} spent this month against a ${client.currency} ${target.toFixed(2)} target (${Math.round(clientCurrencySpend / target * 100)}%).`,
          metadata: { currency: client.currency, spend: clientCurrencySpend, target } }).catch(() => null)
        if (target > 0 && clientCurrencySpend >= target * 1.5) void recordPartnerAlert({ organizationId: client.id, type: "AD_UNUSUAL_SPEND", category: "unusual_spend",
          title: `Advertising spend is above target: ${client.name}`, message: `${clientCurrencySpend.toFixed(2)} ${client.currency} is at least 150% of the monthly budget target.`,
          metadata: { currency: client.currency, spend: clientCurrencySpend, target } }).catch(() => null)
      }
      clientRows.push({ id: client.id, name: client.name, metrics, currencies })
    }

    const rate = (numerator: number, denominator: number) => denominator ? Number((numerator / denominator * 100).toFixed(2)) : null
    const perCurrency = Object.entries(currencyTotals).sort(([a], [b]) => a.localeCompare(b)).map(([currency, totals]) => ({
      currency, spend: Number(totals.spend.toFixed(2)), cpc: totals.clicks ? Number((totals.spend / totals.clicks).toFixed(2)) : null,
      costPerConversion: totals.conversions ? Number((totals.spend / totals.conversions).toFixed(2)) : null,
      conversionValue: totals.conversionValueAvailable ? Number(totals.conversionValue.toFixed(2)) : null,
      roas: totals.spend > 0 && totals.conversionValueAvailable ? Number((totals.conversionValue / totals.spend).toFixed(2)) : null,
    }))
    return NextResponse.json({ datePreset, source: "Meta Marketing API", clients: clientRows, totals: {
      ...overall, ctr: rate(overall.clicks, overall.impressions), conversionRate: rate(overall.conversions, overall.clicks),
      costPerConversion: overall.conversions ? perCurrency.map(item => ({ currency: item.currency, value: item.costPerConversion })) : [],
      cpcByCurrency: perCurrency.map(item => ({ currency: item.currency, value: item.cpc })),
      spendByCurrency: perCurrency.map(item => ({ currency: item.currency, value: item.spend })),
      conversionValueByCurrency: perCurrency.filter(item => item.conversionValue !== null).map(item => ({ currency: item.currency, value: item.conversionValue })),
      roasByCurrency: perCurrency.filter(item => item.roas !== null).map(item => ({ currency: item.currency, value: item.roas })),
      platforms: ["Meta", ...(overall.googleAccounts ? ["Google Ads"] : [])],
      reachNote: "Reach is supplied by Meta and summed across accounts; it is unavailable for Google Ads here and Meta may count the same person more than once.",
    } })
  } catch (error) { return fail(error) }
}
