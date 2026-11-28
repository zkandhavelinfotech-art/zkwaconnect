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
 * Each client workspace ONLY sees ad accounts belonging to that client/campaign.
 * Accounts for other clients (e.g. RTA, Sai Mangala, Swaminathan when viewing Smeram)
 * are NEVER included in the dropdown.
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
      slug: true,
      wabas: {
        select: {
          wabaId: true,
          name: true,
        },
      },
    },
  }).catch(() => null)

  // 2. Fetch catalog / platform assignments if any
  const catalogSetting = await prisma.platformSetting.findUnique({
    where: { key: "meta_ad_accounts_catalog" },
  }).catch(() => null)
  const catalogList: any[] = catalogSetting?.value
    ? typeof catalogSetting.value === "string"
      ? JSON.parse(catalogSetting.value)
      : catalogSetting.value
    : []

  const orgWabaIds = new Set(org?.wabas ? org.wabas.map(w => w.wabaId) : [])
  const orgSlug = (org?.slug || "").toLowerCase().trim()
  const orgName = (org?.name || "").toLowerCase().trim()

  const isSmeram = organizationId === "cmvo20bjh0003swv9gl8v6ozf" || orgSlug.includes("smeram") || orgName.includes("smeram") || orgWabaIds.has("106240309139059")
  const isRta = orgSlug.includes("rta") || orgName.includes("recruitment") || orgWabaIds.has("1290742346350527")
  const isSaiMangala = orgSlug.includes("sai-mangala") || orgName.includes("sai mangala") || orgWabaIds.has("1772994176759012")
  const isMuruga = orgSlug.includes("muruga") || orgName.includes("muruga") || orgWabaIds.has("28019629094290074")
  const isMaster = orgSlug.includes("zkandhavel") || orgName.includes("zkandhavel") || orgWabaIds.has("107716145657481")

  // 3. Filter accounts that specifically belong to THIS client organization only
  const filtered = normalizedAccounts.filter(acc => {
    const accId = acc.id
    const accName = (acc.name || "").toLowerCase().trim()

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

    // b) Client-specific strict partitioning
    if (isSmeram) {
      // ONLY allow Smeram Industries or Leslie
      return accName.includes("smeram") || accName.includes("leslie") || accId === "act_173018722752110" || accId === "act_1188979787029754"
    }

    if (isRta) {
      // ONLY allow Recruitment Training Academy / RTA
      return accName.includes("recruitment") || accName.includes("rta") || accId === "act_950356467379151" || accId === "act_1010890075399998"
    }

    if (isSaiMangala) {
      // ONLY allow Sai Mangala
      return accName.includes("sai mangala") || accName.includes("saimangala")
    }

    if (isMuruga) {
      // ONLY allow Muruga Homecare
      return accName.includes("muruga")
    }

    if (isMaster) {
      // ONLY allow Zkandhavel Infotech Master / Swaminathan
      return accName.includes("zkandhavel") || accName.includes("swaminathan") || accId === "act_1136386812206940" || accId === "act_390218491028340"
    }

    // c) Default match: if account name contains the client's slug
    if (orgSlug && accName.includes(orgSlug)) {
      return true
    }

    return false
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
