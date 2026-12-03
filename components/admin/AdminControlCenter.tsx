"use client"

import { useEffect, useState } from "react"

type Item = { id: string; severity: "urgent" | "attention" | "good"; label: string; count: number; detail: string; href: string }
type Center = { checkedAt: string; items: Item[]; totals: { urgent: number; attention: number; openTickets: number; deletionRequests: number; expiringTrials: number } }
const palette = { urgent: { color: "#fda4af", background: "rgba(244,63,94,.1)", border: "rgba(244,63,94,.28)", word: "Action now" }, attention: { color: "#fde68a", background: "rgba(245,158,11,.1)", border: "rgba(245,158,11,.26)", word: "Review" }, good: { color: "#86efac", background: "rgba(16,185,129,.1)", border: "rgba(16,185,129,.22)", word: "Clear" } }

export function AdminControlCenter({ onNavigate }: { onNavigate?: (tab: "meta" | "onboarding" | "profit" | "tenants" | "payments" | "wabas") => void }) {
  const [data, setData] = useState<Center | null>(null), [error, setError] = useState("")
  const load = () => fetch("/api/admin/control-center").then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not load operations."); setData(body) }).catch(reason => setError(reason instanceof Error ? reason.message : "Could not load operations."))
  useEffect(() => { void load() }, [])
  const open = (item: Item) => {
    const tab = item.id === "payments" ? "payments" : item.id === "billing" ? "profit" : item.id === "onboarding" || item.id === "support" ? "onboarding" : item.id === "meta" ? "meta" : undefined
    if (tab && onNavigate) onNavigate(tab); else window.location.assign(item.href)
  }
  return <section aria-label="SaaS operational control center" style={{ marginBottom: 22 }}>
    <div style={{ padding: "22px clamp(18px,3vw,28px)", borderRadius: 16, border: "1px solid rgba(94,234,212,.24)", background: "radial-gradient(circle at 92% 0%,rgba(20,184,166,.2),transparent 30%),linear-gradient(125deg,#132c40,#172235 56%,#102b2b)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div><div style={{ color: "#5eead4", letterSpacing: ".1em", fontWeight: 900, fontSize: 10 }}>SAAS OWNER CONTROL CENTER</div><h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, margin: "8px 0 5px" }}>Operate the platform by exception.</h2><p style={{ maxWidth: 690, margin: 0, color: "rgba(255,255,255,.6)", fontSize: 13, lineHeight: 1.55 }}>Live queues for revenue, tenant activation, Meta continuity, webhooks, privacy and partner operations. Counts are database-backed—not estimated performance.</p></div>
        <button onClick={load} style={{ border: "1px solid rgba(255,255,255,.18)", background: "rgba(255,255,255,.06)", color: "#fff", padding: "8px 11px", borderRadius: 7, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Refresh operations</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginTop: 18 }}>
        {[{ label: "Urgent actions", value: data?.totals.urgent ?? "—", color: "#fda4af" }, { label: "Needs review", value: data?.totals.attention ?? "—", color: "#fde68a" }, { label: "Trials ending in 7 days", value: data?.totals.expiringTrials ?? "—", color: "#93c5fd" }, { label: "Privacy requests", value: data?.totals.deletionRequests ?? "—", color: "#c4b5fd" }].map(metric => <div key={metric.label} style={{ padding: "12px 13px", background: "rgba(3,15,29,.42)", borderRadius: 10, border: "1px solid rgba(255,255,255,.07)" }}><div style={{ color: "rgba(255,255,255,.47)", fontSize: 10, fontWeight: 800, textTransform: "uppercase" }}>{metric.label}</div><div style={{ marginTop: 6, color: metric.color, fontFamily: "Sora,sans-serif", fontSize: 22, fontWeight: 800 }}>{metric.value}</div></div>)}
      </div>
    </div>
    {error ? <p style={{ color: "#fda4af", fontSize: 12 }}>{error}</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,245px),1fr))", gap: 10, marginTop: 12 }}>{data?.items.map(item => { const style = palette[item.severity]; return <button key={item.id} onClick={() => open(item)} style={{ textAlign: "left", cursor: "pointer", padding: 15, color: "#fff", background: style.background, border: `1px solid ${style.border}`, borderRadius: 11 }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><strong style={{ fontSize: 13 }}>{item.label}</strong><span style={{ color: style.color, fontFamily: "Sora,sans-serif", fontSize: 20, fontWeight: 800 }}>{item.count}</span></div><p style={{ color: "rgba(255,255,255,.58)", fontSize: 11, lineHeight: 1.45, minHeight: 32, margin: "8px 0" }}>{item.detail}</p><span style={{ color: style.color, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".06em" }}>{style.word} →</span></button> })}</div>}
  </section>
}
