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
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, cache: "no-store" })
  const body = await response.json() as { access_token?: string; error_description?: string }
  if (!response.ok || !body.access_token) throw new Error(body.error_description || "Could not refresh the Google Ads access token.")
  return { accessToken: body.access_token, customerIds: Array.isArray(connection.customerIds) ? connection.customerIds.filter((id): id is string => typeof id === "string") : [] }
}

export async function googleAdsRequest<T>(accessToken: string, customer: string, query: string): Promise<T> {
  const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN
  if (!developerToken) throw new Error("Set GOOGLE_ADS_DEVELOPER_TOKEN to enable Google Ads reporting.")
  const id = customerId(customer)
  if (!/^\d{10}$/.test(id)) throw new Error("Google Ads customer IDs must contain 10 digits.")
  const headers = new Headers({ Authorization: `Bearer ${accessToken}`, "developer-token": developerToken, "Content-Type": "application/json" })
  const loginCustomerId = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID
  if (loginCustomerId) headers.set("login-customer-id", customerId(loginCustomerId))
  const response = await fetch(`https://googleads.googleapis.com/${apiVersion()}/customers/${id}/googleAds:searchStream`, {
    method: "POST", headers, body: JSON.stringify({ query }), cache: "no-store",
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = (body as { error?: { message?: string } }).error?.message
    throw new Error(message || `Google Ads API returned ${response.status}.`)
  }
  return body as T
}

export async function googleAdsMutate<T>(accessToken: string, customer: string, operations: unknown[]) {
  const developerToken = process.env.GOOGLE_ADS_DEVELOPER_TOKEN
  if (!developerToken) throw new Error("Set GOOGLE_ADS_DEVELOPER_TOKEN to enable Google Ads management.")
  const id = customerId(customer)
  if (!/^\d{10}$/.test(id)) throw new Error("Google Ads customer IDs must contain 10 digits.")
  const headers = new Headers({ Authorization: `Bearer ${accessToken}`, "developer-token": developerToken, "Content-Type": "application/json" })
  const loginCustomerId = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID
  if (loginCustomerId) headers.set("login-customer-id", customerId(loginCustomerId))
  const response = await fetch(`https://googleads.googleapis.com/${apiVersion()}/customers/${id}/googleAds:mutate`, {
    method: "POST", headers, body: JSON.stringify({ mutateOperations: operations }), cache: "no-store",
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((body as { error?: { message?: string } }).error?.message || `Google Ads API returned ${response.status}.`)
  return body as T
}

export async function getGoogleAdsInsight(organizationId: string, customer: string, datePreset: string, existingAccessToken?: string) {
  const accessToken = existingAccessToken || (await refreshGoogleAdsToken(organizationId)).accessToken
  const periods: Record<string, string> = { last_7d: "LAST_7_DAYS", last_30d: "LAST_30_DAYS", this_month: "THIS_MONTH", last_month: "LAST_MONTH", maximum: "ALL_TIME" }
  const period = periods[datePreset] || "LAST_30_DAYS"
  const query = `SELECT customer.currency_code, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date DURING ${period}`
  type Batch = { results?: Array<{ customer?: { currencyCode?: string }; metrics?: { costMicros?: string; impressions?: string; clicks?: string; conversions?: string; conversionsValue?: string } }> }
  const batches = await googleAdsRequest<Batch[]>(accessToken, customer, query)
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
