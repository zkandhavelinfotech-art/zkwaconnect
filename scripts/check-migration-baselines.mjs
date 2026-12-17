import fs from "node:fs"
import path from "node:path"

const histories = [
  { directory: "prisma/migrations", provider: "postgresql", schema: "prisma/schema.prisma", baselineSchema: "prisma/baselines/202612170001_schema.prisma" },
  { directory: "prisma/migrations-mysql", provider: "mysql", schema: "prisma/schema.mysql.prisma", baselineSchema: "prisma/baselines/202612170001_schema.mysql.prisma" },
]
const baseline = "202612170001_baseline"
const firstUpgrade = "202612170002_inbound_message_receipts"
const secondUpgrade = "202612170003_google_ads_login_customer"
const thirdUpgrade = "202612170004_automation_executions"
const fourthUpgrade = "202612170005_workspace_regional_preferences"
const fifthUpgrade = "202612170006_agency_account_limits"
const sixthUpgrade = "202612170007_integration_sync_and_safe_automation_retry"
const seventhUpgrade = "202612170008_basic_starter_pricing"
const failures = []
for (const history of histories) {
  const lock = path.join(history.directory, "migration_lock.toml")
  const sql = path.join(history.directory, baseline, "migration.sql")
  if (!fs.existsSync(lock) || !fs.readFileSync(lock, "utf8").includes(`provider = "${history.provider}"`))
    failures.push(`${history.directory} must declare provider ${history.provider}`)
  if (!fs.existsSync(sql) || fs.statSync(sql).size < 1000)
    failures.push(`${sql} is missing or too small to represent a schema baseline`)
  const upgrade = path.join(history.directory, firstUpgrade, "migration.sql")
  if (!fs.existsSync(upgrade) || fs.statSync(upgrade).size < 100)
    failures.push(`${upgrade} is missing or too small to represent the first upgrade migration`)
  const googleAdsUpgrade = path.join(history.directory, secondUpgrade, "migration.sql")
  if (!fs.existsSync(googleAdsUpgrade) || !fs.readFileSync(googleAdsUpgrade, "utf8").includes("loginCustomerId"))
    failures.push(`${googleAdsUpgrade} must add the optional Google Ads manager account column`)
  const automationUpgrade = path.join(history.directory, thirdUpgrade, "migration.sql")
  if (!fs.existsSync(automationUpgrade) || !fs.readFileSync(automationUpgrade, "utf8").includes("automation_executions"))
    failures.push(`${automationUpgrade} must create the automation execution history table`)
  const regionalUpgrade = path.join(history.directory, fourthUpgrade, "migration.sql")
  if (!fs.existsSync(regionalUpgrade) || !fs.readFileSync(regionalUpgrade, "utf8").includes("locale"))
    failures.push(`${regionalUpgrade} must add the workspace locale preference`)
  const agencyUpgrade = path.join(history.directory, fifthUpgrade, "migration.sql")
  const agencySql = fs.existsSync(agencyUpgrade) ? fs.readFileSync(agencyUpgrade, "utf8") : ""
  if (!agencySql.includes("agencyMonthlyBudget") || !agencySql.includes("maxClients") || !agencySql.includes("maxAdAccounts"))
    failures.push(`${agencyUpgrade} must upgrade agency budget and client/account limits`)
  const integrationUpgrade = path.join(history.directory, sixthUpgrade, "migration.sql")
  const integrationSql = fs.existsSync(integrationUpgrade) ? fs.readFileSync(integrationUpgrade, "utf8") : ""
  for (const field of ["lastSuccessfulSyncAt", "retrySafe"])
    if (!integrationSql.includes(field)) failures.push(`${integrationUpgrade} must add ${field}`)
  const pricingUpgrade = path.join(history.directory, seventhUpgrade, "migration.sql")
  if (!fs.existsSync(pricingUpgrade) || !fs.readFileSync(pricingUpgrade, "utf8").includes("maxWorkflows"))
    failures.push(`${pricingUpgrade} must add the workflow/chatbot plan limit`)
  if (!fs.existsSync(history.schema)) failures.push(`${history.schema} is missing`)
  if (!fs.existsSync(history.baselineSchema)) failures.push(`${history.baselineSchema} is missing`)
  else {
    const oldSchema = fs.readFileSync(history.baselineSchema, "utf8")
    if (/agencyMonthlyBudget|maxClients|maxAdAccounts/.test(oldSchema))
      failures.push(`${history.baselineSchema} must represent the pre-agency-limits schema so the upgrade is exercised`)
  }
}
if (failures.length) {
  console.error(failures.join("\n"))
  process.exit(1)
}
console.log("PostgreSQL and MySQL baseline and upgrade migrations are present.")
