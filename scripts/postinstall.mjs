#!/usr/bin/env node
import fs from "node:fs"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import dotenv from "dotenv"

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const prismaCli = path.join(rootDir, "node_modules", "prisma", "build", "index.js")
dotenv.config({ path: path.resolve(rootDir, process.env.DOTENV_CONFIG_PATH || ".env"), override: false })

if (!fs.existsSync(prismaCli)) {
  console.log("Prisma CLI is not installed in this production-only install; using the bundled generated client.")
  process.exit(0)
}

if (!process.env.DATABASE_URL) {
  console.log("DATABASE_URL is not configured; keeping the checked-in Prisma client. Build jobs can generate a client after supplying their schema URL.")
  process.exit(0)
}

execFileSync(process.execPath, [prismaCli, "generate"], { cwd: rootDir, stdio: "inherit" })
