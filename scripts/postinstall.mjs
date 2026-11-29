#!/usr/bin/env node
import fs from "node:fs"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const prismaCli = path.join(rootDir, "node_modules", "prisma", "build", "index.js")

if (!fs.existsSync(prismaCli)) {
  console.log("Prisma CLI is not installed in this production-only install; using the bundled generated client.")
  process.exit(0)
}

execFileSync(process.execPath, [prismaCli, "generate"], { cwd: rootDir, stdio: "inherit" })
