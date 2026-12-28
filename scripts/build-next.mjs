import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import nextEnv from "@next/env"

const { loadEnvConfig } = nextEnv
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
loadEnvConfig(rootDir, false)

const configuredUrl = process.env.DATABASE_URL || ""
const client = (process.env.DB_CLIENT || "").trim().toLowerCase()
const mysqlUrl = /^(mysql|mariadb):\/\//i.test(configuredUrl)
const postgresUrl = /^postgres(?:ql)?:\/\//i.test(configuredUrl)
let provider = mysqlUrl ? "mysql" : postgresUrl ? "postgresql" : ""
if (configuredUrl && !provider) throw new Error("DATABASE_URL must use mysql://, mariadb://, postgres://, or postgresql://.")
if (!provider && ["mysql", "mariadb"].includes(client)) provider = "mysql"
if (!provider && ["postgres", "postgresql"].includes(client)) provider = "postgresql"
if (!provider && client) throw new Error("DB_CLIENT must be mysql or postgres when DATABASE_URL is absent.")
if (!provider) provider = "mysql"
const useMysql = provider === "mysql"

if (!configuredUrl) {
  process.env.DATABASE_URL = useMysql
    ? "mysql://build:build@127.0.0.1:3306/build"
    : "postgresql://build:build@127.0.0.1:5432/build"
  console.log(`[Next build] No DATABASE_URL was exposed to the build job; using ${useMysql ? "MySQL" : "PostgreSQL"} build-only configuration.`)
}

// Build-time pages must not connect to the production database.
process.env.PRISMA_BUILD_MOCK = "1"
process.env.NODE_ENV = "production"
process.env.NODE_OPTIONS ||= "--max-old-space-size=4096"

const nextCli = path.join(rootDir, "node_modules", "next", "dist", "bin", "next")
execFileSync(process.execPath, [nextCli, "build"], {
  cwd: rootDir,
  env: process.env,
  stdio: "inherit",
})
