import { NextResponse } from "next/server"
import { assertAdminSession } from "@/lib/auth/admin"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const expected = [
  { table: "onboardings", column: "coexistenceStatus", release: "Business App Coexistence" },
  { table: "onboardings", column: "coexistenceCheckedAt", release: "Business App Coexistence" },
  { table: "onboardings", column: "coexistenceSyncStatus", release: "Business App Coexistence" },
  { table: "sessions", column: "lastSeenAt", release: "Session management" },
  { table: "api_idempotency_keys", column: "id", release: "Developer API idempotency" },
  { table: "api_idempotency_keys", column: "expiresAt", release: "Developer API idempotency" },
]

export async function GET() {
  try {
    await assertAdminSession()
    const isMySql = /^(mysql|mariadb):\/\//i.test(process.env.DATABASE_URL || "")
    const rows = isMySql
      ? await prisma.$queryRawUnsafe<{ table_name: string; column_name: string }[]>("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = DATABASE()")
      : await prisma.$queryRawUnsafe<{ table_name: string; column_name: string }[]>("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()")
    const fields = new Set(rows.map(row => `${row.table_name}.${row.column_name}`))
    const checks = expected.map(item => ({ ...item, ok: fields.has(`${item.table}.${item.column}`) }))
    return NextResponse.json({ engine: isMySql ? "MySQL / MariaDB" : "PostgreSQL", liveMySql: isMySql, checks, ready: checks.every(item => item.ok), instructions: { preflight: "npm run db:check:mysql", update: "npm run db:migrate:mysql", backup: "Take a verified phpMyAdmin/MySQL backup before the update. The updater never uses --accept-data-loss." } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not inspect database readiness." }, { status: (error as { status?: number })?.status || 500 })
  }
}
