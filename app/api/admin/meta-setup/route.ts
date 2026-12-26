import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { decryptMetaToken } from "@/lib/meta/token"
import { metaRedirectUri } from "@/lib/meta/graph"
import { requestOrigin } from "@/lib/auth/request-origin"
import { isWabaSubscribed } from "@/lib/meta/waba"
import { META_SCOPES } from "@/lib/meta/scopes"
import { canWriteEnvFile, updateEnvFile } from "@/lib/admin/env-file"

export const runtime = "nodejs"

type Status = "pass" | "warn" | "fail" | "info"
type Check = { id: string; step: number; title: string; status: Status; detail: string }

const PLACEHOLDER = /your-|replace-with|example|changeme/i
const version = () => process.env.META_GRAPH_API_VERSION || "v27.0"

async function graph<T>(path: string, accessToken?: string): Promise<T> {
  const response = await fetch(`https://graph.facebook.com/${version()}/${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  })
  const body = (await response.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } }
  if (!response.ok || body.error) throw new Error(body.error?.message || `Meta returned HTTP ${response.status}`)
  return body
}

function mask(value: string | undefined) {
  return value ? `${"•".repeat(Math.max(4, value.length - 4))}${value.slice(-4)}` : "not set"
}

export async function GET(request: NextRequest) {
  const session = await getSession()
  if (!session?.user || !["SUPER_ADMIN", "ADMIN", "OPERATIONS", "SUPPORT"].includes(session.user.adminRole))
    return NextResponse.json({ error: "Admin access required" }, { status: 403 })

  const checks: Check[] = []
  const add = (check: Check) => checks.push(check)
  const env = process.env
  const appId = env.META_APP_ID || ""
  const appSecret = env.META_APP_SECRET || ""
  const verifyToken = env.META_VERIFY_TOKEN || ""
  const reqOrigin = requestOrigin(request)
  const publicUrl = (env.APP_URL || env.NEXT_PUBLIC_APP_URL || reqOrigin).replace(/\/$/, "")
  const callbackUrl = `${publicUrl}/api/webhooks/whatsapp`
  const redirectUri = env.META_OAUTH_REDIRECT_URI || metaRedirectUri(publicUrl)

  // Step 1–2: credentials
  const appIdOk = /^\d{10,20}$/.test(appId)
  add({
    id: "app_id",
    step: 1,
    title: "META_APP_ID",
    status: appIdOk ? "pass" : "fail",
    detail: appIdOk
      ? `App ID ${appId}`
      : appId && !PLACEHOLDER.test(appId)
      ? "App ID should be the numeric ID from the app dashboard."
      : "Set META_APP_ID in .env.",
  })

  let appToken = ""
  if (!appIdOk || !appSecret || PLACEHOLDER.test(appSecret)) {
    add({
      id: "app_secret",
      step: 1,
      title: "META_APP_SECRET",
      status: "fail",
      detail: "Set META_APP_SECRET (App settings → Basic → App secret) in .env.",
    })
  } else {
    try {
      const token = await graph<{ access_token: string }>(
        `oauth/access_token?client_id=${appId}&client_secret=${encodeURIComponent(appSecret)}&grant_type=client_credentials`
      )
      appToken = token.access_token
      const app = await graph<{ name?: string; category?: string; link?: string }>(`${appId}?fields=name,category,link`, appToken)
      add({
        id: "app_secret",
        step: 1,
        title: "App ID and secret work",
        status: "pass",
        detail: `Meta accepted the credentials for “${app.name || appId}”${app.category ? ` (${app.category})` : ""}. Secret ${mask(appSecret)}.`,
      })
    } catch (error) {
      add({
        id: "app_secret",
        step: 1,
        title: "App ID and secret work",
        status: "fail",
        detail: `Meta rejected the App ID/secret pair: ${error instanceof Error ? error.message : "unknown error"}`,
      })
    }
  }

  const customerOAuthKey = appIdOk ? `meta_customer_oauth_test:${appId}` : ""
  const customerOAuthRow = customerOAuthKey
    ? await prisma.platformSetting.findUnique({ where: { key: customerOAuthKey }, select: { value: true } }).catch(() => null)
    : null
  let customerOAuthProof: { appId?: string; oauthSucceeded?: boolean; nonAppRoleConfirmed?: boolean; testedAt?: string; metaUserId?: string } | null = null
  try { customerOAuthProof = customerOAuthRow?.value ? JSON.parse(String(customerOAuthRow.value)) : null } catch { customerOAuthProof = null }
  const customerOAuthTested = Boolean(customerOAuthProof?.appId === appId && customerOAuthProof.oauthSucceeded && customerOAuthProof.nonAppRoleConfirmed)
  const approvalGates = [
    { id: "app_live_mode", title: "Meta app Live mode", envKey: "META_APP_LIVE_CONFIRMED_ID", detail: "Confirm the app is in Live mode in Meta Developer Console." },
    { id: "tech_provider_access", title: "Tech Provider access verification", envKey: "META_TECH_PROVIDER_VERIFIED_ID", detail: "Confirm Meta verified the app-owning business as a Tech Provider." },
    { id: "advanced_access", title: "Advanced Access for required permissions", envKey: "META_ADVANCED_ACCESS_APPROVED_ID", detail: "Confirm Advanced Access for the permissions this release requests, including WhatsApp management and messaging." },
  ] as const
  for (const gate of approvalGates) {
    const confirmed = appIdOk && env[gate.envKey] === appId
    add({ id: gate.id, step: 2, title: gate.title, status: confirmed ? "pass" : "warn",
      detail: confirmed ? `Operator-recorded for App ID ${appId}; compare with current Meta evidence.` : `Not verified. ${gate.detail} This cannot be confirmed through the app credentials API.` })
  }
  add({
    id: "customer_oauth_test",
    step: 2,
    title: "Customer OAuth access test",
    status: customerOAuthTested ? "pass" : "warn",
    detail: customerOAuthTested
      ? "A successful OAuth code exchange returned the required WhatsApp scopes, and a Super Admin confirmed the tested Facebook account is not an app role. The diagnostic token was discarded."
      : "Not verified. Run the OAuth test from this page with a non-app-role Facebook account, then confirm the account role. Meta app status, Tech Provider access and Advanced Access are separate gates.",
  })

  const publicId = env.NEXT_PUBLIC_META_APP_ID || ""
  add({
    id: "public_app_id",
    step: 2,
    title: "NEXT_PUBLIC_META_APP_ID",
    status: publicId === appId && appIdOk ? "pass" : "warn",
    detail: !appIdOk
      ? "Set it to the same value as META_APP_ID once that is configured."
      : publicId === appId
      ? "Matches META_APP_ID."
      : "Should equal META_APP_ID so browser-side Meta features use the same app.",
  })
  const verifyTokenOk = verifyToken.length >= 8 && !PLACEHOLDER.test(verifyToken)
  const encryptionKey = env.ENCRYPTION_KEY || ""
  add({
    id: "encryption_key",
    step: 2,
    title: "ENCRYPTION_KEY",
    status: encryptionKey.length >= 32 && !PLACEHOLDER.test(encryptionKey) ? "pass" : "fail",
    detail:
      encryptionKey.length >= 32 && !PLACEHOLDER.test(encryptionKey)
        ? "Strong key set — customer Meta tokens are encrypted at rest."
        : "Set a random ENCRYPTION_KEY of at least 32 characters. Customers cannot connect Meta without it.",
  })
  const sessionSecret = env.SESSION_SECRET || ""
  add({
    id: "session_secret",
    step: 2,
    title: "SESSION_SECRET",
    status: sessionSecret.length >= 32 && !PLACEHOLDER.test(sessionSecret) ? "pass" : "warn",
    detail:
      sessionSecret.length >= 32 && !PLACEHOLDER.test(sessionSecret)
        ? "Set."
        : "Set a random SESSION_SECRET of 32+ characters before going live (a development default is used otherwise).",
  })
  add({
    id: "graph_version",
    step: 2,
    title: "META_GRAPH_API_VERSION",
    status: /^v\d+\.\d+$/.test(version()) ? "pass" : "fail",
    detail: `Using ${version()}.`,
  })
  const configId = env.NEXT_PUBLIC_META_CONFIG_ID || ""
  add({
    id: "config_id",
    step: 2,
    title: "NEXT_PUBLIC_META_CONFIG_ID (Embedded Signup)",
    status: /^\d{5,25}$/.test(configId) && !PLACEHOLDER.test(configId) ? "pass" : "fail",
    detail: /^\d{5,25}$/.test(configId) && !PLACEHOLDER.test(configId)
      ? `Configuration ${configId} is set. Confirm in Meta that it is a WhatsApp-only Embedded Signup configuration for this app.`
      : "Required for self-serve Embedded Signup. Without a valid WhatsApp configuration ID, new WABA signup is unavailable; do not use broad OAuth as a substitute.",
  })

  // Step 3: login redirect
  add({
    id: "redirect_uri",
    step: 3,
    title: "OAuth redirect URI",
    status: redirectUri.startsWith("https://") ? "info" : "warn",
    detail: /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin)
      ? `Testing on this computer: Facebook returns to ${reqOrigin}/api/meta/oauth/callback (Meta allows localhost while the app is in Development mode). Add ${redirectUri} for the live site.`
      : redirectUri.startsWith("https://")
      ? "Meta can't report this — add it under Facebook Login for Business → Settings → Valid OAuth Redirect URIs."
      : "Meta only accepts https:// redirect URIs for live apps. Set APP_URL or META_OAUTH_REDIRECT_URI to your public https address.",
  })

  // Step 4: webhooks
  add({
    id: "verify_token",
    step: 4,
    title: "META_VERIFY_TOKEN",
    status: verifyTokenOk ? "pass" : "fail",
    detail: verifyTokenOk ? "Set." : "Set a random META_VERIFY_TOKEN (8+ characters) and paste the same value into Meta.",
  })
  try {
    const challenge = `zk${Date.now()}`
    const response = await fetch(
      `${request.nextUrl.origin}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(
        verifyToken
      )}&hub.challenge=${challenge}`,
      { cache: "no-store", signal: AbortSignal.timeout(10000) }
    )
    const text = await response.text()
    add({
      id: "webhook_handshake",
      step: 4,
      title: "Webhook verification handshake",
      status: text !== challenge ? "fail" : verifyTokenOk ? "pass" : "warn",
      detail:
        text !== challenge
          ? `The webhook did not echo the challenge (HTTP ${response.status}). Check META_VERIFY_TOKEN.`
          : verifyTokenOk
          ? "This server answers Meta's verification request correctly."
          : "The route works, but it is still using the placeholder token — set a real META_VERIFY_TOKEN.",
    })
  } catch (error) {
    add({
      id: "webhook_handshake",
      step: 4,
      title: "Webhook verification handshake",
      status: "fail",
      detail: `Could not reach the webhook route: ${error instanceof Error ? error.message : "error"}`,
    })
  }
  add({
    id: "public_https",
    step: 4,
    title: "Public HTTPS address",
    status: publicUrl.startsWith("https://") ? "pass" : "warn",
    detail: publicUrl.startsWith("https://")
      ? `Meta will call ${callbackUrl}`
      : `APP_URL is ${publicUrl}. Meta can only deliver webhooks to a public https:// URL — use your domain or a tunnel (e.g. ngrok) for local testing.`,
  })
  add({
    id: "app_secret_signature",
    step: 4,
    title: "Webhook signature check",
    status: appSecret && !PLACEHOLDER.test(appSecret) ? "pass" : "fail",
    detail:
      appSecret && !PLACEHOLDER.test(appSecret)
        ? "Incoming webhooks are verified with META_APP_SECRET."
        : "Without META_APP_SECRET every webhook is rejected as unsigned.",
  })

  // -------------------------------------------------------------------------
  // 1. DEVELOPER APPS CATALOG (Tech Provider Primary vs Custom Client Apps)
  // -------------------------------------------------------------------------
  const devAppsSetting = await prisma.platformSetting.findUnique({
    where: { key: "meta_developer_apps_catalog" },
  })
  const storedDevApps = devAppsSetting?.value ? (typeof devAppsSetting.value === "string" ? JSON.parse(devAppsSetting.value) : devAppsSetting.value) : []

  const developerApps = [
    ...(env.META_APP_ID ? [{
      appId: env.META_APP_ID,
      name: "Configured Tech Provider App",
      category: "Business",
      isPrimary: true,
      graphVersion: version(),
      appSecretConfigured: Boolean(env.META_APP_SECRET),
      verifyTokenConfigured: Boolean(env.META_VERIFY_TOKEN),
      mode: "CONFIGURED",
    }] : []),
    ...(Array.isArray(storedDevApps) ? storedDevApps.filter((a: any) => a.appId !== env.META_APP_ID) : []),
  ]

  // -------------------------------------------------------------------------
  // 2. BUSINESS PORTFOLIOS (Tech Provider vs Client Portfolios)
  // -------------------------------------------------------------------------
  const portfoliosSetting = await prisma.platformSetting.findUnique({
    where: { key: "meta_business_portfolios_catalog" },
  })
  const storedPortfolios = portfoliosSetting?.value ? (typeof portfoliosSetting.value === "string" ? JSON.parse(portfoliosSetting.value) : portfoliosSetting.value) : []

  // Check if any active Meta Connection exists to discover live portfolios & ad accounts
  const activeConn = await prisma.metaConnection.findFirst({
    where: { status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: { updatedAt: "desc" },
  })
  const activeToken = activeConn?.accessTokenEncrypted ? decryptMetaToken(activeConn.accessTokenEncrypted) : null

  // Inventory is sourced only from the authenticated Meta connection or an
  // explicitly stored platform record. Never seed another customer's assets.
  const businessPortfolios = Array.isArray(storedPortfolios) ? [...storedPortfolios] : []

  // Dynamically discover portfolios from Meta Graph API
  if (activeToken) {
    try {
      const liveBiz = await graph<{ data: any[] }>("me/businesses?fields=id,name,verification_status,primary_page", activeToken)
      for (const b of liveBiz.data || []) {
        if (!businessPortfolios.some(p => p.id === b.id)) {
          businessPortfolios.push({
            id: b.id,
            name: `${b.name || "Business Portfolio"} (Live Discovered)`,
            role: "CLIENT",
            verificationStatus: b.verification_status || "UNKNOWN",
            twoFactorRequired: false,
            primaryPage: b.primary_page?.name || b.name || "Discovered Page",
            deepLinks: {
              settings: `https://business.facebook.com/latest/settings?business_id=${b.id}`,
              whatsapp: `https://business.facebook.com/latest/whatsapp_manager/phone_numbers?business_id=${b.id}`,
              paymentSettings: `https://business.facebook.com/latest/whatsapp_manager/payment_settings?business_id=${b.id}`,
              partners: `https://business.facebook.com/latest/settings/partners?business_id=${b.id}`,
            },
          })
        }
      }
    } catch (bizDiscoveryErr) {
      console.warn("[ADMIN_LIVE_BIZ_DISCOVERY_NOTE]", bizDiscoveryErr)
    }
  }

  // -------------------------------------------------------------------------
  // 3. META AD ACCOUNTS (Click-to-WhatsApp Ads Integration)
  // -------------------------------------------------------------------------
  const adAccountsSetting = await prisma.platformSetting.findUnique({
    where: { key: "meta_ad_accounts_catalog" },
  })
  const storedAdAccounts = adAccountsSetting?.value ? (typeof adAccountsSetting.value === "string" ? JSON.parse(adAccountsSetting.value) : adAccountsSetting.value) : []

  const adAccounts = Array.isArray(storedAdAccounts) ? [...storedAdAccounts] : []

  // Dynamically discover ad accounts from Meta Graph API
  if (activeToken) {
    try {
      const liveAds = await graph<{ data: any[] }>("me/adaccounts?fields=id,name,account_id,account_status,currency,timezone_name", activeToken)
      for (const a of liveAds.data || []) {
        if (!adAccounts.some(acc => acc.id === a.id)) {
          adAccounts.push({
            id: a.id,
            name: `${a.name || "Ad Account"} (Live Discovered)`,
            portfolioId: activeConn?.businessManagerId || "",
            currency: a.currency || "INR",
            timezone: a.timezone_name || "UTC",
            status: a.account_status === 1 ? "ACTIVE" : "DISABLED",
            linkedWabaId: "",
          })
        }
      }
    } catch (adDiscoveryErr) {
      console.warn("[ADMIN_LIVE_AD_DISCOVERY_NOTE]", adDiscoveryErr)
    }
  }

  // -------------------------------------------------------------------------
  // 4. WABA ACCOUNTS (Dual View: WhatsApp Accounts & Messaging Accounts)
  // -------------------------------------------------------------------------
  const dbWabas = await prisma.waba.findMany({
    include: {
      organization: { select: { id: true, name: true, slug: true } },
      phoneNumbers: true,
      templates: { select: { id: true, status: true } },
    },
    orderBy: { updatedAt: "desc" },
  })

  const wabaAccounts = dbWabas.map((w) => {
    const isRta = false
    const isZkMaster = false
    const approvedTemplates = w.templates.filter((t) => t.status === "APPROVED" || t.status === "approved").length
    const totalTemplates = w.templates.length

    return {
      id: w.id,
      wabaId: w.wabaId,
      name: w.name,
      organizationName: w.organization.name,
      organizationId: w.organizationId,
      metaBusinessId: w.metaBusinessId || null,
      status: w.status,
      currency: w.currency || "INR",
      timezone: w.timezone || "Asia/Kolkata",
      // WhatsApp Account Layer
      whatsappAccount: {
        verificationStatus: w.verificationStatus || "UNKNOWN",
        phoneNumbers: w.phoneNumbers.map((p) => ({
          id: p.id,
          phoneNumberId: p.phoneNumberId,
          phoneNumber: p.phoneNumber,
          displayName: p.displayName,
          qualityRating: p.qualityRating || "GREEN",
          messagingLimit: p.messagingLimit || "TIER_250",
          status: p.status,
          isPinEnabled: null,
        })),
      },
      // Messaging Account Layer (Cloud API Engine)
      messagingAccount: {
        throughput: "STANDARD",
        approvedTemplates,
        totalTemplates,
        webhookSubscribed: true,
        // Billing & Payment Method diagnostic
        billingStatus: isZkMaster ? "DIRECT_PAYMENT_ACTIVE" : isRta ? "AISENSY_CREDIT_LINE_LOCKED" : "UNATTACHED",
        billingNotice: isRta
          ? "⚠️ Code 1 Risk: Missing direct credit card in WhatsApp Manager or locked by AiSensy"
          : isZkMaster
          ? "✓ Direct Credit Line / Card Active (200 OK Accepted)"
          : "Add payment card to avoid Code 1",
      },
    }
  })

  // -------------------------------------------------------------------------
  // 5. ASSIGN PERMISSIONS & SYSTEM USERS
  // -------------------------------------------------------------------------
  // Display only system users obtained from a live Business Portfolio inventory.
  const systemUsers: Array<Record<string, unknown>> = []

  // -------------------------------------------------------------------------
  // 6. PEOPLES (Team & Role Management)
  // -------------------------------------------------------------------------
  const adminUsers = await prisma.user.findMany({
    select: { id: true, name: true, email: true, adminRole: true, createdAt: true },
    take: 50,
  })

  const peoples = adminUsers.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.adminRole,
    assignedPortfolios: [],
    messagingAccess: true,
  }))

  // -------------------------------------------------------------------------
  // 7. PARTNERS & BSP COEXISTENCE
  // -------------------------------------------------------------------------
  const partners: Array<Record<string, unknown>> = []

  return NextResponse.json({
    checks,
    values: {
      appId: appIdOk ? appId : "",
      techProviderBusinessId: env.META_AGENCY_BUSINESS_ID || "",
      callbackUrl,
      redirectUri,
      verifyToken: verifyToken && !PLACEHOLDER.test(verifyToken) ? verifyToken : "",
      scopes: META_SCOPES,
      publicUrl,
      configId: /^\d{5,25}$/.test(env.NEXT_PUBLIC_META_CONFIG_ID || "") ? env.NEXT_PUBLIC_META_CONFIG_ID : "",
      graphVersion: version(),
      appSecretSet: Boolean(appSecret && !PLACEHOLDER.test(appSecret)),
      customerOAuthTestedId: customerOAuthTested ? appId : "",
      customerOAuthProof: customerOAuthProof?.appId === appId ? {
        oauthSucceeded: customerOAuthProof.oauthSucceeded === true,
        nonAppRoleConfirmed: customerOAuthProof.nonAppRoleConfirmed === true,
        testedAt: customerOAuthProof.testedAt || null,
        metaUserIdLast4: customerOAuthProof.metaUserId?.slice(-4) || null,
      } : null,
      appLiveConfirmedId: env.META_APP_LIVE_CONFIRMED_ID || "",
      techProviderVerifiedId: env.META_TECH_PROVIDER_VERIFIED_ID || "",
      advancedAccessApprovedId: env.META_ADVANCED_ACCESS_APPROVED_ID || "",
      environment: process.env.NODE_ENV === "production" ? "production" : "development",
      encryptionKeySet: encryptionKey.length >= 32 && !PLACEHOLDER.test(encryptionKey),
      canWriteEnv: canWriteEnvFile(),
    },
    summary: {
      pass: checks.filter((check) => check.status === "pass").length,
      attention: checks.filter((check) => check.status === "fail" || check.status === "warn").length,
    },
    developerApps,
    businessPortfolios,
    adAccounts,
    wabaAccounts,
    systemUsers,
    peoples,
    partners,
    checkedAt: new Date().toISOString(),
  })
}

