"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { Notice, primaryButton, secondaryButton } from "@/components/onboarding/OnboardingShell"
import { EmbeddedSignupButton, type EmbeddedSignupConfig } from "@/components/onboarding/EmbeddedSignupButton"
import { MetaBusinessPortfolioPicker } from "@/components/meta/MetaBusinessPortfolioPicker"
import { scopesForCapabilities } from "@/lib/meta/scopes"

const oauthErrors: Record<string, string> = {
  meta_config_missing: "Facebook login isn't set up on this server yet.",
  meta_app_unavailable: "Meta reports that this app is unavailable to customer accounts. The ZKWAConnect team must activate it and complete Meta access requirements.",
  meta_permission_unavailable: "Meta did not grant the requested WhatsApp access. Confirm the app permissions and retry after granting them.",
  meta_redirect_mismatch: "Meta rejected the callback URL. The app administrator must register this exact environment callback in Meta.",
  meta_credentials_rejected: "Meta rejected the app credentials. The administrator must check that the app ID and secret belong together.",
  meta_temporarily_unavailable: "Meta is temporarily limiting or unable to complete this request. Wait a few minutes and retry.",
  meta_token_expired: "Your Meta authorization expired. Reconnect Facebook and grant WhatsApp access again.",
  meta_connection_failed: "Meta could not complete the connection. Check Business Portfolio and WhatsApp asset access, then retry.",
  oauth_denied: "Facebook login was cancelled or permission was declined.",
  oauth_state_invalid: "The Facebook response didn't match this browser session. Please try again.",
  oauth_state_expired: "The Facebook login took too long and expired. Please try again.",
  oauth_exchange_failed: "Meta could not complete the connection.",
  session_expired: "Your ZKWAConnect session expired. Sign in again, then connect Facebook.",
}

const permissionLabels: Record<string, string> = {
  whatsapp_business_management: "Manage your WhatsApp account and templates",
  whatsapp_business_messaging: "Send and receive WhatsApp messages",
  business_management: "See your business portfolios",
  ads_read: "Read ad performance",
  ads_management: "Create ads for you (always created paused)",
  pages_manage_ads: "Run ads from your Facebook Page",
  leads_retrieval: "Import Lead Form leads",
  pages_show_list: "List your Facebook Pages",
  pages_read_engagement: "Read Page Lead Forms",
}

export type SetupStatus = {
  account: { name: string; email: string; workspace: string; role: string; isPlatformAdmin: boolean; isSuperAdmin: boolean; providerAdminConfigured: boolean }
  onboardingRequest: {
    wabaIntent: "CREATE_OR_SELECT" | "MIGRATE" | "ISSUE_HELP"
    hasMetaPortfolio: string | null
    currentProvider: string | null
    migrationPhone: string | null
    existingWabaId: string | null
    issueType: string | null
    issueDetails: string | null
    businessName: string
    businessPhone: string | null
    businessCountry: string
    coexistenceStatus?: string | null
    coexistenceCheckedAt?: string | null
  }
  metaLogin: { ready: boolean; credentialsReady: boolean; customerOAuthTested: boolean; embeddedSignupReady: boolean; embeddedSignupConfigId: string; appId: string; missing: string[] }
  embeddedSignup: EmbeddedSignupConfig | null
  coexistence?: { requested: boolean; status: string | null; syncStatus: string; configReady: boolean } | null
  metaConnected: boolean
  meta: { name: string | null; metaUserId: string | null; connectedAt: string | null; tokenExpiresAt: string | null } | null
  metaError: string | null
  wabaCreated: boolean
  phoneVerified: boolean
  completedAt: string | null
  waba: { name: string; wabaId: string } | null
  phone: { phoneNumber: string } | null
  onboardingChecklist: {
    stages: { key: string; title: string; detail: string; status: "verified" | "failed" | "pending" | "not-started" }[]
    verifiedCount: number
    summaryStatus: "green" | "red" | "orange"
  }
  goLive: {
    approvedTemplateCount: number
    webhookSubscribed: boolean
    webhookAppName: string | null
    lastWebhookEvent: { eventType: string; receivedAt: string; status: string } | null
    testMessage: { status: string; sentAt: string | null; deliveredAt: string | null } | null
  }
}

