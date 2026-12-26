import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import nextEnv from "@next/env"
const { loadEnvConfig } = nextEnv

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
loadEnvConfig(rootDir, false)

const databaseUrl = process.env.DATABASE_URL || ""
const schema = /^(mysql|mariadb):\/\//i.test(databaseUrl)
  ? "prisma/schema.mysql.prisma"
  : /^postgres(?:ql)?:\/\//i.test(databaseUrl)
  ? "prisma/schema.prisma"
  : null

if (!schema) {
  console.error("[Prisma build] Set a valid DATABASE_URL before generating the production client.")
  process.exit(1)
}

const prismaCli = path.join(rootDir, "node_modules", "prisma", "build", "index.js")
console.log(`[Prisma build] Generating client for ${schema.includes("mysql") ? "MySQL/MariaDB" : "PostgreSQL"}.`)
execFileSync(process.execPath, [prismaCli, "generate", "--schema", schema], { cwd: rootDir, stdio: "inherit" })
