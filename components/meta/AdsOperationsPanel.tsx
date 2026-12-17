"use client"

import { useEffect, useState } from "react"

type Health = { eligibility: { accountActive: boolean; fundingConfigured: boolean; spendCapReached: boolean; permissionHealthy: boolean; canPublish: boolean }; missingPermissions: string[]; pixels: { id: string; name?: string }[]; campaigns: { id: string; name?: string; status?: string; effective_status?: string }[]; approvals: Record<string, { adAccountId: string; approvedAt: string; approvedBy: string }>; creatives: { id: string; name: string }[]; insights: { fetchedAt?: string; records?: number } | null }

export function AdsOperationsPanel({ adAccountId }: { adAccountId: string }) {
  const [data, setData] = useState<Health | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false)
  const [creativeName, setCreativeName] = useState(""), [creativeUrl, setCreativeUrl] = useState("")
  const load = async () => { if (!adAccountId) return; try { const r = await fetch(`/api/meta/ads/ops?adAccountId=${encodeURIComponent(adAccountId)}`, { cache: "no-store" }); const b = await r.json(); if (!r.ok) throw new Error(b.error); setData(b); setError("") } catch (e) { setError(e instanceof Error ? e.message : "Could not load ad health.") } }
  useEffect(() => { load() }, [adAccountId])
  const post = async (body: unknown) => { setBusy(true); try { const r = await fetch("/api/meta/ads/ops", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const b = await r.json(); if (!r.ok) throw new Error(b.error); await load(); return b } catch (e) { setError(e instanceof Error ? e.message : "Ads operation failed.") } finally { setBusy(false) } }
  if (!adAccountId) return null
  const checks = data ? [["Account active", data.eligibility.accountActive], ["Funding ready", data.eligibility.fundingConfigured], ["Permissions healthy", data.eligibility.permissionHealthy], ["Spend cap available", !data.eligibility.spendCapReached]] : []
  return <section style={{ marginBottom: 18, padding: 18, border: "1px solid #cbd5e1", borderRadius: 10, background: "#fff" }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}><div><h2 style={{ margin: 0, fontSize: 15, color: "#0f172a" }}>Ads automation readiness</h2><p style={{ margin: "4px 0 0", fontSize: 12, color: "#64748b" }}>Live Meta asset health, reusable creatives and reconciled Insights. No estimated metrics.</p></div><button onClick={() => post({ action: "sync_insights", adAccountId })} disabled={busy} style={button}>{busy ? "Syncing…" : "Sync Insights"}</button></div>
    {error && <p style={{ color: "#b91c1c", fontSize: 12 }}>{error}</p>}
    {data && <><div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>{checks.map(([label, ok]) => <span key={String(label)} style={{ padding: "5px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: ok ? "#dcfce7" : "#fee2e2", color: ok ? "#166534" : "#991b1b" }}>{ok ? "✓" : "!"} {label}</span>)}</div>
      {!data.eligibility.canPublish && <p style={{ fontSize: 12, color: "#92400e" }}>Publishing is blocked until readiness is green. Missing permissions: {data.missingPermissions.join(", ") || "none"}.</p>}
      <p style={{ fontSize: 11, color: "#64748b" }}>Insights: {data.insights?.fetchedAt ? `Meta sync ${new Date(data.insights.fetchedAt).toLocaleString()} · ${data.insights.records} records` : "Not synced"}. Pixels: {data.pixels.length}.</p>
      {data.campaigns.length > 0 && <div style={{ marginTop: 16, borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
        <h3 style={{ margin: "0 0 8px", fontSize: 13, color: "#0f172a" }}>Campaign approval and delivery</h3>
        <div style={{ display: "grid", gap: 7 }}>
          {data.campaigns.map(campaign => {
            const status = (campaign.effective_status || campaign.status || "UNKNOWN").toUpperCase()
            const approved = data.approvals[campaign.id]?.adAccountId === adAccountId
            const canPause = status === "ACTIVE"
            const canActivate = status === "PAUSED" && approved && data.eligibility.canPublish
            return <div key={campaign.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "8px 10px", border: "1px solid #e2e8f0", borderRadius: 7 }}>
              <div style={{ minWidth: 180 }}><strong style={{ fontSize: 12, color: "#0f172a" }}>{campaign.name || campaign.id}</strong><div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>{status} · {approved ? "Approved for this ad account" : "Approval required before activation"}</div></div>
              <div style={{ display: "flex", gap: 6 }}>
                {!approved && status !== "ACTIVE" && <button type="button" disabled={busy} onClick={() => post({ action: "approve_campaign", adAccountId, campaignId: campaign.id })} style={button}>Approve</button>}
                {(canPause || canActivate) && <button type="button" disabled={busy || (!canPause && !canActivate)} onClick={() => post({ action: "set_lifecycle", adAccountId, campaignId: campaign.id, status: canPause ? "PAUSED" : "ACTIVE" })} style={button}>{canPause ? "Pause" : "Activate"}</button>}
                {status === "PAUSED" && approved && !data.eligibility.canPublish && <span style={{ fontSize: 10, color: "#92400e", alignSelf: "center" }}>Account readiness required</span>}
              </div>
            </div>
          })}
        </div>
      </div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}><label style={label}>Creative name<input value={creativeName} onChange={e => setCreativeName(e.target.value)} style={input} /></label><label style={label}>HTTPS image URL<input value={creativeUrl} onChange={e => setCreativeUrl(e.target.value)} style={input} /></label><button disabled={busy || !creativeName || !creativeUrl} onClick={() => post({ action: "save_creative", adAccountId, creative: { name: creativeName, format: "IMAGE", primaryText: creativeName, mediaUrl: creativeUrl, callToAction: "LEARN_MORE" } }).then(() => { setCreativeName(""); setCreativeUrl("") })} style={button}>Save creative</button></div>
      {data.creatives.length > 0 && <p style={{ fontSize: 11, color: "#475569" }}>Creative library: {data.creatives.map(item => item.name).join(" · ")}</p>}</>}
  </section>
}
const button: React.CSSProperties = { background: "#075e54", color: "#fff", border: 0, borderRadius: 6, padding: "8px 11px", fontSize: 12, fontWeight: 700, cursor: "pointer" }
const label: React.CSSProperties = { display: "grid", gap: 4, fontSize: 11, color: "#475569", fontWeight: 700 }
const input: React.CSSProperties = { width: 190, border: "1px solid #cbd5e1", borderRadius: 6, padding: "7px 8px" }
