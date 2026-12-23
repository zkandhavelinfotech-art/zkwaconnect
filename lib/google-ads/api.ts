import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken, encryptMetaToken } from "@/lib/meta/token"

const apiVersion = () => (process.env.GOOGLE_ADS_API_VERSION || "v26").replace(/^v?/, "v")
const customerId = (value: string) => value.replace(/\D/g, "")

export async function refreshGoogleAdsToken(organizationId: string) {
  const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId } })
  if (!connection || connection.status !== "CONNECTED") throw new Error("Google Ads is not connected for this client.")
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new Error("Google OAuth credentials are not configured.")
  const form = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: decryptMetaToken(connection.refreshTokenEncrypted), grant_type: "refresh_token" })
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, cache: "no-store", signal: AbortSignal.timeout(15_000) })
  const body = await response.json() as { access_token?: string; error_description?: string }
  if (!response.ok || !body.access_token) throw new Error(body.error_description || "Could not refresh the Google Ads access token.")
  return { accessToken: body.access_token, customerIds: Array.isArray(connection.customerIds) ? connection.customerIds.filter((id): id is string => typeof id === "string") : [], loginCustomerId: connection.loginCustomerId || null }
}

function adsHeaders(accessToken: string, loginCustomerId?: string | null) {
  const headers = new Headers({ Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" })
  // Google moved API access levels to the OAuth client project's Cloud project;
  // developer-token headers are deprecated and should no longer be sent.
  const configuredLoginId = loginCustomerId === undefined ? process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || "" : loginCustomerId || ""
  const loginId = customerId(configuredLoginId)
  if (loginId) headers.set("login-customer-id", loginId)
  return headers
}

export async function googleAdsRequest<T>(accessToken: string, customer: string, query: string, loginCustomerId?: string | null): Promise<T> {
  const id = customerId(customer)
  if (!/^\d{10}$/.test(id)) throw new Error("Google Ads customer IDs must contain 10 digits.")
  const response = await fetch(`https://googleads.googleapis.com/${apiVersion()}/customers/${id}/googleAds:searchStream`, {
    method: "POST", headers: adsHeaders(accessToken, loginCustomerId), body: JSON.stringify({ query }), cache: "no-store", signal: AbortSignal.timeout(15_000),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = (body as { error?: { message?: string } }).error?.message
    throw new Error(message || `Google Ads API returned ${response.status}.`)
  }
  return body as T
}

export async function googleAdsMutate<T>(accessToken: string, customer: string, operations: unknown[], loginCustomerId?: string | null) {
  const id = customerId(customer)
  if (!/^\d{10}$/.test(id)) throw new Error("Google Ads customer IDs must contain 10 digits.")
  const response = await fetch(`https://googleads.googleapis.com/${apiVersion()}/customers/${id}/googleAds:mutate`, {
    method: "POST", headers: adsHeaders(accessToken, loginCustomerId), body: JSON.stringify({ mutateOperations: operations }), cache: "no-store", signal: AbortSignal.timeout(15_000),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((body as { error?: { message?: string } }).error?.message || `Google Ads API returned ${response.status}.`)
  return body as T
}

export type AccessibleGoogleCustomer = { id: string; resourceName: string; name: string; currency: string; manager: boolean }

export async function listAccessibleGoogleCustomers(accessToken: string): Promise<AccessibleGoogleCustomer[]> {
  const response = await fetch(`https://googleads.googleapis.com/${apiVersion()}/customers:listAccessibleCustomers`, {
    method: "GET", headers: adsHeaders(accessToken), cache: "no-store", signal: AbortSignal.timeout(15_000),
  })
  const body = await response.json().catch(() => ({})) as { resourceNames?: string[]; error?: { message?: string } }
  if (!response.ok) throw new Error(body.error?.message || `Google Ads account lookup returned ${response.status}.`)
  const ids = (body.resourceNames || []).flatMap(resourceName => {
    const match = /^customers\/(\d{10})$/.exec(resourceName)
    return match ? [{ id: match[1], resourceName }] : []
  })
  return Promise.all(ids.map(async customer => {
    try {
      const batches = await googleAdsRequest<Array<{ results?: Array<{ customer?: { descriptiveName?: string; currencyCode?: string; manager?: boolean } }> }>>(
        accessToken, customer.id, "SELECT customer.descriptive_name, customer.currency_code, customer.manager FROM customer LIMIT 1")
      const row = batches.flatMap(batch => batch.results || [])[0]?.customer
      return { ...customer, name: row?.descriptiveName || customer.id, currency: row?.currencyCode || "", manager: Boolean(row?.manager) }
    } catch { return { ...customer, name: customer.id, currency: "", manager: false } }
  }))
}

export async function listManagerClientAccounts(accessToken: string, managerCustomerId: string): Promise<{ id: string; name: string; currency: string }[]> {
  const id = customerId(managerCustomerId)
  if (!/^\d{10}$/.test(id)) throw new Error("Manager customer IDs must contain 10 digits.")
  const batches = await googleAdsRequest<Array<{ results?: Array<{ customerClient?: { clientCustomer?: string; descriptiveName?: string; currencyCode?: string; manager?: boolean } }> }>>(
    accessToken, id,
    "SELECT customer_client.client_customer, customer_client.descriptive_name, customer_client.currency_code, customer_client.manager FROM customer_client WHERE customer_client.status = 'ENABLED' AND customer_client.manager = false ORDER BY customer_client.descriptive_name LIMIT 1000",
    id,
  )
  return (batches || []).flatMap(batch => batch.results || []).flatMap(row => {
    const match = /^customers\/(\d{10})$/.exec(row.customerClient?.clientCustomer || "")
    return match ? [{ id: match[1], name: row.customerClient?.descriptiveName || match[1], currency: row.customerClient?.currencyCode || "" }] : []
  })
}

export async function getGoogleAdsInsight(organizationId: string, customer: string, datePreset: string, existingAccessToken?: string, loginCustomerId?: string | null) {
  const refreshed = existingAccessToken ? null : await refreshGoogleAdsToken(organizationId)
  const accessToken = existingAccessToken || refreshed!.accessToken
  const loginId = loginCustomerId ?? refreshed?.loginCustomerId
  const periods: Record<string, string> = { last_7d: "LAST_7_DAYS", last_30d: "LAST_30_DAYS", this_month: "THIS_MONTH", last_month: "LAST_MONTH", maximum: "ALL_TIME" }
  const period = periods[datePreset] || "LAST_30_DAYS"
  const query = `SELECT customer.currency_code, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date DURING ${period}`
  type Batch = { results?: Array<{ customer?: { currencyCode?: string }; metrics?: { costMicros?: string; impressions?: string; clicks?: string; conversions?: string; conversionsValue?: string } }> }
  const batches = await googleAdsRequest<Batch[]>(accessToken, customer, query, loginId)
  // This timestamp records a successful report data pull, not an OAuth/account-access check.
  await prisma.googleAdsConnection.updateMany({ where: { organizationId, status: "CONNECTED" }, data: { lastSuccessfulSyncAt: new Date() } })
  const row = Array.isArray(batches) ? batches.flatMap(batch => batch.results || [])[0] : undefined
  const metric = row?.metrics
  return {
    currency: row?.customer?.currencyCode || "Unknown",
    spend: Number(metric?.costMicros || 0) / 1_000_000,
    impressions: Number(metric?.impressions || 0), clicks: Number(metric?.clicks || 0),
    conversions: Number(metric?.conversions || 0), conversionValue: Number(metric?.conversionsValue || 0),
    conversionValueAvailable: Number(metric?.conversionsValue || 0) > 0,
  }
}

export async function saveGoogleAdsConnection(input: { organizationId: string; refreshToken: string; email?: string | null }) {
  return prisma.googleAdsConnection.upsert({
    where: { organizationId: input.organizationId },
    create: { organizationId: input.organizationId, refreshTokenEncrypted: encryptMetaToken(input.refreshToken), googleEmail: input.email || null, customerIds: [], status: "CONNECTED" },
    update: { refreshTokenEncrypted: encryptMetaToken(input.refreshToken), googleEmail: input.email || null, status: "CONNECTED", connectedAt: new Date() },
  })
}
