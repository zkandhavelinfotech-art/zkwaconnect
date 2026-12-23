import { NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { metaGraph } from "@/lib/meta/graph"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { getSession } from "@/lib/auth/session"
import { metaLoginConfig } from "@/lib/meta/config"
import { getWorkspaceDefaultMetaAssets } from "@/lib/meta/workspace-default-assets"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

type Edge<T> = { data?: T[] }
type Permission = { permission: string; status: string }
type AdAccount = { id: string; name?: string; account_status?: number }

export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const [session, connections] = await Promise.all([
      getSession(),
      prisma.metaConnection.findMany({
        where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null } },
        orderBy: { updatedAt: "desc" },
        select: { accessTokenEncrypted: true, updatedAt: true, lastSyncedAt: true, authorizationPurpose: true, grantedScopes: true },
      }),
    ])
    const connection = connections.find(item => item.authorizationPurpose === "META_ADS")
      || connections.find(item => Array.isArray(item.grantedScopes) && item.grantedScopes.includes("ads_read"))
      || connections.find(item => !item.authorizationPurpose || item.authorizationPurpose === "META")
    const config = await metaLoginConfig()
    const base = {
      appReady: config.ready,
      canAttemptOAuth: config.credentialsReady && (config.ready || session?.user.adminRole === "SUPER_ADMIN"),
      customerOAuthVerified: config.customerOAuthTested,
      appSetupMissing: config.missing,
      connected: false,
      tokenValid: false,
      grantedPermissions: [] as string[],
      missingPermissions: ["ads_read", "ads_management", "business_management", "pages_manage_ads", "pages_show_list"],
      adAccounts: [] as AdAccount[],
      reportingReady: false,
      campaignManagementReady: false,
      adsLastSyncedAt: null as string | null,
      lastSyncedAt: connection?.lastSyncedAt?.toISOString() || null,
      checkedAt: new Date().toISOString(),
      message: "Connect a Meta account to check advertising access.",
    }
    if (!connection?.accessTokenEncrypted) return NextResponse.json(base, { headers: { "Cache-Control": "no-store" } })

    let token: string
    try { token = decryptMetaToken(connection.accessTokenEncrypted) }
    catch {
      return NextResponse.json({ ...base, connected: true, message: "The saved Meta token cannot be read. Reconnect Meta to restore access." }, { headers: { "Cache-Control": "no-store" } })
    }

    try {
      await metaGraph<{ id: string }>("me?fields=id", token, { signal: AbortSignal.timeout(12_000) })
      const [permissionResult, accountResult] = await Promise.all([
        metaGraph<Edge<Permission>>("me/permissions?fields=permission,status&limit=200", token, { signal: AbortSignal.timeout(12_000) }).catch(() => ({ data: [] })),
        metaGraph<Edge<AdAccount>>("me/adaccounts?fields=id,name,account_status&limit=100", token, { signal: AbortSignal.timeout(12_000) }).catch(() => ({ data: [] })),
      ])
      const granted = (permissionResult.data || []).filter(item => item.status === "granted").map(item => item.permission)
      const accountRows = accountResult.data || []
      const scoped = session?.user ? await getScopedAdAccounts(organizationId, accountRows, session.user) : { accounts: [] }
      const missing = ["ads_read", "ads_management", "business_management", "pages_manage_ads", "pages_show_list"].filter(item => !granted.includes(item))
      const defaultAssets = await getWorkspaceDefaultMetaAssets(organizationId)
      const selectedAccountId = defaultAssets?.adAccountId || scoped.accounts[0]?.id
      const syncSetting = selectedAccountId ? await prisma.platformSetting.findUnique({ where: { key: `meta_ads_insights_sync_${selectedAccountId}_${organizationId}` }, select: { value: true } }).catch(() => null) : null
      let adsLastSyncedAt: string | null = null
      try {
        let sync = typeof syncSetting?.value === "string" ? JSON.parse(syncSetting.value) : syncSetting?.value
        if (!sync && selectedAccountId) {
          const legacySetting = await prisma.platformSetting.findUnique({ where: { key: `meta_ads_insights_sync_${organizationId}` }, select: { value: true } }).catch(() => null)
          const legacy = typeof legacySetting?.value === "string" ? JSON.parse(legacySetting.value) : legacySetting?.value
          sync = legacy?.[selectedAccountId]
        }
        adsLastSyncedAt = sync?.fetchedAt ? String(sync.fetchedAt) : null
      } catch { /* the optional sync history must not make health checks fail */ }
      const reportingReady = granted.includes("ads_read") && scoped.accounts.length > 0
      const campaignManagementReady = reportingReady && ["ads_management", "business_management", "pages_manage_ads", "pages_show_list"].every(item => granted.includes(item))
      return NextResponse.json({
        ...base,
        connected: true,
        tokenValid: true,
        grantedPermissions: granted,
        missingPermissions: missing,
        adAccounts: scoped.accounts,
        reportingReady,
        campaignManagementReady,
        adsLastSyncedAt,
        message: scoped.accounts.length ? `${scoped.accounts.length} ad account(s) are accessible to this workspace.`
          : "Meta login works, but no ad account is available to this workspace. Check portfolio access and client account assignment.",
      }, { headers: { "Cache-Control": "no-store" } })
    } catch (error) {
      return NextResponse.json({
        ...base,
        connected: true,
        message: error instanceof Error ? error.message : "Meta rejected the saved authorization. Reconnect Meta.",
      }, { headers: { "Cache-Control": "no-store" } })
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not check Meta Ads access." }, { status: (error as { status?: number }).status || 400 })
  }
}
