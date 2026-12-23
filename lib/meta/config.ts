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
  // Meta does not expose Live mode, Tech Provider verification or Advanced
  // Access as reliable app-token checks. Require explicit operator attestations
  // tied to the exact app ID, in addition to a successful customer-role test.
  const appLiveConfirmed = Boolean(appId && process.env.META_APP_LIVE_CONFIRMED_ID === appId)
  const techProviderVerified = Boolean(appId && process.env.META_TECH_PROVIDER_VERIFIED_ID === appId)
  const advancedAccessApproved = Boolean(appId && process.env.META_ADVANCED_ACCESS_APPROVED_ID === appId)
  const customerOAuthTested = Boolean(appId && process.env.META_APP_CUSTOMER_OAUTH_TESTED_ID === appId)
  if (!appLiveConfirmed) missing.push("Meta app Live mode confirmed for this app ID")
  if (!techProviderVerified) missing.push("Meta Tech Provider access verification confirmed for this app ID")
  if (!advancedAccessApproved) missing.push("Advanced Access approval confirmed for required permissions on this app ID")
  if (credentialsReady && !customerOAuthTested) missing.push("successful non-app-role customer OAuth test (Super Admin)")
  const embeddedSignupConfigId = process.env.NEXT_PUBLIC_META_CONFIG_ID || ""
  const embeddedSignupReady = /^\d{5,25}$/.test(embeddedSignupConfigId) && !PLACEHOLDER.test(embeddedSignupConfigId)
  return { ready: credentialsReady && appLiveConfirmed && techProviderVerified && advancedAccessApproved && customerOAuthTested,
    credentialsReady, appLiveConfirmed, techProviderVerified, advancedAccessApproved, customerOAuthTested,
    embeddedSignupReady, embeddedSignupConfigId, appId, missing }
}
