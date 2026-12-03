#!/usr/bin/env node
import "dotenv/config"
import mariadb from "mariadb"

const url = (process.env.DATABASE_URL || "").trim()
if (!/^(mysql|mariadb):\/\//i.test(url)) {
  console.error("DATABASE_URL must be a mysql:// or mariadb:// URL. Nothing was checked.")
  process.exit(1)
}
const parsed = new URL(url.replace(/^mysql:/i, "mariadb:"))
const config = { host: parsed.hostname, port: Number(parsed.port || 3306), user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password), database: parsed.pathname.slice(1), connectTimeout: 10_000 }
const required = [["onboardings", "coexistenceStatus"], ["onboardings", "coexistenceCheckedAt"], ["onboardings", "coexistenceSyncStatus"], ["sessions", "lastSeenAt"], ["api_idempotency_keys", "id"], ["api_idempotency_keys", "expiresAt"]]
let connection
try {
  connection = await mariadb.createConnection(config)
  const version = await connection.query("SELECT VERSION() AS version")
  const rows = await connection.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = DATABASE()")
  const found = new Set(rows.map(row => `${row.table_name}.${row.column_name}`))
  const missing = required.filter(([table, column]) => !found.has(`${table}.${column}`))
  console.log(`MySQL/MariaDB ${version[0]?.version || "connected"} · database ${config.database}`)
  if (missing.length) { console.error(`Missing release fields: ${missing.map(item => item.join(".")).join(", ")}`); console.error("Run: npm run db:migrate:mysql"); process.exitCode = 2 }
  else console.log("MySQL production schema is ready: coexistence, session and idempotency patches are present.")
} catch (error) { console.error(`MySQL preflight failed: ${error instanceof Error ? error.message : error}`); process.exitCode = 1 }
finally { await connection?.end().catch(() => null) }
