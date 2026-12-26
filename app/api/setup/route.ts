import { execFile } from "node:child_process"
import crypto from "node:crypto"
import path from "node:path"
import { promisify } from "node:util"
import bcrypt from "bcryptjs"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"
import { PrismaClient } from "@/generated/prisma/client"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { DEFAULT_PLAN_FEATURES, toFeatureJson } from "@/lib/billing/features"
import { mysqlConnectionFailure, parseMysqlConnectionString, serverDatabaseSettings, testMysqlConnection, type MySqlConnectionInput } from "@/lib/db/mysql-connection"
import { configuredSetupToken, hasValidSetupToken, normalizeEnvSecret, safeEqualSecret } from "@/lib/setup/installer-auth"
import { getPreSetupChecklistSummary } from "@/lib/admin/deployment-checklist"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const runFile = promisify(execFile)
const setupInput = z.object({
  action: z.enum(["install", "syncSchema"]).default("install"),
  installationKey: z.string().max(512).optional(),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().max(191).optional(),
  password: z.string().max(200).optional(),
  backupConfirmed: z.boolean().optional(),
  database: z.object({ host: z.string().trim().min(1).max(253), port: z.number().int().min(1).max(65535), database: z.string().trim().min(1).max(191), user: z.string().trim().min(1).max(191), password: z.string().max(512) }).optional(),
})
const ownerInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(191),
  password: z.string().min(12).max(200),
})

function configuredOwnerPassword() {
  const password = normalizeEnvSecret(process.env.SUPER_ADMIN_PASSWORD)
  return password.length >= 12 && password.length <= 200 && !/(replace|example|changeme|your)/i.test(password) ? password : ""
}

async function superAdminCount() {
  return prisma.user.count({ where: { adminRole: "SUPER_ADMIN" } })
}

function hasValidMySqlDatabaseUrl() {
  const raw = (process.env.DATABASE_URL || "").trim()
  if (process.env.PRISMA_BUILD_MOCK === "1") return false
  try {
    const input = parseMysqlConnectionString(raw)
    return Boolean(input.host && input.database && input.user)
  } catch {
    return false
  }
}

async function ensureMySqlSchema(databaseUrl: string) {
  const target = databaseUrl.trim()
  if (!target.toLowerCase().startsWith("mysql://")) {
    throw new Error("The installer requires a MySQL/MariaDB DATABASE_URL on this production server.")
  }
  const script = path.join(process.cwd(), "scripts", "migrate-mysql.mjs")
  await runFile(process.execPath, [script], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: target },
    timeout: 120_000,
    maxBuffer: 1024 * 1024,
  })
}

const plans = [
  { name: "Free", slug: "free", monthlyPrice: 0, annualPrice: 0, maxUsers: 1, maxPhoneNumbers: 1, maxMessages: 250, maxClients: 0, maxAdAccounts: 0 },
  { name: "Basic", slug: "basic", description: "WhatsApp essentials, basic campaigns and up to 2 chatbots.", monthlyPrice: 999, annualPrice: 9990, maxUsers: 1, maxPhoneNumbers: 1, maxMessages: 1000, maxClients: 0, maxAdAccounts: 0, maxWorkflows: 2 },
  { name: "Starter", slug: "starter", description: "WhatsApp growth with Meta Click-to-WhatsApp campaign tools.", monthlyPrice: 1499, annualPrice: 14990, maxUsers: 3, maxPhoneNumbers: 1, maxMessages: 1000, maxClients: 0, maxAdAccounts: 1, maxWorkflows: null },
  { name: "Business", slug: "business", monthlyPrice: 2499, annualPrice: 24990, maxUsers: 10, maxPhoneNumbers: 3, maxMessages: 10000, maxClients: 0, maxAdAccounts: 3 },
  { name: "Professional", slug: "professional", monthlyPrice: 4999, annualPrice: 49990, maxUsers: 25, maxPhoneNumbers: 10, maxMessages: 50000, maxClients: 0, maxAdAccounts: 10 },
  { name: "Enterprise", slug: "enterprise", monthlyPrice: 9999, annualPrice: 99990, maxUsers: 100, maxPhoneNumbers: 25, maxMessages: 100000, maxClients: 25, maxAdAccounts: 50 },
]

