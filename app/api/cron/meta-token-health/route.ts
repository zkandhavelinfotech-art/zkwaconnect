import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { graphVersion, metaGraph, metaGraphAll } from "@/lib/meta/graph"
import { getMetaAccessTokenForPurpose, getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { scopesForCapabilities, type MetaCapability } from "@/lib/meta/scopes"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { getWorkspaceDefaultMetaAssets } from "@/lib/meta/workspace-default-assets"
import { workspaceBusinessId } from "@/lib/meta/workspace-assets"

export const runtime = "nodejs"
export const maxDuration = 180

const TOKEN_NOTICE_TYPE = "META_TOKEN_EXPIRY"
const PERMISSION_NOTICE_TYPE = "META_PERMISSION_REVOKED"
const WABA_SUBSCRIPTION_NOTICE_TYPE = "META_WABA_SUBSCRIPTION_MISSING"
const AD_ACCOUNT_NOTICE_TYPE = "META_AD_ACCOUNT_ACCESS"
const PAGE_ACCESS_NOTICE_TYPE = "META_PAGE_ACCESS"
const INSTAGRAM_HEALTH_NOTICE_TYPE = "META_INSTAGRAM_HEALTH"
const NOTICE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
const EXPIRY_WARNING_MS = 7 * 24 * 60 * 60 * 1000
const PURPOSE_CAPABILITIES: Record<string, MetaCapability[]> = {
  WHATSAPP: ["whatsapp"],
  META_ADS: ["ads"],
  META_SOCIAL: ["instagram", "pages"],
  META_COMMERCE: ["commerce"],
}

function capabilitiesForPurpose(purpose: string | null) {
  return purpose ? PURPOSE_CAPABILITIES[purpose] || [] : []
}

/** Daily reconciliation for saved Meta token expiry timestamps. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const startedAt = new Date()
  const runKey = "system_cron_meta_token_health"
  const initialRun = { status: "running", startedAt: startedAt.toISOString(), completedAt: null }
  await prisma.platformSetting.upsert({ where: { key: runKey }, create: { key: runKey, value: initialRun as any }, update: { value: initialRun as any } })

  const now = new Date()
  const horizon = new Date(now.getTime() + EXPIRY_WARNING_MS)
  const connections = await prisma.metaConnection.findMany({
    where: { status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: [{ lastValidatedAt: "asc" }, { updatedAt: "asc" }],
    take: 40,
    select: { id: true, organizationId: true, authorizationPurpose: true, accessTokenEncrypted: true, tokenExpiresAt: true },
  })

  let expired = 0
  let expiringSoon = 0
  let permissionChecks = 0
  let permissionFailures = 0
  let permissionRevoked = 0
  let wabasChecked = 0
  let wabasSkipped = 0
  let wabaSubscriptionMissing = 0
  let wabaFailures = 0
  let phonesSynced = 0
  let phonesMarkedDisconnected = 0
  let adAccountsChecked = 0
  let adAccountsSkipped = 0
  let adAccountAttention = 0
  let adAccountFailures = 0
  let pagesChecked = 0
  let pagesSkipped = 0
  let pageAttention = 0
  let pageFailures = 0
  let instagramChecked = 0
  let instagramSkipped = 0
  let instagramAttention = 0
  let instagramFailures = 0
  let notificationsCreated = 0
  const recentSince = new Date(now.getTime() - NOTICE_WINDOW_MS)
  const organizationIds = [...new Set(connections.map(connection => connection.organizationId))]
  const recent = organizationIds.length ? await prisma.notification.findMany({
    where: { organizationId: { in: organizationIds }, type: { in: [TOKEN_NOTICE_TYPE, PERMISSION_NOTICE_TYPE] }, createdAt: { gte: recentSince } },
    select: { organizationId: true, type: true, title: true, metadata: true },
  }) : []
  const notified = new Set(recent.flatMap(item => {
    const metadata = item.metadata as { connectionId?: unknown } | null
    return typeof metadata?.connectionId === "string" ? [`${item.organizationId}:${item.type}:${metadata.connectionId}`] : []
  }))

  for (let offset = 0; offset < connections.length; offset += 8) {
    await Promise.all(connections.slice(offset, offset + 8).map(async connection => {
    const isExpired = Boolean(connection.tokenExpiresAt && connection.tokenExpiresAt <= now)
    const isExpiringSoon = Boolean(connection.tokenExpiresAt && !isExpired && connection.tokenExpiresAt <= horizon)

    if (isExpired) {
      await prisma.metaConnection.updateMany({
        where: { id: connection.id, status: "CONNECTED", tokenExpiresAt: { lte: now } },
        data: { status: "ERROR" },
      })
      expired++
    } else if (isExpiringSoon) {
      expiringSoon++
    }

    if (isExpired || isExpiringSoon) {
      const title = isExpired ? "Meta connection expired" : "Meta connection expires soon"
      const notificationKey = `${connection.organizationId}:${TOKEN_NOTICE_TYPE}:${connection.id}`
      if (!notified.has(notificationKey)) {
        await prisma.notification.create({
          data: {
            organizationId: connection.organizationId,
            type: TOKEN_NOTICE_TYPE,
            title,
            message: isExpired
              ? `Your ${connection.authorizationPurpose || "Meta"} connection has reached its saved expiry time. Reconnect Meta to restore access.`
              : `Your ${connection.authorizationPurpose || "Meta"} connection is due to expire within 7 days. Reconnect before access is interrupted.`,
            metadata: { connectionId: connection.id, authorizationPurpose: connection.authorizationPurpose, expiresAt: connection.tokenExpiresAt?.toISOString() || null },
          },
        })
        notified.add(notificationKey)
        notificationsCreated++
      }
    }

    if (isExpired) return
    const capabilities = capabilitiesForPurpose(connection.authorizationPurpose)
    if (!capabilities.length || !connection.accessTokenEncrypted) return

    try {
      const token = decryptMetaToken(connection.accessTokenEncrypted)
      const permissions = await metaGraph<{ data?: Array<{ permission: string; status: string }> }>(
        "me/permissions?fields=permission,status&limit=200", token, { signal: AbortSignal.timeout(12_000) },
      )
      const grantedScopes = (permissions.data || []).filter(item => item.status === "granted").map(item => item.permission)
      const requiredScopes = scopesForCapabilities(capabilities).map(item => item.scope)
      const missing = requiredScopes.filter(scope => !grantedScopes.includes(scope))
      const saved = await prisma.metaConnection.updateMany({
        where: { id: connection.id, status: "CONNECTED", accessTokenEncrypted: connection.accessTokenEncrypted },
        data: { grantedScopes, lastValidatedAt: now, ...(missing.length ? { status: "ERROR" } : {}) },
      })
      if (!saved.count) return
      permissionChecks++
      if (!missing.length) return

      permissionRevoked++
      const notificationKey = `${connection.organizationId}:${PERMISSION_NOTICE_TYPE}:${connection.id}`
      if (notified.has(notificationKey)) return
      await prisma.notification.create({
        data: {
          organizationId: connection.organizationId,
          type: PERMISSION_NOTICE_TYPE,
          title: "Meta permissions need attention",
          message: `Your ${connection.authorizationPurpose || "Meta"} connection is missing required permissions (${missing.join(", ")}). Reconnect Meta and approve the requested access.`,
          metadata: { connectionId: connection.id, authorizationPurpose: connection.authorizationPurpose, missingScopes: missing },
        },
      })
      notified.add(notificationKey)
      notificationsCreated++
    } catch {
      permissionFailures++
    }
    }))
  }

  const wabas = await prisma.waba.findMany({
    where: { status: "CONNECTED" },
    orderBy: [{ lastSuccessfulSyncAt: "asc" }, { updatedAt: "asc" }],
    take: 30,
    select: { id: true, organizationId: true, wabaId: true, phoneNumbers: { select: { id: true, phoneNumberId: true, phoneNumber: true } } },
  })
  const appId = process.env.META_APP_ID?.trim()
  const wabaOrganizations = [...new Set(wabas.map(waba => waba.organizationId))]
  const recentWabaNotices = wabaOrganizations.length ? await prisma.notification.findMany({
    where: { organizationId: { in: wabaOrganizations }, type: WABA_SUBSCRIPTION_NOTICE_TYPE, createdAt: { gte: recentSince } },
    select: { organizationId: true, metadata: true },
  }) : []
  const notifiedWabas = new Set(recentWabaNotices.flatMap(item => {
    const metadata = item.metadata as { wabaId?: unknown } | null
    return typeof metadata?.wabaId === "string" ? [`${item.organizationId}:${metadata.wabaId}`] : []
  }))

  for (let offset = 0; offset < wabas.length; offset += 5) {
    await Promise.all(wabas.slice(offset, offset + 5).map(async waba => {
      try {
        const token = await getMetaAccessTokenForWaba(waba.organizationId, waba.wabaId)
        if (!token) { wabasSkipped++; return }
        const [subscribedApps, livePhones] = await Promise.all([
          metaGraph<{ data?: Array<{ id?: string; name?: string }> }>(`${waba.wabaId}/subscribed_apps`, token, { signal: AbortSignal.timeout(12_000) }),
          metaGraphAll<{ id: string; display_phone_number?: string; verified_name?: string; status?: string; code_verification_status?: string; quality_rating?: string }>(
            `${waba.wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,status,code_verification_status,quality_rating&limit=100`, token, 10,
          ),
        ])
        wabasChecked++
        const appSubscribed = Boolean(appId && (subscribedApps.data || []).some(app => app.id === appId))
        const liveIds = livePhones.map(phone => phone.id).filter(Boolean)
        for (const phone of livePhones) {
          if (!phone.id) continue
          const existing = waba.phoneNumbers.find(item => item.phoneNumberId === phone.id)
          if (!existing) continue
          const verified = phone.code_verification_status === "VERIFIED" || phone.status === "CONNECTED"
          const updated = await prisma.phoneNumber.updateMany({
            where: { id: existing.id, wabaId: waba.id },
            data: {
              phoneNumber: phone.display_phone_number || existing.phoneNumber,
              displayName: phone.verified_name || undefined,
              status: verified ? "CONNECTED" : "PENDING",
              verificationStatus: verified ? "VERIFIED" : phone.code_verification_status || undefined,
              qualityRating: phone.quality_rating || undefined,
            },
          })
          phonesSynced += updated.count
        }
        const removed = await prisma.phoneNumber.updateMany({
          where: { wabaId: waba.id, ...(liveIds.length ? { phoneNumberId: { notIn: liveIds } } : {}) },
          data: { status: "DISCONNECTED" },
        })
        phonesMarkedDisconnected += removed.count
        await prisma.waba.update({ where: { id: waba.id }, data: { lastSuccessfulSyncAt: now } })

        if (!appId || appSubscribed) return
        wabaSubscriptionMissing++
        const notificationKey = `${waba.organizationId}:${waba.wabaId}`
        if (notifiedWabas.has(notificationKey)) return
        await prisma.notification.create({
          data: {
            organizationId: waba.organizationId,
            type: WABA_SUBSCRIPTION_NOTICE_TYPE,
            title: "WhatsApp webhook subscription needs attention",
            message: `Meta reports that the configured app is not subscribed to WhatsApp account ${waba.wabaId}. Incoming messages and delivery updates may not arrive; review the WhatsApp connection settings.`,
            metadata: { wabaId: waba.wabaId, appId },
          },
        })
        notifiedWabas.add(notificationKey)
        notificationsCreated++
      } catch {
        wabaFailures++
      }
    }))
  }

  const adsConnections = await prisma.metaConnection.findMany({
    where: { status: "CONNECTED", authorizationPurpose: "META_ADS", accessTokenEncrypted: { not: null } },
    orderBy: [{ lastValidatedAt: "asc" }, { updatedAt: "asc" }],
    distinct: ["organizationId"],
    take: 30,
    select: { organizationId: true },
  })
  const adsOrganizationIds = adsConnections.map(item => item.organizationId)
  const recentAdsNotices = adsOrganizationIds.length ? await prisma.notification.findMany({
    where: { organizationId: { in: adsOrganizationIds }, type: AD_ACCOUNT_NOTICE_TYPE, createdAt: { gte: recentSince } },
    select: { organizationId: true, metadata: true },
  }) : []
  const notifiedAds = new Set(recentAdsNotices.flatMap(item => {
    const metadata = item.metadata as { adAccountId?: unknown } | null
    return typeof metadata?.adAccountId === "string" ? [`${item.organizationId}:${metadata.adAccountId}`] : []
  }))
  for (let offset = 0; offset < adsOrganizationIds.length; offset += 5) {
    await Promise.all(adsOrganizationIds.slice(offset, offset + 5).map(async organizationId => {
      try {
        const defaults = await getWorkspaceDefaultMetaAssets(organizationId)
        const token = await getMetaAccessTokenForPurpose(organizationId, "META_ADS")
        if (!defaults?.adAccountId || !token) { adAccountsSkipped++; return }
        const liveAccounts = await metaGraphAll<{ id: string; name?: string; account_status?: number; business?: { id?: string; name?: string } }>(
          "me/adaccounts?fields=id,name,account_status,business{id,name}&limit=100", token, 10,
        )
        const scoped = await getScopedAdAccounts(organizationId, liveAccounts, null)
        const selected = scoped.accounts.find(account => account.id === defaults.adAccountId || account.account_id === defaults.adAccountId.replace(/^act_/, ""))
        adAccountsChecked++
        const reason = !selected
          ? "The selected advertising account is no longer accessible to this workspace. Check the Meta portfolio assignment and reconnect if needed."
          : selected.account_status !== undefined && selected.account_status !== 1
            ? `The selected advertising account is not active in Meta (status ${selected.account_status}). Review its account standing in Meta before launching or editing campaigns.`
            : null
        if (!reason) return

        adAccountAttention++
        const notificationKey = `${organizationId}:${defaults.adAccountId}`
        if (notifiedAds.has(notificationKey)) return
        await prisma.notification.create({
          data: {
            organizationId,
            type: AD_ACCOUNT_NOTICE_TYPE,
            title: "Meta Ads account needs attention",
            message: reason,
            metadata: { adAccountId: defaults.adAccountId, accessible: Boolean(selected), accountStatus: selected?.account_status ?? null },
          },
        })
        notifiedAds.add(notificationKey)
        notificationsCreated++
      } catch {
        adAccountFailures++
      }
    }))
  }

  const socialConnections = await prisma.metaConnection.findMany({
    where: { status: "CONNECTED", authorizationPurpose: "META_SOCIAL", accessTokenEncrypted: { not: null } },
    orderBy: [{ lastValidatedAt: "asc" }, { updatedAt: "asc" }],
    distinct: ["organizationId"],
    take: 30,
    select: { organizationId: true },
  })
  const socialOrgIds = socialConnections.map(item => item.organizationId)
  const socialDefaults = await Promise.all(socialOrgIds.map(async organizationId => ({
    organizationId,
    defaults: await getWorkspaceDefaultMetaAssets(organizationId),
    businessId: await workspaceBusinessId(organizationId),
  })))
  const pageTargets = socialDefaults.filter(item => item.defaults?.pageId)
  const recentPageNotices = pageTargets.length ? await prisma.notification.findMany({
    where: { organizationId: { in: pageTargets.map(item => item.organizationId) }, type: PAGE_ACCESS_NOTICE_TYPE, createdAt: { gte: recentSince } },
    select: { organizationId: true, metadata: true },
  }) : []
  const notifiedPages = new Set(recentPageNotices.flatMap(item => {
    const metadata = item.metadata as { pageId?: unknown } | null
    return typeof metadata?.pageId === "string" ? [`${item.organizationId}:${metadata.pageId}`] : []
  }))
  for (let offset = 0; offset < pageTargets.length; offset += 5) {
    await Promise.all(pageTargets.slice(offset, offset + 5).map(async target => {
      const pageId = target.defaults!.pageId
      try {
        const token = await getMetaAccessTokenForPurpose(target.organizationId, "META_SOCIAL")
        if (!token) { pagesSkipped++; return }
        const pages = await metaGraphAll<{ id: string; name?: string; access_token?: string; instagram_business_account?: { id?: string; username?: string } }>(
          "me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100", token, 10,
        )
        const personalPage = pages.find(page => page.id === pageId)
        let portfolioAssigned = true
        if (target.businessId) {
          const [owned, clients] = await Promise.all([
            metaGraphAll<{ id: string }>(`${target.businessId}/owned_pages?fields=id&limit=100`, token, 10),
            metaGraphAll<{ id: string }>(`${target.businessId}/client_pages?fields=id&limit=100`, token, 10),
          ])
          portfolioAssigned = [...owned, ...clients].some(page => page.id === pageId)
        }
        const accessible = Boolean(personalPage && portfolioAssigned)
        let subscribed = false
        let subscriptionVerified = false
        if (accessible && personalPage?.access_token && process.env.META_APP_ID?.trim()) {
          const apps = await metaGraph<{ data?: Array<{ id?: string }> }>(`${pageId}/subscribed_apps`, personalPage.access_token, { signal: AbortSignal.timeout(12_000) })
          subscriptionVerified = true
          subscribed = Boolean((apps.data || []).some(app => app.id === process.env.META_APP_ID?.trim()))
        }
        if (accessible && process.env.META_APP_ID?.trim() && !subscriptionVerified) { pageFailures++; return }
        pagesChecked++
        const reason = !accessible
          ? "The selected Facebook Page is no longer accessible through this workspace's Meta account or selected Business Portfolio. Review its Meta asset assignment."
          : subscriptionVerified && !subscribed
            ? "The connected Facebook Page is not subscribed to the configured app. Page and linked Instagram message events may not arrive; review the Page connection."
            : null
        if (!reason) return
        pageAttention++
        const notificationKey = `${target.organizationId}:${pageId}`
        if (notifiedPages.has(notificationKey)) return
        await prisma.notification.create({
          data: {
            organizationId: target.organizationId,
            type: PAGE_ACCESS_NOTICE_TYPE,
            title: accessible ? "Meta Page subscription needs attention" : "Meta Page access needs attention",
            message: reason,
            metadata: { pageId, accessible, subscribed, instagramAccountId: personalPage?.instagram_business_account?.id || null },
          },
        })
        notifiedPages.add(notificationKey)
        notificationsCreated++
      } catch {
        pageFailures++
      }
    }))
  }

  const instagramAccounts = await prisma.instagramAccount.findMany({
    where: { status: "CONNECTED", pageTokenEncrypted: { not: "" } },
    orderBy: { updatedAt: "asc" },
    take: 30,
    select: { id: true, organizationId: true, pageId: true, igUserId: true, username: true, connectionType: true, pageTokenEncrypted: true },
  })
  const instagramOrgIds = [...new Set(instagramAccounts.map(account => account.organizationId))]
  const recentInstagramNotices = instagramOrgIds.length ? await prisma.notification.findMany({
    where: { organizationId: { in: instagramOrgIds }, type: INSTAGRAM_HEALTH_NOTICE_TYPE, createdAt: { gte: recentSince } },
    select: { organizationId: true, metadata: true },
  }) : []
  const notifiedInstagram = new Set(recentInstagramNotices.flatMap(item => {
    const metadata = item.metadata as { instagramAccountId?: unknown } | null
    return typeof metadata?.instagramAccountId === "string" ? [`${item.organizationId}:${metadata.instagramAccountId}`] : []
  }))
  const configuredAppId = process.env.META_APP_ID?.trim()
  for (let offset = 0; offset < instagramAccounts.length; offset += 5) {
    await Promise.all(instagramAccounts.slice(offset, offset + 5).map(async account => {
      try {
        if (!["INSTAGRAM_LOGIN", "FACEBOOK_LOGIN"].includes(account.connectionType)) { instagramSkipped++; return }
        const token = decryptMetaToken(account.pageTokenEncrypted)
        let profile: { id?: string; username?: string }
        let subscriptionVerified = false
        let subscribed = true
        if (account.connectionType === "INSTAGRAM_LOGIN") {
          const profileUrl = new URL(`https://graph.instagram.com/${graphVersion()}/${account.igUserId}`)
          profileUrl.searchParams.set("fields", "id,username")
          const profileResponse = await fetch(profileUrl, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) })
          profile = await profileResponse.json() as { id?: string; username?: string }
          if (!profileResponse.ok || !profile.id) throw new Error("Instagram account could not be verified")

          if (configuredAppId) {
            const subscriptionsUrl = new URL(`https://graph.instagram.com/${graphVersion()}/${account.igUserId}/subscribed_apps`)
            const subscriptionsResponse = await fetch(subscriptionsUrl, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(12_000) })
            const subscriptions = await subscriptionsResponse.json() as { data?: Array<{ id?: string }>; error?: unknown }
            if (!subscriptionsResponse.ok || subscriptions.error) throw new Error("Instagram app subscription could not be verified")
            subscriptionVerified = true
            subscribed = (subscriptions.data || []).some(app => app.id === configuredAppId)
          }
        } else {
          profile = await metaGraph<{ id?: string; username?: string }>(`${account.igUserId}?fields=id,username`, token, { signal: AbortSignal.timeout(12_000) })
          if (!profile.id) throw new Error("Instagram account could not be verified")
        }
        await prisma.instagramAccount.updateMany({ where: { id: account.id, pageTokenEncrypted: account.pageTokenEncrypted, status: "CONNECTED" }, data: { username: profile.username || account.username } })
        instagramChecked++
        const reason = profile.id !== account.igUserId
          ? "Meta returned a different Instagram account identity. Reconnect the intended professional account."
          : subscriptionVerified && !subscribed
            ? "Meta reports that the Instagram account is not subscribed to the configured app. Instagram message events may not arrive; review the Instagram connection."
            : null
        if (!reason) return

        instagramAttention++
        const notificationKey = `${account.organizationId}:${account.id}`
        if (notifiedInstagram.has(notificationKey)) return
        await prisma.notification.create({
          data: {
            organizationId: account.organizationId,
            type: INSTAGRAM_HEALTH_NOTICE_TYPE,
            title: "Instagram connection needs attention",
            message: reason,
            metadata: { instagramAccountId: account.id, igUserId: account.igUserId, connectionType: account.connectionType, subscriptionVerified, subscribed },
          },
        })
        notifiedInstagram.add(notificationKey)
        notificationsCreated++
      } catch {
        instagramFailures++
      }
    }))
  }

  const result = { ok: permissionFailures === 0 && wabaFailures === 0 && adAccountFailures === 0 && pageFailures === 0 && instagramFailures === 0, checked: connections.length, expired, expiringSoon, permissionChecks,
    permissionFailures, permissionRevoked, wabasChecked, wabasSkipped, wabaSubscriptionMissing, wabaFailures, phonesSynced, phonesMarkedDisconnected,
    adAccountsChecked, adAccountsSkipped, adAccountAttention, adAccountFailures, pagesChecked, pagesSkipped, pageAttention, pageFailures,
    instagramChecked, instagramSkipped, instagramAttention, instagramFailures,
    notificationsCreated, connectionBatchTruncated: connections.length === 40, wabaBatchTruncated: wabas.length === 30,
    adAccountBatchTruncated: adsOrganizationIds.length === 30, pageBatchTruncated: socialConnections.length === 30, instagramBatchTruncated: instagramAccounts.length === 30 }
  const completedAt = new Date()
  const runSummary = { status: result.ok ? "success" : "degraded", startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(), result }
  await prisma.platformSetting.upsert({ where: { key: runKey }, create: { key: runKey, value: runSummary as any }, update: { value: runSummary as any } })
  return NextResponse.json(result)
}
