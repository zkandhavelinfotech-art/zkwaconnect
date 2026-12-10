import fs from "node:fs"
import path from "node:path"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getSession } from "@/lib/auth/session"
import { runDeploymentChecklist } from "@/lib/admin/deployment-checklist"
import { mysqlConnectionFailure, parseMysqlConnectionString, serverDatabaseSettings, testMysqlConnection } from "@/lib/db/mysql-connection"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NO_STORE = { headers: { "Cache-Control": "no-store" } }

async function requireSuperAdmin() {
  const session = await getSession()
  if (session?.user.adminRole !== "SUPER_ADMIN") {
    throw Object.assign(new Error("Super admin access required."), { status: 403 })
  }
  return session.user
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("probe-routes") }),
  z.object({ action: z.literal("confirm-rotation") }),
  z.object({ action: z.literal("test-webhook") }),
  z.object({ action: z.literal("restart-app") }),
  z.object({
    action: z.literal("test-db"),
    databaseUrl: z.string().max(2048).optional(),
    host: z.string().trim().max(253).optional(),
    port: z.number().int().min(1).max(65535).optional(),
    database: z.string().trim().max(191).optional(),
    user: z.string().trim().max(191).optional(),
    password: z.string().max(512).optional(),
  }),
])

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdmin()
    const probeLiveRoutes = request.nextUrl.searchParams.get("probe") === "1"
    const result = await runDeploymentChecklist({ probeLiveRoutes })
    return NextResponse.json(result, NO_STORE)
  } catch (error) {
    const status = (error as { status?: number })?.status || 500
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to load checklist." }, { status, ...NO_STORE })
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSuperAdmin()
    const input = actionSchema.parse(await request.json())

    if (input.action === "probe-routes") {
      const checklist = await runDeploymentChecklist({ probeLiveRoutes: true })
      const okCount = checklist.routesChecked?.filter(r => r.ok).length ?? 0
      const totalCount = checklist.routesChecked?.length ?? 0
      return NextResponse.json({
        ok: true,
        message: totalCount ? `Probed ${okCount}/${totalCount} root-domain routes.` : "Configure HTTPS APP_URL first to probe routes.",
        checklist,
      }, NO_STORE)
    }

    if (input.action === "confirm-rotation") {
      const now = new Date().toISOString()
      await prisma.platformSetting.upsert({
        where: { key: "deployment_credentials_rotated_at" },
        create: { key: "deployment_credentials_rotated_at", value: now },
        update: { value: now },
      })
      const checklist = await runDeploymentChecklist({ probeLiveRoutes: false })
      return NextResponse.json({ ok: true, message: "Credential rotation timestamp recorded.", checklist }, NO_STORE)
    }

    if (input.action === "test-webhook") {
      const verifyToken = (process.env.META_VERIFY_TOKEN || "").trim()
      const baseUrl = (process.env.APP_URL || request.nextUrl.origin).trim().replace(/\/+$/, "")
      if (!verifyToken) {
        return NextResponse.json({ ok: false, error: "META_VERIFY_TOKEN is not configured." }, { status: 400, ...NO_STORE })
      }
      const challenge = `zk_probe_${Date.now()}`
      const probeUrl = `${baseUrl}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(verifyToken)}&hub.challenge=${challenge}`
      const res = await fetch(probeUrl, { cache: "no-store" })
      const text = await res.text()
      const ok = res.ok && text.trim() === challenge
      return NextResponse.json({
        ok,
        message: ok
          ? `Webhook challenge passed (${baseUrl}/api/webhooks/whatsapp).`
          : `Webhook probe returned HTTP ${res.status}: ${text.slice(0, 120)}`,
      }, { status: ok ? 200 : 502, ...NO_STORE })
    }

    if (input.action === "restart-app") {
      const tmpDir = path.join(process.cwd(), "tmp")
      fs.mkdirSync(tmpDir, { recursive: true })
      fs.writeFileSync(path.join(tmpDir, "restart.txt"), `${new Date().toISOString()}\n`, "utf8")
      return NextResponse.json({
        ok: true,
        message: "Created tmp/restart.txt to trigger Phusion Passenger / GoDaddy Node.js restart.",
      }, NO_STORE)
    }

    if (input.action === "test-db") {
      const server = serverDatabaseSettings()
      const creds = input.databaseUrl?.trim()
        ? parseMysqlConnectionString(input.databaseUrl)
        : {
            host: input.host || server.host,
            port: input.port || server.port || 3306,
            database: input.database || server.database,
            user: input.user || server.user,
            password: input.password || server.password,
          }
      if (!creds.host || !creds.database || !creds.user || !creds.password) {
        return NextResponse.json({ ok: false, error: "Enter host, database, user, and password (or configure DATABASE_URL on the server)." }, { status: 400, ...NO_STORE })
      }
      try {
        await testMysqlConnection(creds)
        return NextResponse.json({
          ok: true,
          message: `Connected cleanly to MySQL ${creds.host}:${creds.port}/${creds.database}.`,
        }, NO_STORE)
      } catch (err) {
        const failure = mysqlConnectionFailure(err)
        return NextResponse.json({ ok: false, error: failure.message }, { status: 503, ...NO_STORE })
      }
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400, ...NO_STORE })
  } catch (error) {
    const status = (error as { status?: number })?.status || 400
    return NextResponse.json({
      error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Action failed.",
    }, { status, ...NO_STORE })
  }
}
