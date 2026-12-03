import { NextResponse } from "next/server"
import { z } from "zod"
import { serverDatabaseSettings } from "@/lib/db/mysql-connection"
import { hasValidSetupToken } from "@/lib/setup/installer-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const inputSchema = z.object({ installationKey: z.string().min(1).max(512) })

export async function POST(request: Request) {
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }) }
  const parsed = inputSchema.safeParse(raw)
  if (!parsed.success) return NextResponse.json({ error: "Enter the installation key to load the server's database settings." }, { status: 400 })
  if (!hasValidSetupToken(parsed.data.installationKey)) return NextResponse.json({ error: "The installation key does not match the token loaded by this server." }, { status: 403 })
  const settings = serverDatabaseSettings()
  return NextResponse.json({ settings: { host: settings.host, port: settings.port, database: settings.database, user: settings.user,
    passwordConfigured: settings.passwordConfigured } }, { headers: { "Cache-Control": "no-store" } })
}
