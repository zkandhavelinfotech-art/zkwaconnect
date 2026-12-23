import { prisma } from "@/lib/db/prisma"
import { verifyPassword } from "@/lib/auth/password"
import { mysqlConnectionFailure, parseMysqlConnectionString, serverDatabaseSettings, testMysqlConnection } from "@/lib/db/mysql-connection"
import { isRealValue } from "@/lib/admin/env-file"
import { metaLoginConfig } from "@/lib/meta/config"

export type DeploymentStepStatus = {
  id: string
  number: number
  title: string
  description: string
  ok: boolean
  detail: string
  actionLabel?: string
  actionHref?: string
}

export type DeploymentChecklistResult = {
  score: number
  total: number
  ready: boolean
  checkedAt: string
  engine: "mysql" | "postgresql" | "other"
  steps: DeploymentStepStatus[]
  routesChecked?: { path: string; status: number; ok: boolean }[]
  credentialsRotatedAt?: string | null
}

function dbEngine(): "mysql" | "postgresql" | "other" {
  const url = (process.env.DATABASE_URL || "").trim().toLowerCase()
  if (url.startsWith("mysql:") || url.startsWith("mariadb:")) return "mysql"
  if (url.startsWith("postgres")) return "postgresql"
  return "other"
}

type GoogleClientProbe = "accepted" | "rejected" | "restricted" | "unknown" | "missing"

// A deliberately invalid authorization code verifies client authentication
// without granting user access. It cannot verify Console redirect registration.
async function probeGoogleClientPair(clientId: string, clientSecret: string, redirectUri: string): Promise<GoogleClientProbe> {
  if (!clientId || !clientSecret) return "missing"
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code: "zkwaconnect-readiness-probe-invalid-code",
        redirect_uri: redirectUri || "https://invalid.example/api/auth/callback/google", grant_type: "authorization_code" }),
      cache: "no-store", signal: AbortSignal.timeout(7000),
    })
    const body = await response.json().catch(() => ({})) as { error?: string }
    if (body.error === "invalid_client" || body.error === "deleted_client") return "rejected"
    if (body.error === "invalid_grant") return "accepted"
    if (body.error === "org_internal") return "restricted"
    return "unknown"
  } catch { return "unknown" }
}

