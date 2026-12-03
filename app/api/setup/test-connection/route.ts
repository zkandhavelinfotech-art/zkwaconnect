import { NextResponse } from "next/server"
import { z } from "zod"
import { mysqlConnectionFailure, serverDatabaseSettings, testMysqlConnection } from "@/lib/db/mysql-connection"
import { hasValidSetupToken } from "@/lib/setup/installer-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const inputSchema = z.object({
  installationKey: z.string().min(1).max(512),
  host: z.string().trim().min(1).max(253).regex(/^[a-zA-Z0-9.:-]+$/),
  port: z.number().int().min(1).max(65535),
  database: z.string().trim().min(1).max(191).refine(value => !/[\0/\\]/.test(value)),
  user: z.string().trim().min(1).max(191).refine(value => !/[\0/]/.test(value)),
  password: z.string().max(512).optional(),
})

export async function POST(request: Request) {
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }) }
  const parsed = inputSchema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid MySQL host, port, database, and username." }, { status: 400 })
  if (!hasValidSetupToken(parsed.data.installationKey)) return NextResponse.json({ error: "The installation key does not match the token loaded by this server." }, { status: 403 })

  const serverSettings = serverDatabaseSettings()
  const password = parsed.data.password || serverSettings.password
  if (!password) return NextResponse.json({ error: "Enter the MySQL password. The server has no configured password to test." }, { status: 400 })
  try {
    await testMysqlConnection({ host: parsed.data.host, port: parsed.data.port, database: parsed.data.database, user: parsed.data.user, password })
    return NextResponse.json({ ok: true, message: "Direct MySQL connection succeeded. To use corrected values for installation, update GoDaddy's DATABASE_URL and restart Node.js." }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    const failure = mysqlConnectionFailure(error)
    return NextResponse.json({ ok: false, databaseStatus: failure.status, error: failure.message }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
