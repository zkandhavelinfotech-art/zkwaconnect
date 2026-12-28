import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import nextEnv from "@next/env"
const { loadEnvConfig } = nextEnv

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
loadEnvConfig(rootDir, false)

const configuredUrl = process.env.DATABASE_URL || ""
const declaredClient = (process.env.DB_CLIENT || "").trim().toLowerCase()
const mysqlUrl = /^(mysql|mariadb):\/\//i.test(configuredUrl)
const postgresUrl = /^postgres(?:ql)?:\/\//i.test(configuredUrl)
let provider = mysqlUrl ? "mysql" : postgresUrl ? "postgresql" : ""
if (configuredUrl && !provider) {
  console.error("[Prisma build] DATABASE_URL must use mysql://, mariadb://, postgres://, or postgresql://.")
  process.exit(1)
}
if (!provider && ["mysql", "mariadb"].includes(declaredClient)) provider = "mysql"
if (!provider && ["postgres", "postgresql"].includes(declaredClient)) provider = "postgresql"
if (!provider && declaredClient) {
  console.error("[Prisma build] DB_CLIENT must be mysql or postgres when DATABASE_URL is absent.")
  process.exit(1)
}
if (!provider) provider = "mysql"
const useMysql = provider === "mysql"
const schema = useMysql ? "prisma/schema.mysql.prisma" : "prisma/schema.prisma"

if (!schema) {
  console.error("[Prisma build] Set DATABASE_URL to a supported MySQL or PostgreSQL URL, or set DB_CLIENT=mysql/postgres.")
  process.exit(1)
}

// GoDaddy may not expose app secrets to its build job. Prisma generation only
// needs the provider; use a non-connectable build URL when no URL was supplied.
if (!configuredUrl) {
  process.env.DATABASE_URL = useMysql
    ? "mysql://build:build@127.0.0.1:3306/build"
    : "postgresql://build:build@127.0.0.1:5432/build"
}

const prismaCli = path.join(rootDir, "node_modules", "prisma", "build", "index.js")
console.log(`[Prisma build] Generating client for ${schema.includes("mysql") ? "MySQL/MariaDB" : "PostgreSQL"}${configuredUrl ? " from configured database URL" : " using build-only provider fallback"}.`)
execFileSync(process.execPath, [prismaCli, "generate", "--schema", schema], { cwd: rootDir, stdio: "inherit" })
