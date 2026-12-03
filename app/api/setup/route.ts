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
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(191),
  password: z.string().min(12).max(200),
})

function installationToken() {
  const token = (process.env.INITIAL_SETUP_TOKEN || "").trim()
  return token.length >= 32 && !/(replace|example|changeme|your)/i.test(token) ? token : ""
}

function hasValidInstallationKey(value: string) {
  const configured = installationToken()
  if (!configured || value.length !== configured.length) return false
  return crypto.timingSafeEqual(Buffer.from(value), Buffer.from(configured))
}

async function superAdminCount() {
  return prisma.user.count({ where: { adminRole: "SUPER_ADMIN" } })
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

async function createInitialPlatform(input: z.infer<typeof setupInput>) {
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
  try {
    const count = await superAdminCount()
    return NextResponse.json({ setupRequired: count === 0, databaseReady: true, setupKeyConfigured: Boolean(installationToken()) })
  } catch {
    return NextResponse.json({ setupRequired: true, databaseReady: false, setupKeyConfigured: Boolean(installationToken()) })
  }
}

export async function POST(request: NextRequest) {
  try {
    const input = setupInput.parse(await request.json())
    if (!hasValidInstallationKey(input.installationKey)) return NextResponse.json({ error: "Installation is not authorized." }, { status: 403 })

    try {
      if (await superAdminCount()) return NextResponse.json({ error: "Initial setup is already complete. Use the administrator login." }, { status: 409 })
    } catch {
      await ensureMySqlSchema()
    }
    if (await superAdminCount()) return NextResponse.json({ error: "Initial setup is already complete. Use the administrator login." }, { status: 409 })

    await createInitialPlatform(input)
    return NextResponse.json({ ok: true, next: "/admin/login" })
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Installation failed."
    console.error("[initial setup]", error)
    return NextResponse.json({ error: message || "Installation failed." }, { status: 500 })
  }
}
