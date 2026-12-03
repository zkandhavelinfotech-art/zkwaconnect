import { execFile } from "node:child_process"
import crypto from "node:crypto"
import path from "node:path"
import { promisify } from "node:util"
import bcrypt from "bcryptjs"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { DEFAULT_PLAN_FEATURES, toFeatureJson } from "@/lib/billing/features"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const runFile = promisify(execFile)
const setupInput = z.object({
  installationKey: z.string().min(1).max(512),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().max(191).optional(),
  password: z.string().max(200).optional(),
})
const ownerInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(191),
  password: z.string().min(12).max(200),
})

function installationToken() {
  const token = (process.env.INITIAL_SETUP_TOKEN || "").trim()
  return token.length >= 32 && !/(replace|example|changeme|your)/i.test(token) ? token : ""
}

function configuredOwnerPassword() {
  const password = process.env.SUPER_ADMIN_PASSWORD || ""
  return password.length >= 12 && password.length <= 200 && !/(replace|example|changeme|your)/i.test(password) ? password : ""
}

function hasValidInstallationKey(value: string) {
  const configured = installationToken()
  if (!configured || value.length !== configured.length) return false
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(configured))
}

async function superAdminCount() {
  return prisma.user.count({ where: { adminRole: "SUPER_ADMIN" } })
}

function hasValidMySqlDatabaseUrl() {
  const raw = (process.env.DATABASE_URL || "").trim()
  if (process.env.PRISMA_BUILD_MOCK === "1") return false
  try {
    const url = new URL(raw)
    return ["mysql:", "mariadb:"].includes(url.protocol) && Boolean(url.hostname) && url.pathname.length > 1
  } catch {
    return false
  }
}

function mysqlConnectionFailure(error: unknown) {
  const codes: string[] = []
  const messages: string[] = []
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth++) {
    if (typeof current !== "object") break
    const item = current as { code?: unknown; errno?: unknown; message?: unknown; cause?: unknown; meta?: { code?: unknown } }
    for (const code of [item.code, item.errno, item.meta?.code]) if (code != null) codes.push(String(code).toUpperCase())
    if (typeof item.message === "string") messages.push(item.message.toLowerCase())
    current = item.cause
  }
  const code = codes.join(" ")
  const message = messages.join(" ")
  if (/P1000|ER_ACCESS_DENIED_ERROR|ER_DBACCESS_DENIED_ERROR|1044|1045/.test(code) || /access denied|authentication failed/.test(message)) {
    return { status: "AUTH_REJECTED", message: "MySQL responded but rejected the database user or its permissions. Verify the username/password and grant that user access to this database." }
  }
  if (/P1003|ER_BAD_DB_ERROR|1049/.test(code) || /unknown database|database .* does not exist/.test(message)) {
    return { status: "DATABASE_NOT_FOUND", message: "MySQL is reachable, but the configured database name was not found. Check the database name shown in GoDaddy cPanel." }
  }
  if (/P1001|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ECONNRESET/.test(code) || /can't reach database server|connect.*refused|timed out|getaddrinfo/.test(message)) {
    return { status: "HOST_UNREACHABLE", message: "The app could not reach MySQL at the configured host and port. For GoDaddy cPanel, confirm the database hostname and port in cPanel and restart Node.js after changing them." }
  }
  return { status: "CONNECTION_FAILED", message: "MySQL connection failed. Check DATABASE_URL in GoDaddy's protected environment, then verify the database/user exist and the user is assigned to the database." }
}

async function ensureMySqlSchema() {
  const databaseUrl = (process.env.DATABASE_URL || "").trim()
  if (!databaseUrl.toLowerCase().startsWith("mysql://")) {
    throw new Error("The installer requires a MySQL/MariaDB DATABASE_URL on this production server.")
  }
  const script = path.join(process.cwd(), "scripts", "migrate-mysql.mjs")
  await runFile(process.execPath, [script], {
    cwd: process.cwd(),
    env: process.env,
    timeout: 120_000,
    maxBuffer: 1024 * 1024,
  })
}

const plans = [
  { name: "Free", slug: "free", monthlyPrice: 0, annualPrice: 0, maxUsers: 1, maxPhoneNumbers: 1, maxMessages: 250 },
  { name: "Starter", slug: "starter", monthlyPrice: 999, annualPrice: 9990, maxUsers: 3, maxPhoneNumbers: 1, maxMessages: 1000 },
  { name: "Business", slug: "business", monthlyPrice: 2499, annualPrice: 24990, maxUsers: 10, maxPhoneNumbers: 3, maxMessages: 10000 },
  { name: "Professional", slug: "professional", monthlyPrice: 4999, annualPrice: 49990, maxUsers: 25, maxPhoneNumbers: 10, maxMessages: 50000 },
  { name: "Enterprise", slug: "enterprise", monthlyPrice: 9999, annualPrice: 99990, maxUsers: 100, maxPhoneNumbers: 25, maxMessages: 100000 },
]

