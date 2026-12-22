"use client"

import { useCallback, useEffect, useState } from "react"
import { MetaDefaultAssetsPicker } from "@/components/meta/MetaDefaultAssetsPicker"
import { MetaBusinessPortfolioPicker } from "@/components/meta/MetaBusinessPortfolioPicker"

type Account = { id: string; name: string; account_status?: number }
type Data = {
  appReady: boolean
  canAttemptOAuth: boolean
  customerOAuthVerified: boolean
  connected: boolean
  tokenValid: boolean
  grantedPermissions: string[]
  missingPermissions: string[]
  adAccounts: Account[]
  reportingReady: boolean
  campaignManagementReady: boolean
  adsLastSyncedAt: string | null
  message: string
  checkedAt: string
  appSetupMissing: string[]
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #dbe5e3", borderTop: "3px solid #075e54", borderRadius: 8, padding: 20, marginBottom: 18 }
const primary: React.CSSProperties = { display: "inline-block", border: 0, borderRadius: 6, padding: "9px 14px", background: "#075e54", color: "#fff", fontSize: 12, fontWeight: 700, textDecoration: "none" }
const statusColors = { good: { color: "#166534", bg: "#f0fdf4", border: "#bbf7d0" }, warn: { color: "#92400e", bg: "#fffbeb", border: "#fde68a" }, bad: { color: "#991b1b", bg: "#fef2f2", border: "#fecaca" } }

function oauthMessage(code: string, reason: string) {
  if (code === "meta_app_unavailable") return "Meta customer access is not verified for this app yet. A SaaS administrator must activate the Meta app and verify customer OAuth before tenant accounts can connect."
  if (code === "meta_config_missing") return "Meta app credentials or token encryption setup are missing in this environment."
  if (code === "access_denied" || code === "user_denied") return "Facebook login was cancelled or permission was declined. No new Ads access was saved."
  if (code) return `Meta connection did not finish (${code.replaceAll("_", " ")}). ${reason}`.trim()
  return reason
}

export function MetaAdsConnectionCard() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch("/api/meta/ads/connection-status", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not check Meta Ads access.")
      setData(body)
      setError("")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not check Meta Ads access.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const code = query.get("error") || ""
    const reason = query.get("reason") || ""
    refresh().finally(() => { if (code) setError(oauthMessage(code, reason)) })
  }, [refresh])

  const configured = Boolean(data?.appReady)
  const canAttemptOAuth = Boolean(data?.canAttemptOAuth)
  const reportingReady = Boolean(data?.reportingReady)
  const managementReady = Boolean(data?.campaignManagementReady)
  const tone = reportingReady ? statusColors.good : data?.connected ? statusColors.warn : statusColors.bad
  return <section aria-labelledby="meta-ads-connect-title" style={card}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div>
        <h2 id="meta-ads-connect-title" style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: "0 0 5px", color: "#0f172a" }}>Meta Ads account</h2>
        <p style={{ fontSize: 12, color: "#64748b", margin: 0, lineHeight: 1.55, maxWidth: 680 }}>Connect an ad account separately from WhatsApp setup. ZKWAConnect requests Meta Ads permissions, then limits visible accounts to this workspace.</p>
      </div>
      <button type="button" onClick={refresh} disabled={loading} style={{ border: "1px solid #cbd5d3", borderRadius: 6, padding: "7px 10px", background: "#fff", color: "#075e54", fontSize: 12, fontWeight: 700, cursor: loading ? "wait" : "pointer" }}>{loading ? "Checking…" : "Refresh status"}</button>
    </div>

    {error && <div role="alert" style={{ marginTop: 12, padding: 10, borderRadius: 6, border: `1px solid ${statusColors.bad.border}`, background: statusColors.bad.bg, color: statusColors.bad.color, fontSize: 12, lineHeight: 1.5 }}>{error}</div>}
    {data && <>
      <div role="status" style={{ marginTop: 12, padding: 10, borderRadius: 6, border: `1px solid ${tone.border}`, background: tone.bg, color: tone.color, fontSize: 12, lineHeight: 1.5 }}>
        <strong>{managementReady ? "Meta Ads connected" : reportingReady ? "Meta Ads reporting connected" : data.connected ? "Meta connected; Ads access incomplete" : configured ? "Meta Ads not connected" : "Meta app unavailable"}</strong> — {data.message}
      </div>
      {data.tokenValid && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 8, marginTop: 10 }}>
        <div style={{ border: `1px solid ${reportingReady ? statusColors.good.border : statusColors.warn.border}`, background: reportingReady ? statusColors.good.bg : statusColors.warn.bg, color: reportingReady ? statusColors.good.color : statusColors.warn.color, borderRadius: 6, padding: "8px 10px", fontSize: 11 }}><strong>Reporting:</strong> {reportingReady ? "Ready" : "Needs ads_read and an accessible ad account"}</div>
        <div style={{ border: `1px solid ${managementReady ? statusColors.good.border : statusColors.warn.border}`, background: managementReady ? statusColors.good.bg : statusColors.warn.bg, color: managementReady ? statusColors.good.color : statusColors.warn.color, borderRadius: 6, padding: "8px 10px", fontSize: 11 }}><strong>Campaign management:</strong> {managementReady ? "Ready" : "Needs additional approved Meta permissions"}</div>
      </div>}
      {!configured && <p style={{ margin: "9px 0 0", fontSize: 11, color: "#92400e", lineHeight: 1.5 }}>Customer sign-in is blocked until the SaaS owner activates the configured Meta app and verifies a customer-role OAuth test. Retrying from this workspace cannot clear that provider-side block.</p>}
      {data.connected && data.missingPermissions.length > 0 && <p style={{ margin: "9px 0 0", fontSize: 11, color: "#92400e" }}>Missing Meta permissions: {data.missingPermissions.join(", ")}</p>}
      {data.adAccounts.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>{data.adAccounts.map(account => <span key={account.id} style={{ border: "1px solid #dbe5e3", borderRadius: 999, padding: "4px 9px", fontSize: 11, color: "#334155", background: "#f8fafc" }}>{account.name} · {account.id}</span>)}</div>}
      {data.tokenValid && <div style={{ marginTop: 10, fontSize: 10.5, color: "#64748b" }}>Last successful Ads insights sync: {data.adsLastSyncedAt ? new Date(data.adsLastSyncedAt).toLocaleString() : "Not recorded yet. Run Sync insights from Ads operations."}</div>}
    </>}
    {error && !data && <p style={{ margin: "9px 0 0", fontSize: 11, color: "#64748b" }}>Status check is unavailable. The connect button still uses the workspace’s Meta OAuth flow.</p>}
    {!managementReady && <div style={{ marginTop: 12 }}>
      {canAttemptOAuth ? <a href="/api/meta/oauth/start?capability=ads&returnTo=%2Fapp%2Fintegrations" style={primary}>{configured ? "Connect Meta Ads" : "Test Meta Ads connection"}</a> : <button type="button" disabled style={{ ...primary, opacity: 0.55, cursor: "not-allowed" }}>Connect Meta Ads unavailable</button>}
      <div style={{ marginTop: 8, fontSize: 10.5, color: "#64748b", lineHeight: 1.5 }}>Meta login opens securely. Choose the Facebook account with access to the client’s Business Portfolio and ad account; then refresh this status. Campaign access also depends on Meta permissions and the account’s asset assignment.</div>
    </div>}
    {data?.tokenValid && <div style={{ marginTop: 14, display: "grid", gap: 10 }}><MetaBusinessPortfolioPicker /><MetaDefaultAssetsPicker /></div>}
    {data && <div style={{ marginTop: 9, fontSize: 10, color: "#94a3b8" }}>Checked {new Date(data.checkedAt).toLocaleString()}</div>}
  </section>
}
