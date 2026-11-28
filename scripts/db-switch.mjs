#!/usr/bin/env node
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, "..")
const schemaPath = path.join(rootDir, "prisma", "schema.prisma")

const target = (process.argv[2] || "").toLowerCase()
if (!["mysql", "postgres", "postgresql"].includes(target)) {
  console.log("==================================================================")
  console.log("  ZKWAConnect Database Engine Switcher")
  console.log("==================================================================")
  console.log("Usage: node scripts/db-switch.mjs <mysql|postgres>")
  console.log("  • node scripts/db-switch.mjs postgres  -> Local Dev (PostgreSQL)")
  console.log("  • node scripts/db-switch.mjs mysql     -> Production Live (MySQL)")
  process.exit(1)
}

const provider = target === "mysql" ? "mysql" : "postgresql"
let content = fs.readFileSync(schemaPath, "utf8")

// Replace provider line in datasource block
content = content.replace(/provider\s*=\s*"(postgresql|mysql)"/, `provider = "${provider}"`)

fs.writeFileSync(schemaPath, content, "utf8")
console.log("==================================================================")
console.log(`✅ Prisma schema database provider switched to: ${provider.toUpperCase()}`)
console.log("⚙️  Regenerating Prisma client for " + provider.toUpperCase() + "...")
try {
  execSync("npx prisma generate", { stdio: "inherit", cwd: rootDir })
  console.log(`🎉 Prisma client successfully generated for ${provider.toUpperCase()}!`)
} catch (e) {
  console.warn("Notice: Prisma generate skipped or failed:", e?.message || e)
}
console.log("==================================================================")
