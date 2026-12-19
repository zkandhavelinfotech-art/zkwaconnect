const PLACEHOLDER = /your-|replace-with|example|changeme/i

// Whether this server can run "Continue with Facebook". The admin Meta setup page has the detailed checks.
export function metaLoginConfig() {
  const appId = process.env.META_APP_ID || ""
  const appSecret = process.env.META_APP_SECRET || ""
  const encryptionKey = process.env.ENCRYPTION_KEY || ""
  const missing: string[] = []
  if (!/^\d{10,20}$/.test(appId)) missing.push("META_APP_ID")
  if (!appSecret || PLACEHOLDER.test(appSecret)) missing.push("META_APP_SECRET")
  if (encryptionKey.length < 32 || PLACEHOLDER.test(encryptionKey)) missing.push("ENCRYPTION_KEY")
  const credentialsReady = missing.length === 0
  // Meta does not provide an API check for live Login eligibility/Advanced
  // Access. Require an operator to record a successful customer-role OAuth test
  // for this exact app; validating the app-secret pair alone is not enough.
  const customerOAuthTested = Boolean(appId && process.env.META_APP_CUSTOMER_OAUTH_TESTED_ID === appId)
  if (credentialsReady && !customerOAuthTested) missing.push("successful non-app-role customer OAuth test (Super Admin)")
  const embeddedSignupConfigId = process.env.NEXT_PUBLIC_META_CONFIG_ID || ""
  const embeddedSignupReady = /^\d{5,25}$/.test(embeddedSignupConfigId) && !PLACEHOLDER.test(embeddedSignupConfigId)
  return { ready: credentialsReady && customerOAuthTested, credentialsReady, customerOAuthTested, embeddedSignupReady, embeddedSignupConfigId, appId, missing }
}
