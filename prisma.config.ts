import dotenv from "dotenv"
import path from "node:path"
import { defineConfig } from "prisma/config"

dotenv.config({ path: path.resolve(process.cwd(), ".env.live"), override: false })
dotenv.config({ override: false })

const databaseUrl =
  process.env.DATABASE_URL ||
  "mysql://zkwaconnect_user:password@localhost:3306/zkwaconnect_prod"

const mysql = /^(mysql|mariadb):\/\//i.test(databaseUrl)

export default defineConfig({
  schema: mysql ? "prisma/schema.mysql.prisma" : "prisma/schema.prisma",
  migrations: { path: mysql ? "prisma/migrations-mysql" : "prisma/migrations" },
  datasource: { url: databaseUrl },
})