async function createInitialPlatform(input: z.infer<typeof ownerInput>) {
  for (const plan of plans) {
    await prisma.plan.upsert({
      where: { slug: plan.slug }, update: {},
      create: { ...plan, features: toFeatureJson(DEFAULT_PLAN_FEATURES[plan.slug] || []), isPopular: plan.slug === "business" },
    })
  }
  const email = input.email.toLowerCase()
  const passwordHash = await bcrypt.hash(input.password, 12)
  const user = await prisma.user.upsert({
    where: { email },
    update: { name: input.name, passwordHash, passwordChangedAt: new Date(), status: "ACTIVE", adminRole: "SUPER_ADMIN" },
    create: { email, name: input.name, passwordHash, passwordChangedAt: new Date(), status: "ACTIVE", adminRole: "SUPER_ADMIN" },
  })
  const organization = await prisma.organization.upsert({
    where: { slug: "zkandavel-infotech" }, update: {},
    create: { name: "ZKandhavel Infotech", slug: "zkandavel-infotech", email, billingExempt: true, country: "IN", timezone: "Asia/Kolkata", currency: "INR", status: "ACTIVE" },
  })
  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: user.id } },
    update: { role: "OWNER", status: "ACTIVE" },
    create: { organizationId: organization.id, userId: user.id, role: "OWNER", status: "ACTIVE" },
  })
}

export async function GET() {
  const setupKeyConfigured = Boolean(installationToken())
  const ownerDefaults = {
    name: (process.env.OWNER_NAME || "").trim(),
    email: (process.env.SUPER_ADMIN_EMAIL || "").trim(),
  }
  const superAdminPasswordConfigured = Boolean(configuredOwnerPassword())
  if (!hasValidMySqlDatabaseUrl()) {
    return NextResponse.json({ setupRequired: true, databaseReady: false, schemaReady: false, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured,
      databaseStatus: "INVALID_URL", databaseMessage: "DATABASE_URL must be a valid MySQL/MariaDB connection URL with a database name." }, { headers: { "Cache-Control": "no-store" } })
  }
  try {
    await prisma.$queryRaw`SELECT 1 AS connection_test`
  } catch (error) {
    const failure = mysqlConnectionFailure(error)
    return NextResponse.json({ setupRequired: true, databaseReady: false, schemaReady: false, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured,
      databaseStatus: failure.status, databaseMessage: failure.message }, { headers: { "Cache-Control": "no-store" } })
  }
  try {
    const count = await superAdminCount()
    return NextResponse.json({ setupRequired: count === 0, databaseReady: true, schemaReady: true, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured,
      databaseStatus: "CONNECTED", databaseMessage: "MySQL is connected and the application schema is available." }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ setupRequired: true, databaseReady: true, schemaReady: false, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured,
      databaseStatus: "CONNECTED_SCHEMA_MISSING", databaseMessage: "MySQL is connected. The application schema is not initialized yet; installation can create it." }, { headers: { "Cache-Control": "no-store" } })
  }
}

export async function POST(request: NextRequest) {
  try {
    const input = setupInput.parse(await request.json())
    if (!hasValidInstallationKey(input.installationKey)) return NextResponse.json({ error: "The installation key does not match the token loaded by this server. Re-enter the current GoDaddy INITIAL_SETUP_TOKEN; if you recently changed it, restart Node.js and reload this page." }, { status: 403 })
    if (!hasValidMySqlDatabaseUrl()) return NextResponse.json({ error: "Set a valid MySQL/MariaDB DATABASE_URL with a database name before installation." }, { status: 400 })
    try {
      await prisma.$queryRaw`SELECT 1 AS connection_test`
    } catch (error) {
      const failure = mysqlConnectionFailure(error)
      return NextResponse.json({ error: failure.message, databaseStatus: failure.status }, { status: 503 })
    }

    const owner = ownerInput.safeParse({
      name: input.name || process.env.OWNER_NAME || "",
      email: input.email || process.env.SUPER_ADMIN_EMAIL || "",
      // Prefer a password typed in the form; otherwise consume the protected
      // server environment value without returning it to the browser.
      password: input.password || configuredOwnerPassword(),
    })
    if (!owner.success) return NextResponse.json({ error: owner.error.issues[0]?.message || "Enter valid owner details and a password of at least 12 characters." }, { status: 400 })

    try {
      if (await superAdminCount()) return NextResponse.json({ error: "Initial setup is already complete. Use the administrator login." }, { status: 409 })
    } catch {
      await ensureMySqlSchema()
    }
    if (await superAdminCount()) return NextResponse.json({ error: "Initial setup is already complete. Use the administrator login." }, { status: 409 })

    await createInitialPlatform(owner.data)
    return NextResponse.json({ ok: true, next: "/admin/login" })
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Installation failed."
    console.error("[initial setup]", error)
    return NextResponse.json({ error: message || "Installation failed." }, { status: 500 })
  }
}
