import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import nextEnv from "@next/env"
const { loadEnvConfig } = nextEnv

const requiredFiles = [
  "BUILD_ID",
  "prerender-manifest.json",
  "routes-manifest.json",
  "build-manifest.json",
  "app-build-manifest.json",
  "required-server-files.json",
]

export function inspectNextBuild(root = process.cwd(), databaseUrl = process.env.DATABASE_URL || "") {
  const nextDir = path.join(root, ".next")
  const missing = []
  const invalid = []

  for (const file of requiredFiles) {
    const target = path.join(nextDir, file)
    if (!fs.existsSync(target)) {
      missing.push(file)
      continue
    }
    if (file === "BUILD_ID") {
      if (!fs.readFileSync(target, "utf8").trim()) invalid.push(file)
      continue
    }
    try {
      JSON.parse(fs.readFileSync(target, "utf8"))
    } catch {
      invalid.push(file)
    }
  }

  const expectedProvider = /^(mysql|mariadb):\/\//i.test(databaseUrl)
    ? "mysql"
    : /^postgres(?:ql)?:\/\//i.test(databaseUrl)
    ? "postgresql"
    : null
  if (expectedProvider) {
    const generatedClient = path.join(root, "generated", "prisma", "internal", "class.ts")
    if (!fs.existsSync(generatedClient)) {
      missing.push("generated/prisma/internal/class.ts")
    } else {
      const source = fs.readFileSync(generatedClient, "utf8")
      const provider = ["mysql", "postgresql"].find(candidate => source.includes(`provider = \\\"${candidate}\\\"`))
      if (!provider) invalid.push("generated Prisma datasource provider")
      else if (provider !== expectedProvider) invalid.push(`generated Prisma provider is ${provider}; DATABASE_URL requires ${expectedProvider}`)
    }
  }

  return { ok: missing.length === 0 && invalid.length === 0, missing, invalid }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ""
if (invokedPath === fileURLToPath(import.meta.url)) {
  loadEnvConfig(process.cwd(), false)
  const result = inspectNextBuild()
  if (!result.ok) {
    console.error(`[Next build] Incomplete production output. Missing: ${result.missing.join(", ") || "none"}. Invalid: ${result.invalid.join(", ") || "none"}.`)
    process.exit(1)
  }
  console.log("[Next build] Required production manifests and Prisma provider are valid.")
}