async function createInitialPlatform(db: PrismaClient, input: z.infer<typeof ownerInput>) {
  for (const plan of plans) {
    await db.plan.upsert({
      where: { slug: plan.slug }, update: {},
      create: { ...plan, features: toFeatureJson(DEFAULT_PLAN_FEATURES[plan.slug] || []), isPopular: plan.slug === "business" },
    })
  }
  const email = input.email.toLowerCase()
  const passwordHash = await bcrypt.hash(input.password, 12)
  const user = await db.user.upsert({
    where: { email },
    update: { name: input.name, passwordHash, passwordChangedAt: new Date(), status: "ACTIVE", adminRole: "SUPER_ADMIN" },
    create: { email, name: input.name, passwordHash, passwordChangedAt: new Date(), status: "ACTIVE", adminRole: "SUPER_ADMIN" },
  })
  const organization = await db.organization.upsert({
    where: { slug: "zkandavel-infotech" }, update: {},
    create: { name: "ZKandhavel Infotech", slug: "zkandavel-infotech", email, billingExempt: true, country: "IN", timezone: "Asia/Kolkata", currency: "INR", status: "ACTIVE" },
  })
  await db.membership.upsert({
    where: { organizationId_userId: { organizationId: organization.id, userId: user.id } },
    update: { role: "OWNER", status: "ACTIVE" },
    create: { organizationId: organization.id, userId: user.id, role: "OWNER", status: "ACTIVE" },
  })
}

export async function GET() {
  const setupKeyConfigured = Boolean(configuredSetupToken())
  const ownerDefaults = {
    name: (process.env.OWNER_NAME || process.env.SUPER_ADMIN_NAME || "").trim(),
    email: (process.env.SUPER_ADMIN_EMAIL || "").trim(),
  }
  const superAdminPasswordConfigured = Boolean(configuredOwnerPassword())
  const settings = serverDatabaseSettings()
  const checklist = await getPreSetupChecklistSummary().catch(() => null)
  if (!hasValidMySqlDatabaseUrl() && !(settings.host && settings.database && settings.user && settings.password)) {
    return NextResponse.json({ setupRequired: true, databaseReady: false, schemaReady: false, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured, checklist,
      databaseStatus: "INVALID_URL", databaseMessage: "DATABASE_URL must be a valid MySQL/MariaDB connection URL with a database name." }, { headers: { "Cache-Control": "no-store" } })
  }
  try {
    await testMysqlConnection(settings)
    await prisma.$queryRaw`SELECT 1 AS connection_test`
  } catch (error) {
    const failure = mysqlConnectionFailure(error)
    return NextResponse.json({ setupRequired: true, databaseReady: false, schemaReady: false, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured, checklist,
      databaseStatus: failure.status, databaseMessage: failure.message }, { headers: { "Cache-Control": "no-store" } })
  }
  try {
    const count = await superAdminCount()
    return NextResponse.json({ setupRequired: count === 0, databaseReady: true, schemaReady: true, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured, checklist,
      databaseStatus: "CONNECTED", databaseMessage: "MySQL is connected and the application schema is available." }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ setupRequired: true, databaseReady: true, schemaReady: false, setupKeyConfigured, ownerDefaults, superAdminPasswordConfigured, checklist,
      databaseStatus: "CONNECTED_SCHEMA_MISSING", databaseMessage: "MySQL is connected. The application schema is not initialized yet; installation can create it." }, { headers: { "Cache-Control": "no-store" } })
  }
}

