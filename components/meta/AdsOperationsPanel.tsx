"use client"

import { useEffect, useState } from "react"

type Health = { eligibility: { accountActive: boolean; fundingConfigured: boolean; spendCapReached: boolean; permissionHealthy: boolean; canPublish: boolean }; missingPermissions: string[]; pixels: { id: string; name?: string }[]; creatives: { id: string; name: string }[]; insights: { fetchedAt?: string; records?: number } | null }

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
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}><label style={label}>Creative name<input value={creativeName} onChange={e => setCreativeName(e.target.value)} style={input} /></label><label style={label}>HTTPS image URL<input value={creativeUrl} onChange={e => setCreativeUrl(e.target.value)} style={input} /></label><button disabled={busy || !creativeName || !creativeUrl} onClick={() => post({ action: "save_creative", adAccountId, creative: { name: creativeName, format: "IMAGE", primaryText: creativeName, mediaUrl: creativeUrl, callToAction: "LEARN_MORE" } }).then(() => { setCreativeName(""); setCreativeUrl("") })} style={button}>Save creative</button></div>
      {data.creatives.length > 0 && <p style={{ fontSize: 11, color: "#475569" }}>Creative library: {data.creatives.map(item => item.name).join(" · ")}</p>}</>}
  </section>
}
const button: React.CSSProperties = { background: "#075e54", color: "#fff", border: 0, borderRadius: 6, padding: "8px 11px", fontSize: 12, fontWeight: 700, cursor: "pointer" }
const label: React.CSSProperties = { display: "grid", gap: 4, fontSize: 11, color: "#475569", fontWeight: 700 }
const input: React.CSSProperties = { width: 190, border: "1px solid #cbd5e1", borderRadius: 6, padding: "7px 8px" }
