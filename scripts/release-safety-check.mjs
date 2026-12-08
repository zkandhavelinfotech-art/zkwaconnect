import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

const root = process.cwd()
const read = relative => fs.readFileSync(path.join(root, relative), "utf8")
const failures = []
const check = (condition, message) => { if (!condition) failures.push(message) }
const files = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const target = path.join(directory, entry.name)
  return entry.isDirectory() ? files(target) : [target]
})

const retiredConnector = read("app/api/meta/rta-connector/route.ts")
check(!/RTA_(WABA|APP|BUSINESS|PRIMARY|DEFAULT)/.test(retiredConnector), "Customer-specific RTA Meta asset constants must not exist.")
check(!/\b(?:1185206983626614|1290742346350527|1065285676669805|246511357935583)\b/.test(retiredConnector), "A fixed customer Meta asset ID was found in the retired connector.")

const apiSource = files(path.join(root, "app", "api"))
  .filter(file => file.endsWith(".ts"))
  .map(file => fs.readFileSync(file, "utf8"))
  .join("\n")
check(!/\b(?:1185206983626614|1290742346350527|1065285676669805|246511357935583|1710743377107186)\b/.test(apiSource), "A fixed customer or Meta app asset ID was found in an API route.")

const readme = read("README.md")
check(!/demo1234|admin2026!/i.test(readme), "README must not publish default credentials.")

const legacyWebhook = read("app/api/whatsapp/webhooks/meta/route.ts")
check(/status:\s*410/.test(legacyWebhook), "Legacy webhook URL must be retired rather than accept unsigned requests.")

const canonicalWebhook = read("app/api/webhooks/whatsapp/route.ts")
check(/signatureIsValid/.test(canonicalWebhook), "Canonical WhatsApp webhook must validate Meta signatures.")
check(!/META_VERIFY_TOKEN\s*\|\|/.test(canonicalWebhook), "Canonical webhook must not use a default verification token.")

const audienceSource = read("lib/meta/audiences.ts")
check(!/syntheticId|simulate success|approximateCount:\s*450000/.test(audienceSource), "Audience operations must not fabricate Meta audience IDs or counts.")

const rootLayoutSource = read("app/layout.tsx")
check(!/^\s*["']use client["']/.test(rootLayoutSource), "Root app/layout.tsx must remain a Server Component.")
check(rootLayoutSource.includes("<html") && rootLayoutSource.includes("globals.css"), "Root app/layout.tsx must render <html> and import globals.css.")

const appShellSource = read("app/app/layout.tsx")
check(appShellSource.includes("InsideAppShellContext"), "app/app/layout.tsx must guard against nested AppLayout shells.")

const airoConfig = read(".airo/config.json")
check(airoConfig.includes("clean-next-build.mjs"), ".airo/config.json buildCommand must clear stale .next caches before building.")

for (const mysqlSafeFile of ["lib/billing/limits.ts", "lib/billing/messaging.ts", "lib/contacts/tags.ts"]) {
  check(read(mysqlSafeFile).includes("isMysqlDatabase"), `${mysqlSafeFile} must handle MySQL queries without PostgreSQL-only casts or jsonb operators.`)
}

const tsSource = [...files(path.join(root, "app")), ...files(path.join(root, "lib"))]
  .filter(file => (file.endsWith(".ts") || file.endsWith(".tsx")) && !file.endsWith(path.join("lib", "db", "prisma.ts")))
  .map(file => fs.readFileSync(file, "utf8"))
  .join("\n")
check(!/mode:\s*["']insensitive["']/.test(tsSource), "Use insensitive() from lib/db/prisma.ts instead of literal mode: 'insensitive' so MySQL queries do not fail.")

const adsSource = read("app/api/meta/ads/route.ts")
check(!/whatsappClicks:\s*320/.test(adsSource), "Meta Ads edit fallback must not inject fabricated whatsappClicks metrics.")

const adsCreateSource = read("app/api/meta/ads/create/route.ts")
check(!adsCreateSource.includes("http://fb.me/"), "Lead Form creatives must use https://fb.me/.")

try {
  assert.equal(failures.length, 0, failures.join("\n"))
  console.log("Release safety checks passed.")
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
