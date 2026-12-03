// Imports a downloaded Google OAuth *web client* JSON file into a local .env.
// It never prints the client secret. Production hosts must use their secret manager
// or hosting control panel instead of committing an environment file.
import fs from "node:fs"
import path from "node:path"

const [jsonPath, mode = "dev"] = process.argv.slice(2)
if (!jsonPath || !["dev", "production"].includes(mode)) {
  console.error("Usage: node scripts/import-google-oauth.mjs <client-secret.json> [dev|production]")
  process.exit(1)
}
const parsed = JSON.parse(fs.readFileSync(path.resolve(jsonPath), "utf8"))
const client = parsed.web
if (!client?.client_id || !client?.client_secret) throw new Error("The file must contain a Google OAuth Web application client.")
const redirect = mode === "production"
  ? "https://watsapp.zkwaconnect.in/api/auth/callback/google"
  : "http://localhost:3002/api/auth/callback/google"
const destination = path.resolve(mode === "production" ? ".env.production.local" : ".env")
const current = fs.existsSync(destination) ? fs.readFileSync(destination, "utf8") : ""
const updates = {
  GOOGLE_CLIENT_ID: client.client_id,
  GOOGLE_CLIENT_SECRET: client.client_secret,
  NEXT_PUBLIC_GOOGLE_CLIENT_ID: client.client_id,
  GOOGLE_OAUTH_REDIRECT_URI: redirect,
}
let result = current
for (const [key, value] of Object.entries(updates)) {
  const line = `${key}=${value}`
  const pattern = new RegExp(`^${key}=.*$`, "m")
  result = pattern.test(result) ? result.replace(pattern, line) : `${result.replace(/\s*$/, "")}\n${line}\n`
}
fs.writeFileSync(destination, result)
console.log(`Google OAuth configuration saved to ${path.basename(destination)}. Register this exact redirect URI in Google Cloud Console: ${redirect}`)
