#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const target = (process.argv[2] || "").toLowerCase()

if (!["mysql", "postgres", "postgresql"].includes(target)) {
  console.error("Usage: node scripts/db-switch.mjs <mysql|postgres>")
  process.exit(1)
}

const schema = target === "mysql" ? "prisma/schema.mysql.prisma" : "prisma/schema.prisma"
const prismaCli = path.join(rootDir, "node_modules", "prisma", "build", "index.js")

console.log(`Using ${schema}. The canonical schema files are not modified.`)
execFileSync(process.execPath, [prismaCli, "validate", "--schema", schema], { cwd: rootDir, stdio: "inherit" })
execFileSync(process.execPath, [prismaCli, "generate", "--schema", schema], { cwd: rootDir, stdio: "inherit" })
console.log(`Prisma Client generated for ${target === "mysql" ? "MySQL/MariaDB" : "PostgreSQL"}.`)
