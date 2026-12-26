const fs = require("node:fs")
const path = require("node:path")
const dotenv = require("dotenv")

function cloudRuntimeDetected() {
  return Boolean((process.env.PORT && process.env.PORT !== "3002") || process.env.DYNO ||
    process.env.KUBERNETES_SERVICE_HOST || process.env.WEBSITE_SITE_NAME)
}

function localEnvProfile() {
  try {
    const file = fs.readFileSync(path.join(__dirname, "..", ".env"), "utf8")
    const value = dotenv.parse(file).APP_ENV
    return typeof value === "string" ? value.trim().toLowerCase() : ""
  } catch { return "" }
}

function resolveAppProfile(defaultProfile = "production") {
  // Never let a local development switch turn a detected cloud/production
  // process into a dev server.
  if (cloudRuntimeDetected() || process.env.NODE_ENV === "production") return "production"
  const explicit = (process.env.APP_ENV || "").trim().toLowerCase()
  if (explicit === "development" || explicit === "production") return explicit
  const local = localEnvProfile()
  return local === "development" || local === "production" ? local : defaultProfile
}

function devEnvFile() {
  // This workspace's canonical local database configuration lives in .env.
  // A dedicated development override can still be selected explicitly.
  const configured = (process.env.ZKWA_DEV_ENV_FILE || "").trim()
  const names = configured ? [configured] : [".env.development.local", ".env", ".env.local"]
  for (const name of names) {
    const candidate = path.join(__dirname, "..", name)
    if (fs.existsSync(candidate)) return candidate
  }
  return path.join(__dirname, "..", ".env")
}

module.exports = { resolveAppProfile, devEnvFile }
