#!/usr/bin/env node
import "dotenv/config"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const schema = "prisma/schema.mysql.prisma"
const prismaCli = path.join(rootDir, "node_modules", "prisma", "build", "index.js")
const databaseUrl = (process.env.DATABASE_URL || "").trim()

if (!/^mysql:\/\//i.test(databaseUrl)) {
  console.error("DATABASE_URL must be a MySQL URL before running the production MySQL schema update.")
  process.exit(1)
}

console.log("ZKWAConnect MySQL/MariaDB production schema update")
console.log("Schema: prisma/schema.mysql.prisma")
console.log("Safety: destructive changes are refused; --accept-data-loss is never used.")
console.log("Take a verified database backup before every production update.\n")

try {
  execFileSync(process.execPath, [prismaCli, "validate", "--schema", schema], { cwd: rootDir, stdio: "inherit" })
  execFileSync(process.execPath, [prismaCli, "generate", "--schema", schema], { cwd: rootDir, stdio: "inherit" })
  execFileSync(process.execPath, [prismaCli, "db", "push", "--schema", schema], {
    cwd: rootDir,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl },
  })
  console.log("\nMySQL schema and additive feature patches are synchronized. No seed users or passwords were created.")
  console.log("Run `npm run db:seed` separately only when initial platform data is required.")
} catch (error) {
  console.error("\nSchema update stopped. The database was not forced through a destructive change.")
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