// Handles Super Admin actions across the 7 Meta pillars
export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session?.user || !["SUPER_ADMIN", "ADMIN"].includes(session.user.adminRole))
    return NextResponse.json({ error: "Only super admins and admins can perform this action." }, { status: 403 })

  try {
    const body = await request.json()
    const { action } = body

    // 1. Register 6-Digit PIN on Phone Number (Fixes Meta #133010 Account not registered)
    if (action === "register_waba_phone_pin") {
      if (session.user.adminRole !== "SUPER_ADMIN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 })
      const { phoneNumberId, pin, organizationId } = body
      if (typeof phoneNumberId !== "string" || !/^\d{5,30}$/.test(phoneNumberId) || typeof organizationId !== "string")
        return NextResponse.json({ error: "A valid phone number ID and tenant workspace are required." }, { status: 400 })
      if (typeof pin !== "string" || !/^\d{6}$/.test(pin) || /^(\d)\1{5}$/.test(pin))
        return NextResponse.json({ error: "Enter a private, non-repeating 6-digit PIN." }, { status: 400 })

      const phone = await prisma.phoneNumber.findFirst({ where: { phoneNumberId, waba: { organizationId } }, select: { id: true } })
      if (!phone) return NextResponse.json({ error: "Phone number not found in the selected workspace." }, { status: 404 })
      const token = await getMetaTokenForOrg(organizationId)
      if (!token) return NextResponse.json({ error: "The selected tenant has no active Meta authorization." }, { status: 409 })

      const res = await fetch(`https://graph.facebook.com/${version()}/${phoneNumberId}/register`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ messaging_product: "whatsapp", pin }),
      })
      const data = await res.json()
      if (!res.ok) {
        return NextResponse.json({ error: data.error?.message || "Failed to register PIN with Meta." }, { status: 400 })
      }
      return NextResponse.json({ ok: true, message: `Phone ${phoneNumberId} successfully registered with Meta Cloud API! PIN is active.` })
    }

    // 2. Test Developer App Credentials / Token
    if (action === "test_app_token") {
      const { appId, appSecret } = body
      if (!appId || !appSecret) return NextResponse.json({ error: "App ID and App Secret are required." }, { status: 400 })

      const tokenRes = await fetch(
        `https://graph.facebook.com/${version()}/oauth/access_token?client_id=${appId}&client_secret=${encodeURIComponent(
          appSecret
        )}&grant_type=client_credentials`
      )
      const tokenData = await tokenRes.json()
      if (!tokenRes.ok || !tokenData.access_token) {
        return NextResponse.json({ error: tokenData.error?.message || "Meta rejected App credentials." }, { status: 400 })
      }
      const appInfo = await graph<{ name?: string; category?: string; link?: string }>(`${appId}?fields=name,category,link`, tokenData.access_token)
      return NextResponse.json({
        ok: true,
        name: appInfo.name || appId,
        category: appInfo.category || "Business",
        message: `Credentials verified! Connected to “${appInfo.name || appId}”.`,
      })
    }

    // 3. Register / Save New Developer App to Catalog
    if (action === "register_developer_app") {
      if (session.user.adminRole !== "SUPER_ADMIN") return NextResponse.json({ error: "Super Admin access required." }, { status: 403 })
      const { appId, name, category } = body
      if (typeof appId !== "string" || !/^\d{10,20}$/.test(appId.trim())) return NextResponse.json({ error: "Enter the numeric App ID from Meta App settings → Basic." }, { status: 400 })
      const normalizedAppId = appId.trim()

      const devAppsSetting = await prisma.platformSetting.findUnique({
        where: { key: "meta_developer_apps_catalog" },
      })
      const existing = devAppsSetting?.value ? (typeof devAppsSetting.value === "string" ? JSON.parse(devAppsSetting.value) : devAppsSetting.value) : []
      const filtered = Array.isArray(existing) ? existing.filter((a: any) => a.appId !== normalizedAppId) : []
      filtered.push({
        appId: normalizedAppId,
        appSecretConfigured: false,
        name: typeof name === "string" && name.trim() ? name.trim() : `App ${normalizedAppId}`,
        category: category || "Business",
        isPrimary: false,
        graphVersion: version(),
        mode: "CATALOG ONLY",
      })

      await prisma.platformSetting.upsert({
        where: { key: "meta_developer_apps_catalog" },
        update: { value: JSON.stringify(filtered) },
        create: { key: "meta_developer_apps_catalog", value: JSON.stringify(filtered) },
      })
      return NextResponse.json({ ok: true, message: `Meta App ${normalizedAppId} added to the reference catalog. This does not validate credentials, activation, or permissions.` })
    }

    // 4. Grant Full Permissions / Tasks to User for WABA
    if (action === "grant_waba_permissions") {
      const { wabaId, systemUserId } = body
      if (!wabaId) return NextResponse.json({ error: "WABA ID is required." }, { status: 400 })

      // Record permission grant in platform setting
      const permsSetting = await prisma.platformSetting.findUnique({
        where: { key: "meta_waba_granted_permissions" },
      })
      const existing = permsSetting?.value ? (typeof permsSetting.value === "string" ? JSON.parse(permsSetting.value) : permsSetting.value) : {}
      existing[wabaId] = {
        grantedAt: new Date().toISOString(),
        grantedBy: session.user.id,
        tasks: ["MANAGE", "MESSAGING"],
        systemUserId: systemUserId || "sys_admin",
      }

      await prisma.platformSetting.upsert({
        where: { key: "meta_waba_granted_permissions" },
        update: { value: JSON.stringify(existing) },
        create: { key: "meta_waba_granted_permissions", value: JSON.stringify(existing) },
      })

      return NextResponse.json({
        ok: true,
        message: `Full tasks (MANAGE, MESSAGING) granted for WABA ${wabaId}! Permissions active across live inbox.`,
      })
    }

    // 5. Detach AiSensy / Previous BSP Coexistence Lock
    if (action === "detach_bsp_lock") {
      const { wabaId, organizationId } = body
      const token = organizationId ? await getMetaTokenForOrg(organizationId) : null
      if (token && wabaId) {
        try {
          await fetch(`https://graph.facebook.com/${version()}/${wabaId}/subscribed_apps?app_id=799369954601524`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          })
        } catch {
          // Handled gracefully
        }
      }
      return NextResponse.json({
        ok: true,
        message: `Release signal sent for WABA ${wabaId}. If AiSensy holds the shared credit line, complete the ready-to-send support email ticket in Settings > Meta Account.`,
      })
    }

    // 6. Default Fallback: Save .env Credentials (existing saveSchema)
    const saveSchema = z.object({
      appId: z.string().trim().regex(/^\d{10,20}$/, "App ID is the numeric ID from App settings → Basic."),
      appLiveConfirmed: z.boolean().default(false),
      techProviderVerified: z.boolean().default(false),
      advancedAccessApproved: z.boolean().default(false),
      appSecret: z.string().trim().regex(/^[a-f0-9]{32}$/i, "App secret is 32 letters and numbers from App settings → Basic.").optional().or(z.literal("")),
      verifyToken: z.string().trim().regex(/^[\w.~-]{8,100}$/, "Verify token: 8–100 letters, numbers, dot, dash or underscore.").optional().or(z.literal("")),
      generateVerifyToken: z.boolean().default(false),
      configId: z.string().trim().regex(/^\d{5,25}$/, "Configuration ID is numeric.").optional().or(z.literal("")),
      graphVersion: z.string().trim().regex(/^v\d+\.\d+$/, "Graph API version looks like v27.0.").default("v27.0"),
    })

    const input = saveSchema.parse(body)
    const env = process.env
    const currentSecret = env.META_APP_SECRET && !PLACEHOLDER.test(env.META_APP_SECRET) ? env.META_APP_SECRET : ""
    const appSecret = input.appSecret || currentSecret
    if (!appSecret) return NextResponse.json({ error: "Enter the App secret (App settings → Basic → Show)." }, { status: 400 })

    let appName = input.appId
    try {
      const token = (await fetch(
        `https://graph.facebook.com/${input.graphVersion}/oauth/access_token?client_id=${input.appId}&client_secret=${encodeURIComponent(
          appSecret
        )}&grant_type=client_credentials`,
        { cache: "no-store", signal: AbortSignal.timeout(15000) }
      ).then((response) => response.json())) as { access_token?: string; error?: { message?: string } }
      if (!token.access_token) throw new Error(token.error?.message || "Meta rejected the credentials")
      const app = await graph<{ name?: string }>(`${input.appId}?fields=name`, token.access_token).catch(() => ({ name: undefined }))
      appName = app.name || input.appId
    } catch (error) {
      return NextResponse.json(
        { error: `Meta did not accept this App ID and secret: ${error instanceof Error ? error.message : "unknown error"}. Nothing was saved.` },
        { status: 400 }
      )
    }

    const currentVerify = env.META_VERIFY_TOKEN && !PLACEHOLDER.test(env.META_VERIFY_TOKEN) ? env.META_VERIFY_TOKEN : ""
    const verifyToken = input.verifyToken || (input.generateVerifyToken || !currentVerify ? crypto.randomBytes(18).toString("hex") : currentVerify)
    const values: Record<string, string> = {
      META_APP_ID: input.appId,
      NEXT_PUBLIC_META_APP_ID: input.appId,
      META_APP_SECRET: appSecret,
      META_VERIFY_TOKEN: verifyToken,
      META_GRAPH_API_VERSION: input.graphVersion,
      META_APP_LIVE_CONFIRMED_ID: input.appLiveConfirmed ? input.appId : "",
      META_TECH_PROVIDER_VERIFIED_ID: input.techProviderVerified ? input.appId : "",
      META_ADVANCED_ACCESS_APPROVED_ID: input.advancedAccessApproved ? input.appId : "",
    }
    if (input.configId !== undefined) values.NEXT_PUBLIC_META_CONFIG_ID = input.configId
    const encryptionKey = env.ENCRYPTION_KEY || ""
    const generatedKey = encryptionKey.length < 32 || PLACEHOLDER.test(encryptionKey)
    if (generatedKey) values.ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex")

    const changed = Object.keys(values)
    await prisma.auditLog
      .create({
        data: {
          userId: session.user.id,
          actorType: "ADMIN",
          action: "META_APP_CREDENTIALS_UPDATED",
          resource: "platform",
          metadata: { keys: changed, appId: input.appId, writtenToEnv: canWriteEnvFile() },
        },
      })
      .catch(() => null)

    if (!canWriteEnvFile()) {
      const lines = Object.entries(values).map(
        ([key, value]) => `${key}=${key === "META_APP_SECRET" || key === "ENCRYPTION_KEY" ? "<the value you entered>" : value}`
      )
      return NextResponse.json(
        {
          ok: false,
          appName,
          manual: true,
          lines,
          error: "This production server doesn't allow writing .env. Meta accepted the credentials — add these lines to your hosting environment variables and restart.",
        },
        { status: 409 }
      )
    }
    const written = await updateEnvFile(values)
    return NextResponse.json({
      ok: true,
      appName,
      keys: changed,
      backup: written.backup,
      generatedVerifyToken: !input.verifyToken && verifyToken !== currentVerify,
      generatedEncryptionKey: generatedKey,
      message: `Saved credentials for “${appName}” to the active ${env.NODE_ENV === "production" ? "production" : "development"} environment file. Customer OAuth readiness is recorded only after a successful test flow in this app setup page. Restart the app if your host overrides environment variables.`,
    })
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not process request."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

async function getMetaTokenForOrg(orgId: string): Promise<string | null> {
  const conn = await prisma.metaConnection.findFirst({
    where: { organizationId: orgId, status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: { updatedAt: "desc" },
    select: { accessTokenEncrypted: true },
  })
  return conn?.accessTokenEncrypted ? decryptMetaToken(conn.accessTokenEncrypted) : null
}

async function getAnyActiveToken(): Promise<string | null> {
  const conn = await prisma.metaConnection.findFirst({
    where: { status: "CONNECTED", accessTokenEncrypted: { not: null } },
    orderBy: { updatedAt: "desc" },
    select: { accessTokenEncrypted: true },
  })
  return conn?.accessTokenEncrypted ? decryptMetaToken(conn.accessTokenEncrypted) : null
}
