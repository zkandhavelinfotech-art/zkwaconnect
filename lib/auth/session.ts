import crypto             from "node:crypto"
import { featureForApi } from "@/lib/billing/features"
import { effectivePlan, lockedError } from "@/lib/billing/plans"
import { cookies, headers } from "next/headers"
import { apiPermission, PermissionError } from "@/lib/auth/permissions"
import { allowsIp, clientIp } from "@/lib/auth/ip-allowlist"
import { prisma }         from "@/lib/db/prisma"

const COOKIE  = "zkwaconnect_session"
// The project workspace the user picked on the Projects page. Everything that uses the first membership follows it.
export const WORKSPACE_COOKIE = "zkwaconnect_workspace"
const MAX_AGE = 60 * 60 * 24 * 30   // 30 days

async function cookieDomain() {
  const reqHeaders = await headers()
  const host = (reqHeaders.get("x-forwarded-host") || reqHeaders.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .split(":")[0]
  const configured = process.env.COOKIE_DOMAIN?.trim()
  if (configured) {
    const cookieHost = configured.replace(/^\./, "").toLowerCase()
    // A cookie domain is valid only for the current host or one of its parent
    // domains. For a custom-domain tenant, fall back to a host-only cookie.
    if (host === cookieHost || host.endsWith(`.${cookieHost}`)) return configured
    return undefined
  }
  return process.env.NODE_ENV === "production" && (host === "zkwaconnect.in" || host.endsWith(".zkwaconnect.in"))
    ? ".zkwaconnect.in"
    : undefined
}

function hashToken(token: string) {
  return crypto.createHash("sha256")
    .update(token + (process.env.SESSION_SECRET ?? "dev-secret"))
    .digest("hex")
}

// Used only to identify the current session when a user manages their own devices.
// The raw cookie value never leaves this module.
export async function currentSessionTokenHash() {
  const token = (await cookies()).get(COOKIE)?.value
  return token ? hashToken(token) : null
}

export async function createSession(userId: string) {
  const token     = crypto.randomBytes(32).toString("hex")
  const tokenHash = hashToken(token)
  const expiresAt = new Date(Date.now() + MAX_AGE * 1000)

  await prisma.session.create({ data: { userId, tokenHash, expiresAt } })

  const jar = await cookies()
  const domain = await cookieDomain()

  jar.set(COOKIE, token, {
    httpOnly:  true,
    secure:    process.env.NODE_ENV === "production",
    sameSite:  "lax",
    maxAge:    MAX_AGE,
    path:      "/",
    ...(domain ? { domain } : {}),
  })
}

export async function getSession() {
  const jar   = await cookies()
  const token = jar.get(COOKIE)?.value
  if (!token) return null

  const tokenHash = hashToken(token)
  const session   = await prisma.session.findUnique({
    where:   { tokenHash },
    include: {
      user: {
        select: {
          id: true, email: true, name: true,
          status: true, adminRole: true,
          memberships: {
            where:   { status: "ACTIVE" },
            orderBy: { createdAt: "asc" },
            include: {
              organization: {
                include: { onboarding: true, subscriptions: { where: { status: { not: "PENDING_PAYMENT" } }, include: { plan: true }, orderBy: { createdAt: "desc" }, take: 1 } }
              }
            }
          }
        }
      }
    }
  })

  if (!session || session.expiresAt < new Date() || session.user.status !== "ACTIVE") return null
  const active = jar.get(WORKSPACE_COOKIE)?.value
  const list = session.user.memberships
  const index = active ? list.findIndex(membership => membership.organizationId === active) : -1
  if (index > 0) list.unshift(...list.splice(index, 1))
  const request = await headers()
  // Enforce a workspace's allowlist only when the deployment explicitly trusts
  // its reverse-proxy address headers. This prevents clients from spoofing an IP.
  if (list[0] && process.env.TRUST_PROXY_HEADERS === "true") {
    const governance = await prisma.platformSetting.findUnique({ where: { key: `enterprise_governance_${list[0].organizationId}` }, select: { value: true } })
    const config = governance?.value as { ipAllowlist?: { enabled?: boolean; entries?: unknown } } | undefined
    if (config?.ipAllowlist?.enabled) {
      const entries = Array.isArray(config.ipAllowlist.entries) ? config.ipAllowlist.entries.filter((value): value is string => typeof value === "string") : []
      if (!allowsIp(entries, clientIp(request))) throw new PermissionError("This workspace only allows sign-in from approved IP addresses.")
    }
  }
  const path = request.get("x-zk-path"), method = request.get("x-zk-method")
  if (path && method && list[0]) {
    const denied = apiPermission(list[0].role, method, path)
    if (denied) throw new PermissionError(denied)
    const feature = featureForApi(method, path)
    if (feature && !list[0].organization.billingExempt) {
      const plan = await effectivePlan(list[0].organization.subscriptions[0])
      if (!plan?.features.includes(feature)) throw await lockedError(feature)
    }
  }
  return session
}

export async function setActiveWorkspace(organizationId: string) {
  const jar = await cookies()
  const domain = await cookieDomain()
  jar.set(WORKSPACE_COOKIE, organizationId, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/",
    ...(domain ? { domain } : {}),
  })
}

export async function deleteSession() {
  const jar   = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token) {
    const tokenHash = hashToken(token)
    await prisma.session.deleteMany({ where: { tokenHash } }).catch(() => null)
  }
  const domain = await cookieDomain()
  const expired = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, maxAge: 0, path: "/", ...(domain ? { domain } : {}) }
  jar.set(COOKIE, "", expired)
  jar.set(WORKSPACE_COOKIE, "", expired)
}