export function useSetupStatus() {
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const reload = useCallback(async () => {
    try {
      const response = await fetch("/api/onboarding/status", { cache: "no-store" })
      if (response.status === 401) { window.location.href = `/api/auth/logout?next=${encodeURIComponent(`/login?from=${window.location.pathname}`)}`; return }
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not read setup status.")
      setStatus(body); setError("")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not read setup status.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { reload() }, [reload])
  return { status, loading, error, reload }
}

const FacebookIcon = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>

// Connect Meta: Embedded Signup (new businesses) or Facebook login (existing accounts), plus the connected state.
export function MetaConnectStep({ status, reload, returnTo, onDone, showAccount = true }: {
  status: SetupStatus | null; reload: () => Promise<void>; returnTo?: string
  onDone: (redirect: string) => void; showAccount?: boolean
}) {
  const requestedPermissions = scopesForCapabilities(["whatsapp"])
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [disconnecting, setDisconnecting] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const oauthCompletedRef = useRef(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  // The Facebook popup reports back with postMessage from our own callback page.
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.data?.type !== "zk-meta-oauth") return
      oauthCompletedRef.current = true
      setWaiting(false)
      if (event.data.ok && status?.account.isSuperAdmin && !status.metaLogin.ready) {
        setError("")
        setNotice("Facebook OAuth succeeded. Return to Super Admin Meta setup to confirm the test account is not an app role.")
        window.location.assign("/admin/meta-setup")
        return
      }
      if (event.data.ok) {
        setError(""); setNotice("Facebook connected. Loading your WhatsApp accounts…")
        reload().then(() => onDoneRef.current("/onboarding/waba-setup"))
      } else {
        setNotice("")
        setError(`${oauthErrors[event.data.error] || "Facebook login could not be completed."}${event.data.reason ? ` Meta said: “${event.data.reason}”` : ""}`)
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
  }, [reload, status?.account.isSuperAdmin, status?.metaLogin.ready])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get("error")
    if (!code) return
    const reason = params.get("reason")
    setError(`${oauthErrors[code] || "Facebook login could not be completed."}${reason ? ` Meta said: “${reason}”` : ""}`)
    window.history.replaceState(null, "", window.location.pathname)
  }, [])

  async function disconnect() {
    if (!window.confirm("Disconnect Meta from this workspace? Sending and receiving WhatsApp messages will stop until you reconnect.")) return
    setDisconnecting(true); setError(""); setNotice("")
    try {
      const response = await fetch("/api/meta/disconnect", { method: "POST" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not disconnect Meta.")
      setNotice(body.message)
      await reload()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not disconnect Meta.") }
    finally { setDisconnecting(false) }
  }

  if (!status) return <p style={{ fontSize: 13, color: "#64748b" }}>Checking your Meta connection…</p>
  // Keep OAuth closed for every workspace until this exact Meta app has passed
  // the operator's customer-access verification. An app-role admin login cannot
  // establish that external customers are allowed to authorize the app.
  const ready = status.metaLogin.ready
  const tokenAppId = status.metaError?.match(/not authorized application\s+(\d+)/i)?.[1] || null
  const tokenAppMismatch = Boolean(tokenAppId && status.metaLogin.appId && tokenAppId !== status.metaLogin.appId)
  const canManage = ["OWNER", "ADMIN"].includes(status.account.role)
  // Ask for the WhatsApp bundle at signup. Ads and Instagram have their own
  // connection controls and request their additional scopes when enabled.
  const oauthParams = new URLSearchParams({ capability: "whatsapp" })
  if (!ready && status.account.isSuperAdmin) {
    oauthParams.set("returnTo", "/admin/meta-setup")
    oauthParams.set("readinessTest", "1")
  } else if (returnTo) oauthParams.set("returnTo", returnTo)
  const oauthHref = `/api/meta/oauth/start?${oauthParams.toString()}`
  const facebookButtonLabel = waiting ? "Waiting for Facebook..." : !ready && status.account.isSuperAdmin ? "Run provider OAuth readiness test" : status.metaError ? "Reconnect with Facebook" : "Continue with Facebook"

  // Opens Facebook login in a centred popup; falls back to a full-page redirect if popups are blocked.
  function openFacebook() {
    const width = 600, height = 720
    const left = Math.max(0, window.screenX + (window.outerWidth - width) / 2)
    const top = Math.max(0, window.screenY + (window.outerHeight - height) / 2)
    const popup = window.open(`${oauthHref}${oauthHref.includes("?") ? "&" : "?"}popup=1`, "zk-facebook-login",
      `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`)
    if (!popup) { window.location.href = oauthHref; return }
    oauthCompletedRef.current = false
    popup.focus(); setWaiting(true); setError(""); setNotice("")
    const timer = window.setInterval(() => {
      if (popup.closed) {
        window.clearInterval(timer)
        setWaiting(false)
        if (!oauthCompletedRef.current) setError("Facebook closed before returning to ZKWAConnect. If the popup showed ‘App not active’, Meta has blocked this app; the platform administrator must reactivate it in Meta Developer Console. No connection was saved.")
      }
    }, 500)
  }

  return <div>
    {showAccount && <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 14px", background: "#f8fafc",
      border: "1px solid #e2e8f0", borderRadius: 10, marginBottom: 18, fontSize: 12, color: "#475569" }}>
      <span style={{ width: 28, height: 28, borderRadius: "50%", background: "#075E54", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 12 }}>
        {(status.account.name || status.account.email)[0]?.toUpperCase()}</span>
      <span>Signed in as <strong style={{ color: "#0f172a" }}>{status.account.name}</strong> ({status.account.email}) · Workspace <strong style={{ color: "#0f172a" }}>{status.account.workspace}</strong></span>
      <a href="/api/auth/logout?next=/login" style={{ marginLeft: "auto", color: "#075E54", fontWeight: 700, textDecoration: "none" }}>Not you? Sign out</a>
    </div>}

    {error && <Notice>{error}</Notice>}
    {notice && <Notice tone="success">{notice}</Notice>}
    {status.metaError && <Notice tone="warning"><strong>Saved Meta connection needs repair.</strong> {status.metaError}{tokenAppMismatch
      ? ` This token was issued for Meta app ${tokenAppId}, but this environment is configured for app ${status.metaLogin.appId}. Reconnect with the configured app after Meta activates it.`
      : " Connect Facebook again after confirming that the configured Meta app is active and approved for customer access."} Google sign-in does not grant Meta permissions.</Notice>}
    {!status.metaLogin.ready && <Notice tone="warning">
      <strong>{status.metaLogin.credentialsReady ? "Provider Meta access is not ready for customer onboarding." : "Meta login configuration is incomplete."}</strong>{" "}
      {status.account.isSuperAdmin
        ? <>Customer OAuth remains closed until the listed provider checks pass: {status.metaLogin.missing.join("; ") || "review the Meta setup checks"}. Run the provider OAuth readiness test from this page or open <a href="/admin/meta-setup" style={{ color: "#b45309", fontWeight: 700 }}>Super Admin / Meta app setup</a>.</>
        : status.account.isPlatformAdmin
        ? <>The SaaS Super Admin must complete the provider checks: {status.metaLogin.missing.join("; ") || "review the Meta setup checks"}. Escalate this to the platform owner; tenant users cannot authorize the shared provider app.</>
        : <>{status.account.providerAdminConfigured
          ? "Your workspace is not the cause. The ZKWAConnect provider connection is still being verified, so retrying Facebook login will not help yet. Continue into your workspace while the platform owner resolves the provider gate."
          : "Your workspace is saved, but ZKWAConnect's platform owner setup has not been completed. The platform owner must finish the one-time Super Admin setup and configure the Meta provider connection. You can still continue into your workspace."}
          {!status.account.isPlatformAdmin && <div style={{ marginTop: 10 }}><a href="/app/dashboard" style={{ display: "inline-block", background: "#075E54", color: "#fff", padding: "9px 14px", borderRadius: 8, fontWeight: 800, textDecoration: "none" }}>Continue to workspace</a></div>}</>}
    </Notice>}

    {status.metaConnected && status.meta ? (
      <div style={{ border: "1.5px solid #bbf7d0", background: "#f0fdf4", borderRadius: 12, padding: 20, marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <span style={{ width: 48, height: 48, borderRadius: "50%", background: "#1877F2", display: "grid", placeItems: "center", flexShrink: 0 }}><FacebookIcon /></span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#14532d" }}>✓ Connected as {status.meta.name || "your Facebook account"}</div>
            <div style={{ fontSize: 12, color: "#166534", marginTop: 2 }}>
              Verified with Meta just now{status.meta.connectedAt ? ` · connected ${new Date(status.meta.connectedAt).toLocaleDateString()}` : ""}
              {status.meta.tokenExpiresAt ? ` · access valid until ${new Date(status.meta.tokenExpiresAt).toLocaleDateString()}` : " · no expiry"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
          <button type="button" onClick={() => onDone("/onboarding/waba-setup")} style={primaryButton}>Choose WhatsApp account →</button>
          {ready && <button type="button" onClick={openFacebook} disabled={waiting} style={secondaryButton}>{waiting ? "Waiting for Facebook…" : "Reconnect / switch account"}</button>}
          {canManage && <button type="button" onClick={disconnect} disabled={disconnecting} style={{ ...secondaryButton, color: "#b91c1c", borderColor: "#fecaca" }}>
            {disconnecting ? "Disconnecting…" : "Disconnect"}</button>}
        </div>
        <MetaBusinessPortfolioPicker />
      </div>
    ) : (
      <div style={{ display: "grid", gap: 14, gridTemplateColumns: status.embeddedSignup ? "repeat(auto-fit,minmax(min(100%,260px),1fr))" : "1fr", marginBottom: 20 }}>
        {status.coexistence?.requested && <Notice tone="success"><strong>Business App Coexistence requested.</strong> Keep the WhatsApp Business App active. Meta will show eligibility and supported sync options in the coexistence signup flow.</Notice>}
        {!status.embeddedSignup && ready && <Notice tone="warning"><strong>New-business Embedded Signup is not configured in this environment.</strong> You may connect an existing WhatsApp Business Account, but self-serve creation of a new WABA is unavailable until Super Admin configures a real WhatsApp Embedded Signup ID.</Notice>}
        {status.embeddedSignup && <div style={{ border: "2px solid #25D366", borderRadius: 12, padding: 18, background: "#f0fdf4" }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#15803d", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 6 }}>{status.coexistence?.requested ? "Official Business App coexistence" : "Recommended for new businesses"}</div>
          <div style={{ fontFamily: "Sora,sans-serif", fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{status.coexistence?.requested ? "Continue with Meta Coexistence" : "Embedded Signup"}</div>
          <p style={{ fontSize: 12, color: "#475569", lineHeight: 1.6, margin: "0 0 14px" }}>In Meta&apos;s popup, create or pick your Business Manager, WhatsApp account and phone number,
            and verify the number — all in one go.</p>
          <EmbeddedSignupButton config={status.embeddedSignup}
            onError={message => { setNotice(""); setError(message) }}
            onDone={result => { setError(""); setNotice([result.message, ...(result.warnings || [])].filter(Boolean).join(" ")); reload().then(() => onDone(result.redirect)) }} />
        </div>}
        <div style={{ border: "1.5px solid #e2e8f0", borderRadius: 14, padding: "24px 22px", background: "#fff", maxWidth: 440,
          justifySelf: status.embeddedSignup ? "stretch" : "center", width: "100%", boxSizing: "border-box", boxShadow: "0 4px 20px rgba(15,23,42,.06)" }}>
          {status.embeddedSignup && <div style={{ fontSize: 11, fontWeight: 800, color: "#1d4ed8", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 8 }}>Already have a WhatsApp account?</div>}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
            <span style={{ width: 34, height: 34, borderRadius: 9, background: "linear-gradient(145deg,#128C7E,#075E54)", display: "grid", placeItems: "center",
              fontFamily: "Arial", fontWeight: 900, fontSize: 13, flexShrink: 0 }}><span><span style={{ color: "#fff" }}>Z</span><span style={{ color: "#25D366" }}>K</span></span></span>
            <div style={{ fontFamily: "Sora,sans-serif", fontSize: 17, fontWeight: 700 }}>{!ready && status.account.isSuperAdmin ? "Test customer access for the Meta provider app" : "Connect WhatsApp with Facebook"}</div>
          </div>
          <p style={{ fontSize: 12, color: "#64748b", lineHeight: 1.6, margin: "0 0 18px" }}>
            Use the account that manages your Meta Business Suite. Facebook opens in a popup — ZKWAConnect never sees your password.</p>
          <div style={{ display: "grid", gap: 10 }}>
            {(ready || status.account.isSuperAdmin) ? <button type="button" onClick={openFacebook} disabled={waiting}
              style={{ ...primaryButton, width: "100%", background: ready ? "#1877F2" : "#b45309", cursor: "pointer", opacity: waiting ? .75 : 1 }}>
              <FacebookIcon />{facebookButtonLabel}
            </button> : <div role="status" style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", boxSizing: "border-box", borderRadius: 10, padding: "13px 15px", background: "#fff7ed", border: "1px solid #fed7aa", color: "#9a3412", fontSize: 12, lineHeight: 1.5 }}>
              <span aria-hidden="true" style={{ fontSize: 18 }}>!</span>
              <span><strong>Facebook connection is pending.</strong> ZKWAConnect will enable this after its provider Meta access is ready. Use Continue to workspace above for now.</span>
            </div>}
          </div>
          {waiting && <p style={{ fontSize: 12, color: "#475569", margin: "12px 0 0" }}>Finish logging in in the Facebook window. Don&apos;t see it?{" "}
            <a href={oauthHref} style={{ color: "#1877F2", fontWeight: 700 }}>Continue in this tab</a></p>}
          <p style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.6, margin: "14px 0 0" }}>
            WhatsApp Business API access is granted through Facebook login. You can remove access anytime in your Meta business settings or with <strong>Disconnect</strong>.</p>
        </div>
      </div>
    )}

    <details style={{ borderTop: "1px solid #e2e8f0", paddingTop: 14 }}>
      <summary style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: ".06em", cursor: "pointer" }}>WhatsApp permissions requested ({requestedPermissions.length})</summary>
      <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
        {requestedPermissions.map(item => <div key={item.scope} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "#334155" }}>
          <span aria-hidden="true" style={{ color: "#25D366", fontWeight: 800 }}>✓</span>
          <span style={{ flex: 1 }}>{permissionLabels[item.scope] || item.purpose}</span>
          <code style={{ fontSize: 10, background: item.scope.startsWith("whatsapp") ? "#dcfce7" : "#dbeafe", color: item.scope.startsWith("whatsapp") ? "#075E54" : "#1d4ed8",
            borderRadius: 20, padding: "2px 8px" }}>{item.scope}</code>
        </div>)}
      </div>
      <p style={{ fontSize: 11, color: "#64748b", lineHeight: 1.5, margin: "10px 0 0" }}>Advertising and Instagram permissions are not requested here. Connect those capabilities separately when you choose to use them.</p>
    </details>
  </div>
}
