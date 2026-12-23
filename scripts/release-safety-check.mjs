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
check(/inboundMessageReceipt\.create/.test(canonicalWebhook) && /processInboundMessage\(organizationId/.test(canonicalWebhook), "Inbound WhatsApp processing must claim message IDs before side effects.")
check(read("prisma/schema.prisma").includes("@@unique([organizationId, externalMessageId])"), "Inbound WhatsApp message claims must be unique per workspace.")

const audienceSource = read("lib/meta/audiences.ts")
check(!/syntheticId|simulate success|approximateCount:\s*450000/.test(audienceSource), "Audience operations must not fabricate Meta audience IDs or counts.")

const rootLayoutSource = read("app/layout.tsx")
check(!/^\s*["']use client["']/.test(rootLayoutSource), "Root app/layout.tsx must remain a Server Component.")
check(rootLayoutSource.includes("<html") && rootLayoutSource.includes("globals.css"), "Root app/layout.tsx must render <html> and import globals.css.")

const appShellSource = read("app/app/layout.tsx")
check(appShellSource.includes("InsideAppShellContext"), "app/app/layout.tsx must guard against nested AppLayout shells.")

const airoConfig = read(".airo/config.json")
check(airoConfig.includes("clean-next-build.mjs"), ".airo/config.json buildCommand must clear stale .next caches before building.")

for (const [directory, provider] of [["prisma/migrations", "postgresql"], ["prisma/migrations-mysql", "mysql"]]) {
  const lock = read(`${directory}/migration_lock.toml`)
  check(lock.includes(`provider = "${provider}"`), `${directory} must declare the ${provider} provider.`)
  const baseline = read(`${directory}/202612170001_baseline/migration.sql`)
  check(baseline.length > 1000, `${directory} must include the checked-in baseline migration.`)
}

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
check(!/capiLiveSync:\s*true|lastEventSentAt:\s*new Date\(\)\.toISOString\(\)/.test(adsSource), "Meta CAPI dashboard status and last-event timestamps must come from recorded activity.")
check(!/1439741722551615|CAPI MATCH RATE[\s\S]*?100%/.test(read("app/app/ads/page.tsx")), "Meta Ads UI must not display a hardcoded Pixel ID or fabricated CAPI match rate.")
const adsOps = read("app/api/meta/ads/ops/route.ts")
check(adsOps.includes("approvalMatchesAccount") && !/requireApproval:\s*z\.boolean/.test(adsOps), "Campaign activation must require an approval tied to the selected ad account.")
check(adsOps.includes("approvedBy: ctx.userId") && adsOps.includes("META_AD_CAMPAIGN_APPROVED"), "Campaign approvals must record the real actor in the audit log.")
check(read("app/api/partner/team/route.ts").includes("accountScopesFitClientScope"), "Agency advertising account scopes must stay inside each member's assigned clients.")

const adsCreateSource = read("app/api/meta/ads/create/route.ts")
check(!adsCreateSource.includes("http://fb.me/"), "Lead Form creatives must use https://fb.me/.")

const googleAdsApi = read("lib/google-ads/api.ts")
check(!/if\s*\(!developerToken\)\s*throw/.test(googleAdsApi), "Google Ads requests must not require the sunset developer token.")

const messagePricing = read("lib/billing/messaging.ts")
check(!messagePricing.includes("AISENSY_CLIENT_RATES"), "Reseller messaging prices must derive from the configured Meta rate card and markup.")
check(/DEFAULT_META_RATES:[\s\S]*MARKETING:\s*0,[\s\S]*UTILITY:\s*0,[\s\S]*AUTHENTICATION:\s*0/.test(messagePricing), "Unconfigured Meta message rates must not contain market price defaults.")
check(/defaultMode:\s*"DIRECT"/.test(messagePricing), "New workspaces must default to direct Meta billing until wallet rates are configured.")
check(/MessagingRateCardNotReviewedError/.test(messagePricing) && /walletRateCardReady\(settings, mode, category\)/.test(messagePricing), "Wallet messaging charges must fail closed until rates have a review date and source.")
const productPricing = [...files(path.join(root, "app")), ...files(path.join(root, "components"))]
  .filter(file => /\.(ts|tsx)$/.test(file)).map(file => fs.readFileSync(file, "utf8")).join("\n")
check(!/₹(?:1\.09|0\.145|0\.7846)|1st 1k free/.test(productPricing), "Product UI must not display fixed messaging prices or free-volume claims.")
check(read("lib/billing/limits.ts").includes("exceedsMessageQuota(limit, state.usage.messages, entry.extra, count)"), "Monthly message limits must be enforced through the tested quota rule.")
const campaignRoute = read("app/api/campaigns/route.ts")
check(campaignRoute.includes("materializeRecipients(id)") && campaignRoute.includes("syncCampaignCounts(id)") && !campaignRoute.includes("sendAndRecord"),
  "Campaign launches must enqueue recipients for the atomic billing-aware worker instead of sending inline.")
check(/failure\.kind === "uncertain"/.test(read("lib/campaigns/worker.ts")) && /prevent an automatic duplicate/.test(read("lib/campaigns/worker.ts")),
  "Ambiguous Meta delivery responses must be held for review instead of retried automatically.")
check(/lockedAt: \{ lt: staleBefore \}[^\n]*\n[^]*?status: "FAILED"/.test(read("lib/campaigns/worker.ts")),
  "Expired in-flight campaign sends must be marked uncertain, not returned to the retry queue.")
check(/MessagingCurrencyMismatchError/.test(messagePricing) && /org\.currency\.toUpperCase\(\) !== settings\.currency\.toUpperCase\(\)/.test(messagePricing),
  "Wallet charges must stop when the workspace currency differs from the reviewed rate-card currency.")
check(read("lib/whatsapp/send.ts").includes('if (failure.kind !== "uncertain") await refundCharge(charge)') && /kind: "uncertain"/.test(read("lib/campaigns/errors.ts")) && /UncertainMessageDeliveryError/.test(read("lib/whatsapp/send.ts")),
  "Ambiguous WhatsApp send responses must not trigger automatic retries or automatic wallet refunds.")

for (const route of ["app/api/admin/message-jobs/route.ts", "app/api/admin/automation-runs/route.ts", "app/api/admin/delivery-health/route.ts"]) {
  check(read(route).includes("assertAdminSession"), `${route} must require Super Admin authorization.`)
}
check(!/select:\s*\{[^}]*\b(?:content|payload|phone)\b/.test(read("app/api/admin/message-jobs/route.ts")),
  "Super Admin queue summaries must not expose WhatsApp message payloads or recipient phone numbers.")
check(!/googleAdsConnection\.update\([^\n]*lastSuccessfulSyncAt/.test(read("app/api/google-ads/connection/route.ts")),
  "Google Ads account-access checks must not be recorded as successful data syncs.")
check(/getGoogleAdsInsight[\s\S]*googleAdsConnection\.updateMany[\s\S]*lastSuccessfulSyncAt/.test(read("lib/google-ads/api.ts")),
  "Google Ads sync timestamps must be written after a successful insights query.")
check(/authorizationPurpose === "META_ADS"/.test(read("app/api/integrations/health/route.ts")),
  "Meta Ads health must not use a WhatsApp connection timestamp as an Ads sync timestamp.")

try {
  assert.equal(failures.length, 0, failures.join("\n"))
  console.log("Release safety checks passed.")
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
