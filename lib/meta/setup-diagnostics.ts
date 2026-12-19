import { MetaApiError } from "@/lib/meta/graph"

export type MetaSetupDiagnostic = { code: string; message: string; referenceId?: string }

/** Convert provider errors into safe customer guidance; never echo raw OAuth error text. */
export function diagnoseMetaOAuthFailure(error: unknown): MetaSetupDiagnostic {
  const raw = error instanceof Error ? error.message : String(error || "")
  const lower = raw.toLowerCase()
  const meta = error instanceof MetaApiError ? error : null
  const code = meta?.code
  const traceId = meta?.traceId
  const reference = traceId ? { referenceId: traceId } : {}

  if (code === 10 || code === 200 || /permission.*(denied|declined|not granted)|access.*not granted/.test(lower)) {
    return { code: "meta_permission_unavailable", message: "Meta did not grant the requested WhatsApp access. Confirm the app has the required WhatsApp permissions and that you granted them during login, then reconnect.", ...reference }
  }
  if (/app.{0,40}(not[ _-]*active|inactive|unavailable|not[ _-]*currently[ _-]*accessible|not[ _-]*accessible)|app is currently unavailable|app.*not available|not accessible.*app/.test(lower)) {
    return { code: "meta_app_unavailable", message: "Meta reports that this app is unavailable to your account. The ZKWAConnect team must activate the app and complete Meta access requirements before customer login can continue.", ...reference }
  }
  if (/redirect_uri|redirect uri|url blocked|not allowed by the app/.test(lower)) {
    return { code: "meta_redirect_mismatch", message: "Meta rejected this callback address. The app administrator must add the exact callback URL for this environment in Meta App settings.", ...reference }
  }
  if (/invalid client|invalid app id|client secret|app secret|client_id/.test(lower)) {
    return { code: "meta_credentials_rejected", message: "Meta rejected the app credentials. The administrator must use the app ID and secret from the same Meta app, then restart the service.", ...reference }
  }
  if (/user_denied|access_denied|cancelled|canceled|declined/.test(lower)) {
    return { code: "oauth_denied", message: "You cancelled Facebook login or declined a requested permission. Retry and approve the WhatsApp permissions to continue.", ...reference }
  }
  if (code === 190 || /access token.*(expired|invalid)|session.*expired/.test(lower)) {
    return { code: "meta_token_expired", message: "The saved Meta authorization has expired. Reconnect Facebook and grant the WhatsApp permissions again.", ...reference }
  }
  if (meta && (meta.httpStatus === 429 || [1, 2, 4, 17, 32, 613].includes(code || 0))) {
    return { code: "meta_temporarily_unavailable", message: "Meta is temporarily limiting or unable to complete this request. Wait a few minutes and retry.", ...reference }
  }
  if (meta && meta.httpStatus >= 500) {
    return { code: "meta_temporarily_unavailable", message: "Meta is temporarily unavailable. Wait a few minutes and retry.", ...reference }
  }
  return { code: "meta_connection_failed", message: "Meta could not complete the connection. Check that the Facebook user can access the intended Business Portfolio and WhatsApp account, then retry. Contact support if it continues.", ...reference }
}

/** Friendly guidance for errors while listing portfolio/WABA assets. */
export function diagnoseMetaAssetFailure(error: unknown): string {
  const diagnostic = diagnoseMetaOAuthFailure(error)
  if (diagnostic.code === "meta_permission_unavailable")
    return "Meta denied access to this asset. Confirm WhatsApp Business Management access is granted to the app and that your Facebook user is assigned to this Business Portfolio and WABA. Reconnect after fixing access."
  if (diagnostic.code === "meta_token_expired")
    return "Your Meta authorization expired. Reconnect Facebook, grant WhatsApp access, and reload this step."
  if (diagnostic.code === "meta_temporarily_unavailable") return diagnostic.message
  if (error instanceof MetaApiError && error.code === 100)
    return "Meta could not find or expose this asset to your account. Check the selected Portfolio/WABA and confirm your Facebook user has asset access in Meta Business Settings."
  return diagnostic.message
}
