import { prisma } from "@/lib/db/prisma"

export type ScopedAdAccount = {
  id: string
  account_id?: string
  name: string
  account_status?: number
  currency?: string
  timezone_name?: string
  timezone?: string | null
  active?: boolean
  organizationId?: string | null
  linkedWabaId?: string | null
  balance?: string
  amount_spent?: string
  spend_cap?: string
  min_daily_budget?: number
  is_prepay_account?: boolean
  funding_source_details?: {
    id?: string
    display_string?: string
    type?: number
  } | null
  business?: {
    id?: string
    name?: string
  } | null
  disable_reason?: number
  created_time?: string
}

/**
 * Filters the list of Meta ad accounts strictly for the current client workspace.
 * Each workspace sees only explicitly assigned accounts or accounts owned by its
 * connected Meta Business Portfolio. Account-name heuristics are not a security boundary.
 */
export async function getScopedAdAccounts(
  organizationId: string,
  rawAccounts: Array<{
    id: string
    name?: string
    account_status?: number
    currency?: string
    timezone_name?: string
    [key: string]: any
  }>,
  _sessionUser?: { id: string; adminRole?: string } | null
): Promise<{ accounts: ScopedAdAccount[]; isSuperAdmin: boolean }> {
  const normalizedAccounts: ScopedAdAccount[] = rawAccounts.map(acc => ({
    id: acc.id,
    account_id: acc.account_id || acc.id?.replace(/^act_/, ""),
    name: acc.name || acc.id,
    account_status: acc.account_status,
    currency: acc.currency || "INR",
    timezone_name: acc.timezone_name || "Asia/Kolkata",
    timezone: acc.timezone_name || "Asia/Kolkata",
    active: acc.account_status === 1 || acc.account_status === undefined,
    balance: acc.balance,
    amount_spent: acc.amount_spent,
    spend_cap: acc.spend_cap,
    min_daily_budget: acc.min_daily_budget,
    is_prepay_account: acc.is_prepay_account,
    funding_source_details: acc.funding_source_details,
    business: acc.business,
    disable_reason: acc.disable_reason,
    created_time: acc.created_time,
  }))

  // 1. Fetch organization details (name, slug, WABAs)
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      metaConnections: { select: { businessManagerId: true } },
      wabas: {
        select: {
          wabaId: true,
          name: true,
          metaBusinessId: true,
        },
      },
    },
  }).catch(() => null)

  // 2. Fetch catalog / platform assignments if any
  const catalogSetting = await prisma.platformSetting.findUnique({
    where: { key: `meta_ad_accounts_catalog_${organizationId}` },
  }).catch(() => null)
  const catalogList: any[] = catalogSetting?.value
    ? typeof catalogSetting.value === "string"
      ? JSON.parse(catalogSetting.value)
      : catalogSetting.value
    : []

  const orgWabaIds = new Set(org?.wabas ? org.wabas.map(w => w.wabaId) : [])
  const businessIds = new Set([
    ...(org?.metaConnections || []).map(connection => connection.businessManagerId),
    ...(org?.wabas || []).map(waba => waba.metaBusinessId),
  ].filter((value): value is string => Boolean(value)))

  // 3. Filter accounts that specifically belong to THIS client organization only
  const filtered = normalizedAccounts.filter(acc => {
    const accId = acc.id
    // a) Explicit catalog assignment by organizationId
    const catalogMatch = catalogList.find(c => c.id === accId)
    if (catalogMatch) {
      if (catalogMatch.organizationId && catalogMatch.organizationId === organizationId) {
        return true
      }
      if (catalogMatch.linkedWabaId && orgWabaIds.has(catalogMatch.linkedWabaId)) {
        return true
      }
      // If catalog explicitly assigned this ad account to ANOTHER organization, forbid it!
      if (catalogMatch.organizationId && catalogMatch.organizationId !== organizationId) {
        return false
      }
    }

    // b) Meta says the account belongs to this workspace's selected Business Portfolio.
    return Boolean(acc.business?.id && businessIds.has(acc.business.id))
  })

  // Deduplicate by ad account ID
  const uniqueMap = new Map<string, ScopedAdAccount>()
  for (const item of filtered) {
    if (!uniqueMap.has(item.id)) {
      uniqueMap.set(item.id, item)
    }
  }

  return { accounts: Array.from(uniqueMap.values()), isSuperAdmin: false }
}
