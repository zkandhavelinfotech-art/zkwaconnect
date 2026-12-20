"use client"

import { useCallback, useEffect, useState } from "react"

type Status = "connected" | "attention" | "disconnected" | "not_configured"
type Item = { status: Status; detail: string; checkedAt: string; lastSuccessfulSyncAt: string | null }
type Result = {
  checkedAt: string
  connections: { meta: Item; whatsapp: Item; googleAds: Item }
  onboardingChecklist: { verifiedCount: number; summaryStatus: "green" | "red" | "orange"; stages: { key: string; title: string; detail: string; status: "verified" | "failed" | "pending" | "not-started" }[] }
}

const labels: Record<Status, string> = { connected: "Connected", attention: "Needs attention", disconnected: "Not connected", not_configured: "Not configured" }
const colors: Record<Status, { background: string; color: string; border: string }> = {
  connected: { background: "#f0fdf4", color: "#166534", border: "#bbf7d0" },
  attention: { background: "#fffbeb", color: "#92400e", border: "#fde68a" },
  disconnected: { background: "#f8fafc", color: "#475569", border: "#e2e8f0" },
  not_configured: { background: "#f8fafc", color: "#475569", border: "#e2e8f0" },
}

export function ConnectionHealth() {
  const [data, setData] = useState<Result | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(async () => {
    setError("")
    try {
      const response = await fetch("/api/integrations/health", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not check connections.")
      setData(body)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not check connections.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { refresh() }, [refresh])

  return <section aria-labelledby="connection-health-title" style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 20, marginBottom: 18 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <div><h2 id="connection-health-title" style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: "0 0 4px" }}>Connection health</h2>
        <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>Live authorization checks for this workspace. Tokens and credentials are never shown.</p></div>
      <button type="button" onClick={() => { setLoading(true); refresh() }} disabled={loading} style={{ border: "1px solid #cbd5d3", borderRadius: 6, padding: "7px 10px", background: "#fff", color: "#075e54", fontSize: 12, fontWeight: 700, cursor: loading ? "wait" : "pointer" }}>{loading ? "Checking…" : "Check again"}</button>
    </div>
    {error && <p role="alert" style={{ fontSize: 12, color: "#b91c1c", margin: "12px 0 0" }}>{error}</p>}
    {data && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 10, marginTop: 14 }}>
      {([["Meta", data.connections.meta], ["WhatsApp Business", data.connections.whatsapp], ["Google Ads", data.connections.googleAds]] as [string, Item][]).map(([name, item]) => {
        const color = colors[item.status]
        return <article key={name} style={{ border: `1px solid ${color.border}`, borderRadius: 8, padding: 12, background: color.background }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}><strong style={{ fontSize: 13, color: "#0f172a" }}>{name}</strong><span style={{ fontSize: 10, fontWeight: 800, color: color.color }}>{labels[item.status]}</span></div>
          <p style={{ fontSize: 11, lineHeight: 1.5, color: "#475569", margin: "7px 0 0", overflowWrap: "anywhere" }}>{item.detail}</p>
          <p style={{ fontSize: 10, color: "#64748b", margin: "7px 0 0" }}>
            Last successful sync: {item.lastSuccessfulSyncAt ? new Date(item.lastSuccessfulSyncAt).toLocaleString() : "Not recorded"}
          </p>
        </article>
      })}
    </div>}
    {data?.onboardingChecklist && <div style={{ marginTop: 14, borderTop: "1px solid #e2e8f0", paddingTop: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
        <strong style={{ fontSize: 12, color: "#183633" }}>WhatsApp go-live evidence</strong>
        <span style={{ fontSize: 11, color: "#64748b" }}>{data.onboardingChecklist.verifiedCount}/9 stages verified · same evidence as onboarding</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))", gap: 7, marginTop: 9 }}>
        {data.onboardingChecklist.stages.map(stage => {
          const tone = stage.status === "verified" ? { bg: "#f0fdf4", border: "#bbf7d0", color: "#166534", label: "Verified" }
            : stage.status === "failed" ? { bg: "#fef2f2", border: "#fecaca", color: "#991b1b", label: "Failed" }
              : { bg: "#fff7ed", border: "#fed7aa", color: "#9a3412", label: stage.status === "pending" ? "Pending" : "Not started" }
          return <div key={stage.key} style={{ border: `1px solid ${tone.border}`, background: tone.bg, borderRadius: 6, padding: "8px 9px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}><strong style={{ fontSize: 10.5, color: tone.color }}>{stage.title}</strong><span style={{ fontSize: 9, fontWeight: 800, color: tone.color }}>{tone.label}</span></div>
            <div style={{ fontSize: 10, lineHeight: 1.4, color: "#475569", marginTop: 4 }}>{stage.detail}</div>
          </div>
        })}
      </div>
    </div>}
    {data && <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 10 }}>Checked {new Date(data.checkedAt).toLocaleString()}</div>}
  </section>
}