export async function POST(request: NextRequest) {
  try {
    const input = setupInput.parse(await request.json())
    const tokenAuthorized = hasValidSetupToken(input.installationKey || "")
    const configuredPassword = configuredOwnerPassword()
    const rawInputPassword = input.password || ""
    const normalizedInputPassword = normalizeEnvSecret(rawInputPassword)
    const passwordAuthorized = Boolean(
      configuredPassword &&
      (safeEqualSecret(rawInputPassword, configuredPassword) || safeEqualSecret(normalizedInputPassword, configuredPassword))
    )
    if (!tokenAuthorized && !passwordAuthorized) return NextResponse.json({ error: configuredPassword
      ? "The Installation Key or Super Admin Password does not match the values currently loaded on the GoDaddy server. Verify INITIAL_SETUP_TOKEN / SUPER_ADMIN_PASSWORD in GoDaddy Environment Variables (without extra quotes) and restart Node.js."
      : "Set a protected SUPER_ADMIN_PASSWORD in GoDaddy or configure the current INITIAL_SETUP_TOKEN before creating the owner." }, { status: 403 })
    const serverDatabase = serverDatabaseSettings()
    let database: MySqlConnectionInput | null = input.database ? { ...input.database, password: input.database.password || serverDatabase.password } : null
    if (!database) {
      try { database = parseMysqlConnectionString((process.env.DATABASE_URL || "").trim()) } catch { /* the installer form supplies settings */ }
    }
    if (!database || !database.password || process.env.PRISMA_BUILD_MOCK === "1") return NextResponse.json({ error: "Enter valid MySQL host, port, database, username, and password before installation." }, { status: 400 })
    const databaseUrl = new URL("mysql://localhost")
    databaseUrl.hostname = database.host
    databaseUrl.port = String(database.port || 3306)
    databaseUrl.username = database.user
    databaseUrl.password = database.password
    databaseUrl.pathname = `/${database.database}`
    try { await testMysqlConnection(database) } catch (error) {
      const failure = mysqlConnectionFailure(error)
      return NextResponse.json({ error: failure.message, databaseStatus: failure.status }, { status: 503 })
    }
    if (input.action === "syncSchema" && !input.backupConfirmed) {
      return NextResponse.json({ error: "Confirm that you have a current, restorable MySQL backup before syncing the current release schema." }, { status: 400 })
    }
    const owner = input.action === "install" ? ownerInput.safeParse({
      name: input.name || process.env.OWNER_NAME || process.env.SUPER_ADMIN_NAME || "",
      email: input.email || process.env.SUPER_ADMIN_EMAIL || "",
      // Prefer a password typed in the form; otherwise consume the protected
      // server environment value without returning it to the browser.
      password: normalizedInputPassword || configuredPassword,
    }) : null
    if (owner && !owner.success) return NextResponse.json({ error: owner.error.issues[0]?.message || "Enter valid owner details and a password of at least 12 characters." }, { status: 400 })
    // Apply the current checked-in MySQL Prisma schema on every authorized setup
    // action, not only when the first user-table query fails. This also repairs
    // an installation whose older schema happens to answer that query.
    await ensureMySqlSchema(databaseUrl.toString())
    if (input.action === "syncSchema") {
      return NextResponse.json({ ok: true, schemaUpdated: true, message: "MySQL schema synchronized to the current release." }, { headers: { "Cache-Control": "no-store" } })
    }
    const setupPrisma = new PrismaClient({
      adapter: new PrismaMariaDb({
        host: database.host === "localhost" ? "127.0.0.1" : database.host,
        port: database.port,
        user: database.user,
        password: database.password,
        database: database.database,
        allowPublicKeyRetrieval: true,
        connectionLimit: 5,
        connectTimeout: 8000,
        ...(process.env.DB_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {}),
      }),
    })
    try {
      if (await setupPrisma.user.count({ where: { adminRole: "SUPER_ADMIN" } })) return NextResponse.json({ error: "Initial setup is already complete. Use the administrator login." }, { status: 409 })
      await createInitialPlatform(setupPrisma, owner!.data)
      return NextResponse.json({ ok: true, next: "/admin/login" })
    } finally { await setupPrisma.$disconnect() }
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Installation failed."
    console.error("[initial setup]", error)
    return NextResponse.json({ error: message || "Installation failed." }, { status: 500 })
  }
}