export async function runDeploymentChecklist(options?: { probeLiveRoutes?: boolean }): Promise<DeploymentChecklistResult> {
  const engine = dbEngine()
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "")
  const publicHttps = /^https:\/\//i.test(appUrl) && !/localhost|127\.0\.0\.1/i.test(appUrl)

  // 1. Verify GoDaddy remote MySQL connectivity
  let mysqlOk = false
  let mysqlDetail = "DATABASE_URL / DB_HOST not configured for MySQL."
  const settings = serverDatabaseSettings()
  if (engine === "mysql" || (settings.host && settings.database && settings.user && settings.password)) {
    try {
      await testMysqlConnection(settings)
      await prisma.$queryRaw`SELECT 1`
      mysqlOk = true
      mysqlDetail = `Connected to MySQL host ${settings.host}:${settings.port} (${settings.database})`
    } catch (error) {
      const failure = mysqlConnectionFailure(error)
      mysqlDetail = failure.message
    }
  } else {
    try {
      await prisma.$queryRaw`SELECT 1`
      mysqlOk = false
      mysqlDetail = engine === "postgresql"
        ? "Connected to local PostgreSQL; switch DATABASE_URL to GoDaddy MySQL before GoDaddy deploy."
        : "Connected, but DATABASE_URL is not configured as mysql://."
    } catch (error) {
      mysqlDetail = error instanceof Error ? error.message : "Database ping failed."
    }
  }

  // Query DB-backed facts safely even if schema is not initialized yet
  let superAdminCount = 0
  let planCount = 0
  let weakAdminSeed = false
  let rotatedAt: string | null = null
  let metaConnectedCount = 0
  let wabaCount = 0
  let phoneCount = 0
  let apiKeyCount = 0

  try {
    const [admins, plans, rotationSetting, metaConns, wabas, phones, apiKeys] = await Promise.all([
      prisma.user.findMany({ where: { adminRole: "SUPER_ADMIN" }, select: { email: true, passwordHash: true } }),
      prisma.plan.count(),
      prisma.platformSetting.findUnique({ where: { key: "deployment_credentials_rotated_at" }, select: { value: true } }),
      prisma.metaConnection.count({ where: { status: "CONNECTED" } }),
      prisma.waba.count({ where: { status: "CONNECTED" } }),
      prisma.phoneNumber.count({ where: { status: "CONNECTED" } }),
      prisma.apiKey.count({ where: { revokedAt: null } }),
    ])
    superAdminCount = admins.length
    planCount = plans
    for (const admin of admins) {
      if (admin.passwordHash && (await verifyPassword("admin2026!", admin.passwordHash))) {
        weakAdminSeed = true
      }
    }
    rotatedAt = typeof rotationSetting?.value === "string" ? rotationSetting.value : null
    metaConnectedCount = metaConns
    wabaCount = wabas
    phoneCount = phones
    apiKeyCount = apiKeys
  } catch {
    // Schema may not be initialized yet (before /setup runs)
  }

  // 2. Rotate exposed database and OAuth credentials
  const sessionStrong = isRealValue(process.env.SESSION_SECRET) && (process.env.SESSION_SECRET || "").trim().length >= 32
  const encryptionStrong = isRealValue(process.env.ENCRYPTION_KEY) && (process.env.ENCRYPTION_KEY || "").trim().length >= 32
  const cronReal = isRealValue(process.env.CRON_SECRET)
  const setupTokenReal = isRealValue(process.env.INITIAL_SETUP_TOKEN) || isRealValue(process.env.SUPER_ADMIN_PASSWORD)
  let dbNotDefault = true
  try {
    const parsedDb = parseMysqlConnectionString(process.env.DATABASE_URL || "")
    if (/password|123456|admin|root/i.test(parsedDb.password || "")) dbNotDefault = false
  } catch { /* fallback if using DB_* */ }
  const credsOk = Boolean(sessionStrong && encryptionStrong && setupTokenReal && !weakAdminSeed && dbNotDefault)
  const missingCreds = [
    !sessionStrong && "SESSION_SECRET (32+ chars)",
    !encryptionStrong && "ENCRYPTION_KEY (32+ chars)",
    !setupTokenReal && "INITIAL_SETUP_TOKEN / SUPER_ADMIN_PASSWORD",
    !cronReal && "CRON_SECRET (recommended)",
    weakAdminSeed && "Default seed super-admin password still active",
    !dbNotDefault && "Weak MySQL password",
  ].filter(Boolean)

  // 3. Configure Google OAuth redirect URI
  const googleClientId = (process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").trim()
  const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim()
  const googleClientOk = /\.apps\.googleusercontent\.com$/.test(googleClientId) && isRealValue(googleClientId) && isRealValue(googleClientSecret)
  const googleRedirect = (process.env.GOOGLE_OAUTH_REDIRECT_URI || "").trim().replace(/^["']|["']$/g, "")
  const googleRedirectOk = /^https:\/\//i.test(googleRedirect) && !/localhost|127\.0\.0\.1/i.test(googleRedirect) && googleRedirect.endsWith("/api/auth/callback/google")
  const googleClientProbe = await probeGoogleClientPair(googleClientId, googleClientSecret, googleRedirect)
  const googleOk = googleClientOk && googleRedirectOk && googleClientProbe === "accepted"

  // 4. Configure Meta Embedded Signup configuration IDs
  const metaLogin = await metaLoginConfig()
  const metaBizOk = /^\d{5,30}$/.test((process.env.META_AGENCY_BUSINESS_ID || "").trim())
  const metaConfigId = (process.env.NEXT_PUBLIC_META_CONFIG_ID || "").trim()
  const metaSignupOk = metaLogin.ready && metaBizOk && metaLogin.embeddedSignupReady

  // 5. Configure Meta webhook callback and verify token
  const webhookTokenOk = isRealValue(process.env.META_VERIFY_TOKEN) && (process.env.META_VERIFY_TOKEN || "").trim().length >= 8
  const webhookSecretOk = isRealValue(process.env.META_APP_SECRET)
  const webhookOk = webhookTokenOk && webhookSecretOk

  // 6. Configure Cloudflare Turnstile
  const turnstileSiteOk = isRealValue(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || process.env.TURNSTILE_SITE_KEY)
  const turnstileSecretOk = isRealValue(process.env.TURNSTILE_SECRET_KEY)
  const turnstileOk = turnstileSiteOk && turnstileSecretOk

  // 7. Verify root-domain application and API routes
  let routesChecked: { path: string; status: number; ok: boolean }[] | undefined
  let routesOk = publicHttps
  if (options?.probeLiveRoutes && publicHttps) {
    const probePaths = ["/api/health", "/", "/marketing", "/privacy", "/terms", "/api/v1/openapi.json"]
    routesChecked = await Promise.all(
      probePaths.map(async routePath => {
        try {
          const res = await fetch(`${appUrl}${routePath}`, { cache: "no-store", redirect: "follow" })
          return { path: routePath, status: res.status, ok: res.ok }
        } catch {
          return { path: routePath, status: 0, ok: false }
        }
      }),
    )
    routesOk = publicHttps && routesChecked.every(item => item.ok)
  }

  // 8. Run initial SaaS setup and create Super Admin
  const setupOk = superAdminCount > 0 && planCount > 0

  // 9. Verify login, WhatsApp onboarding and API integration
  const onboardingIntegrationOk = setupOk && metaConnectedCount > 0 && (wabaCount > 0 || phoneCount > 0)

  const steps: DeploymentStepStatus[] = [
    {
      id: "mysql_connectivity",
      number: 1,
      title: "Verify GoDaddy remote MySQL connectivity",
      description: "Ensure live MySQL/MariaDB accepts connections using DATABASE_URL or DB_HOST/DB_USER/DB_PASSWORD before running migrations or setup.",
      ok: mysqlOk,
      detail: mysqlDetail,
      actionLabel: "Test DB Connection",
    },
    {
      id: "rotate_credentials",
      number: 2,
      title: "Rotate exposed database and OAuth credentials",
      description: "Verify SESSION_SECRET, ENCRYPTION_KEY, DATABASE_URL, Google/Meta secrets, and Super Admin password are rotated and free of template placeholders.",
      ok: credsOk && Boolean(rotatedAt || !weakAdminSeed),
      detail: missingCreds.length
        ? `Attention: ${missingCreds.join("; ")}`
        : rotatedAt
        ? `Verified & rotated on ${new Date(rotatedAt).toLocaleString("en-IN")}`
        : "Secrets are strong (confirm external DB/OAuth rotation below)",
      actionLabel: "Confirm Rotation",
    },
    {
      id: "google_oauth",
      number: 3,
      title: "Configure Google OAuth redirect URI",
      description: "Add this exact HTTPS callback under Google Cloud → APIs & Services → Credentials → OAuth 2.0 Client → Authorized redirect URIs. Publishing/verifying the consent screen does not register redirect URIs.",
      ok: googleOk,
      detail: googleOk
        ? `Google accepted this environment's client ID/secret pair. Complete a live sign-in with this callback: ${googleRedirect}`
        : !googleClientOk
        ? "Missing or malformed GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET"
        : !googleRedirectOk
        ? `GOOGLE_OAUTH_REDIRECT_URI must use this environment's HTTPS callback ending in /api/auth/callback/google (current: ${googleRedirect || "unset"})`
        : googleClientProbe === "rejected"
        ? "Google rejected this environment's client ID/secret pair. Use the ID and secret from the same active Web application client, then restart Node.js."
        : googleClientProbe === "restricted"
        ? "Google accepted the client pair but the OAuth project restricts access to an organization. Check audience and test-user settings."
        : googleClientProbe === "unknown"
        ? "Google client-pair probe could not complete. Check server network access and current OAuth client settings."
        : "Google OAuth client-pair status could not be verified. Check network access and OAuth client settings.",
      actionLabel: "Open Google Settings",
    },
    {
      id: "meta_embedded_signup",
      number: 4,
      title: "Configure Meta Embedded Signup configuration IDs",
      description: "Verify Meta credentials, a successful non-app-role customer OAuth test, the Tech Provider portfolio, and a WhatsApp-only Embedded Signup configuration.",
      ok: metaSignupOk,
      detail: metaSignupOk
        ? `App ${process.env.META_APP_ID} · WhatsApp Embedded Signup config ${metaConfigId}; customer OAuth access was operator-recorded.`
        : [
            ...metaLogin.missing,
            !metaBizOk && "META_AGENCY_BUSINESS_ID",
            !metaLogin.embeddedSignupReady && "NEXT_PUBLIC_META_CONFIG_ID (real WhatsApp-only config)",
          ].filter(Boolean).join(", ") || "Incomplete Meta config",
      actionLabel: "Meta App Setup",
      actionHref: "/admin/meta-setup",
    },
    {
      id: "meta_webhook",
      number: 5,
      title: "Configure Meta webhook callback and verify token",
      description: "Confirm META_VERIFY_TOKEN and META_APP_SECRET are set so Meta webhook verification and X-Hub-Signature-256 validation pass.",
      ok: webhookOk,
      detail: webhookOk
        ? `Callback ${appUrl || "https://zkwaconnect.in"}/api/webhooks/whatsapp · Verify token active`
        : [!webhookTokenOk && "META_VERIFY_TOKEN (8+ chars)", !webhookSecretOk && "META_APP_SECRET"].filter(Boolean).join(", "),
      actionLabel: "Test Webhook Challenge",
    },
    {
      id: "cloudflare_turnstile",
      number: 6,
      title: "Configure Cloudflare Turnstile",
      description: "Protect public /register and Google signup flows with NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY.",
      ok: turnstileOk,
      detail: turnstileOk
        ? "Site key and secret key configured"
        : [!turnstileSiteOk && "NEXT_PUBLIC_TURNSTILE_SITE_KEY", !turnstileSecretOk && "TURNSTILE_SECRET_KEY"].filter(Boolean).join(" & "),
    },
    {
      id: "root_domain_routes",
      number: 7,
      title: "Verify root-domain application and API routes",
      description: "Confirm APP_URL uses HTTPS root domain and health/marketing/legal/OpenAPI endpoints return HTTP 200.",
      ok: routesOk,
      detail: routesChecked
        ? `Probed ${routesChecked.filter(r => r.ok).length}/${routesChecked.length} live endpoints OK`
        : publicHttps
        ? `Root domain set to ${appUrl} (click Probe Live Routes to verify HTTP 200)`
        : `APP_URL must be an HTTPS root domain (current: ${appUrl || "unset"})`,
      actionLabel: "Probe Live Routes",
    },
    {
      id: "initial_setup_admin",
      number: 8,
      title: "Run initial SaaS setup and create Super Admin",
      description: "Ensure database tables, subscription plans, and at least one SUPER_ADMIN user exist.",
      ok: setupOk,
      detail: setupOk
        ? `${superAdminCount} Super Admin(s), ${planCount} plan(s) initialized`
        : "Initial /setup has not completed yet",
      actionHref: setupOk ? undefined : "/setup",
    },
    {
      id: "login_onboarding_api",
      number: 9,
      title: "Verify login, WhatsApp onboarding and API integration",
      description: "Verify Meta workspace connection, connected WABA/Phone Number, and API integration readiness.",
      ok: onboardingIntegrationOk,
      detail: onboardingIntegrationOk
        ? `${metaConnectedCount} Meta connection(s) · ${wabaCount} WABA(s) · ${phoneCount} phone(s) · ${apiKeyCount} active API key(s)`
        : `Pending: ${[
            metaConnectedCount === 0 && "Connect Facebook/Meta",
            wabaCount === 0 && phoneCount === 0 && "Activate a WABA & Phone Number",
          ].filter(Boolean).join(", ")}`,
      actionHref: "/onboarding",
    },
  ]

  const score = steps.filter(step => step.ok).length
  return {
    score,
    total: steps.length,
    ready: score === steps.length,
    checkedAt: new Date().toISOString(),
    engine,
    steps,
    routesChecked,
    credentialsRotatedAt: rotatedAt,
  }
}

/** Public-safe summary for /setup before Super Admin exists (never exposes secret values). */
export async function getPreSetupChecklistSummary() {
  const full = await runDeploymentChecklist({ probeLiveRoutes: false })
  return {
    score: full.score,
    total: full.total,
    engine: full.engine,
    steps: full.steps.map(({ id, number, title, ok }) => ({ id, number, title, ok })),
  }
}
