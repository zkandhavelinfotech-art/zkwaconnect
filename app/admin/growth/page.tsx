"use client"

import { useEffect, useState } from "react"

type Growth = {
  windowDays: number; generatedAt: string
  metrics: {
    registrations: number
    registrationToConnectedNumber: { numerator: number; denominator: number; rate: number | null }
    medianMinutesToDeliveredTest: { value: number | null; sampleSize: number }
    medianMinutesToQualifiedLead: { value: number | null; sampleSize: number; definition: string }
    trialToPaid: { numerator: number; denominator: number; rate: number | null }
    monthOneRetention: { retained: number; eligible: number; rate: number | null; trackingSince: string | null }
    supportRequestsPerWorkspace: number | null
    campaignAttributedConversations: number; campaignsWithAttributedConversations: number
    acquisitionSources: { source: string; signups: number }[]
  }
}

const panel: React.CSSProperties = { background: "#172235", border: "1px solid rgba(255,255,255,.09)", borderRadius: 10, padding: 18 }
const labelStyle: React.CSSProperties = { fontSize: 11, color: "rgba(255,255,255,.58)", fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }
const valueStyle: React.CSSProperties = { fontSize: 26, fontWeight: 800, marginTop: 8, color: "#f8fafc" }
const pct = (rate: number | null) => rate === null ? "—" : `${(rate * 100).toFixed(1)}%`
const duration = (minutes: number | null) => minutes === null ? "No sample yet" : minutes < 60 ? `${minutes} min` : `${(minutes / 60).toFixed(1)} hr`

export default function AdminGrowthPage() {
  const [data, setData] = useState<Growth | null>(null)
  const [error, setError] = useState("")
  useEffect(() => { fetch("/api/admin/growth", { cache: "no-store" }).then(async response => {
    const body = await response.json()
    if (!response.ok) throw new Error(body.error || "Could not load growth metrics.")
    setData(body)
  }).catch(reason => setError(reason instanceof Error ? reason.message : "Could not load growth metrics.")) }, [])

  const metrics = data?.metrics
  const cards = [
    ["Registrations · last 30 days", metrics ? String(metrics.registrations) : "…"],
    ["Connected number conversion", metrics ? `${pct(metrics.registrationToConnectedNumber.rate)} · ${metrics.registrationToConnectedNumber.numerator}/${metrics.registrationToConnectedNumber.denominator}` : "…"],
    ["Median time to delivered test", metrics ? `${duration(metrics.medianMinutesToDeliveredTest.value)} · n=${metrics.medianMinutesToDeliveredTest.sampleSize}` : "…"],
    ["Trial to paid", metrics ? `${pct(metrics.trialToPaid.rate)} · ${metrics.trialToPaid.numerator}/${metrics.trialToPaid.denominator}` : "…"],
    ["Median time to qualified lead", metrics ? `${duration(metrics.medianMinutesToQualifiedLead.value)} · n=${metrics.medianMinutesToQualifiedLead.sampleSize}` : "…"],
    ["Support requests / workspace", metrics?.supportRequestsPerWorkspace == null ? "—" : metrics.supportRequestsPerWorkspace.toFixed(2)],
    ["CTWA conversations", metrics ? `${metrics.campaignAttributedConversations} · ${metrics.campaignsWithAttributedConversations} ad IDs` : "…"],
    ["Month-one retention", metrics ? `${pct(metrics.monthOneRetention.rate)} · ${metrics.monthOneRetention.retained}/${metrics.monthOneRetention.eligible}` : "…"],
  ]

  return <main style={{ minHeight: "100vh", background: "#0d1726", color: "#e2e8f0", fontFamily: "DM Sans, sans-serif", padding: "28px clamp(16px,4vw,48px)" }}>
    <div style={{ maxWidth: 1200, margin: "0 auto" }}>
      <a href="/admin/dashboard" style={{ color: "#6ee7b7", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>← SaaS admin</a>
      <h1 style={{ fontSize: 26, margin: "14px 0 5px" }}>Growth measurement</h1>
      <p style={{ color: "#94a3b8", fontSize: 13, margin: "0 0 20px" }}>Signup cohort and activation outcomes for the last 30 days. These are operating metrics, not revenue attribution claims.</p>
      {error && <div role="alert" style={{ ...panel, color: "#fecaca", marginBottom: 14 }}>{error}</div>}
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(215px,1fr))", gap: 12 }}>
        {cards.map(([label, value]) => <div key={label} style={panel}><div style={labelStyle}>{label}</div><div style={valueStyle}>{value}</div></div>)}
      </section>
      <section style={{ ...panel, marginTop: 14 }}>
        <h2 style={{ fontSize: 14, margin: "0 0 10px" }}>Acquisition source · registration UTMs</h2>
        {metrics?.acquisitionSources.length ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{metrics.acquisitionSources.map(item => <span key={item.source} style={{ background: "#24334a", borderRadius: 20, padding: "6px 10px", fontSize: 12 }}>{item.source} · {item.signups}</span>)}</div> : <p style={{ color: "#94a3b8", fontSize: 12, margin: 0 }}>No tagged signup sources recorded yet. UTMs are captured from the registration page referrer.</p>}
        <p style={{ color: "#94a3b8", fontSize: 11, margin: "12px 0 0" }}>Qualified lead means a contact received the explicit “qualified” tag. Month-one retention counts a workspace login during days 30–60 after signup; it will remain unavailable until a fully tracked cohort matures.{metrics?.monthOneRetention.trackingSince ? ` Tracking began ${new Date(metrics.monthOneRetention.trackingSince).toLocaleDateString()}.` : " Login tracking starts with this release."}</p>
      </section>
      {data && <p style={{ color: "#64748b", fontSize: 10, marginTop: 12 }}>Updated {new Date(data.generatedAt).toLocaleString()}</p>}
    </div>
  </main>
}
