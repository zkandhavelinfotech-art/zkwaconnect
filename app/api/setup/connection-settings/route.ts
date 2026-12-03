import { NextResponse } from "next/server"
import { serverDatabaseSettings } from "@/lib/db/mysql-connection"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  const settings = serverDatabaseSettings()
  return NextResponse.json({ settings: { host: settings.host, port: settings.port, database: settings.database, user: settings.user,
    passwordConfigured: settings.passwordConfigured } }, { headers: { "Cache-Control": "no-store" } })
}
