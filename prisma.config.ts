import dotenv from "dotenv"
import path from "node:path"
import { defineConfig } from "prisma/config"

// Local Prisma commands use .env by default. Live databases must be selected
// explicitly with DOTENV_CONFIG_PATH so a developer command cannot target prod.
dotenv.config({ path: path.resolve(process.cwd(), process.env.DOTENV_CONFIG_PATH || ".env"), override: false })

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required. Local Prisma commands load .env; choose another environment explicitly with DOTENV_CONFIG_PATH.")
}

const mysql = /^(mysql|mariadb):\/\//i.test(databaseUrl)
const postgres = /^postgres(?:ql)?:\/\//i.test(databaseUrl)
if (!mysql && !postgres) throw new Error("DATABASE_URL must use mysql://, mariadb://, postgres://, or postgresql://.")

export default defineConfig({
  schema: mysql ? "prisma/schema.mysql.prisma" : "prisma/schema.prisma",
  migrations: { path: mysql ? "prisma/migrations-mysql" : "prisma/migrations" },
  datasource: { url: databaseUrl },
})
