"use client"

import { useCallback, useEffect, useState } from "react"

type Issue = { id: string; workspace: string; event: string; status: string; createdAt: string; reason: string }
type Data = { checkedAt: string; lastReceiptAt: string | null; counts: { sent: number; delivered: number; read: number; failed: number; oldSent: number; webhookFailed: number; unmatched: number; staleProcessing: number; inboundFailed: number; inboundStale: number }; issues: Issue[] }
const panel: React.CSSProperties = { background: "#172235", border: "1px solid rgba(255,255,255,.08)", borderRadius: 10, padding: 18 }
const muted = "rgba(255,255,255,.58)"

export default function DeliveryHealthPage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setError("")
    try {
      const response = await fetch("/api/admin/delivery-health", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load delivery health.")
      setData(body)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load delivery health.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  return <main style={{ minHeight: "100vh", background: "#0f172a", color: "#e2e8f0", padding: "24px clamp(16px,4vw,40px)", fontFamily: "DM Sans,system-ui,sans-serif" }}>
    <a href="/admin/dashboard" style={{ color: "#86efac", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>← Admin dashboard</a>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", margin: "10px 0 18px" }}>
      <div><h1 style={{ fontSize: 24, margin: 0 }}>WhatsApp webhook health</h1><p style={{ color: muted, fontSize: 13, margin: "5px 0 0" }}>Compare outbound delivery receipts with inbound message processing and inspect webhook issues.</p></div>
      <button onClick={() => { setLoading(true); void load() }} style={{ border: 0, borderRadius: 7, padding: "9px 14px", background: "#25d366", color: "#053d36", fontWeight: 800, cursor: "pointer" }}>Refresh</button>
    </div>
    {error && <div role="alert" style={{ ...panel, marginBottom: 14, color: "#fca5a5", background: "rgba(239,68,68,.12)" }}>{error}</div>}
    {data && <>
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10, marginBottom: 16 }}>
        {([["Sent (awaiting receipt)", data.counts.sent], ["Delivered", data.counts.delivered], ["Read", data.counts.read], ["Outbound failed", data.counts.failed], ["Sent >30 min without receipt", data.counts.oldSent], ["Failed status webhooks", data.counts.webhookFailed], ["Unmatched receipts", data.counts.unmatched], ["Stuck status processing", data.counts.staleProcessing], ["Failed inbound messages", data.counts.inboundFailed], ["Stuck inbound processing", data.counts.inboundStale]] as [string, number][]).map(([label, value]) => <div key={label} style={panel}><div style={{ color: muted, fontSize: 12 }}>{label}</div><strong style={{ display: "block", fontSize: 25, marginTop: 5, color: value && (label.includes("failed") || label.includes("Failed") || label.includes("Unmatched") || label.includes("Stuck")) ? "#fca5a5" : "#e2e8f0" }}>{value}</strong></div>)}
      </section>
      <section style={{ ...panel, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid rgba(255,255,255,.08)", fontWeight: 800 }}>Unmatched or unhealthy webhook events <span style={{ color: muted, fontWeight: 400 }}>({data.issues.length})</span></div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", minWidth: 700, borderCollapse: "collapse", textAlign: "left", fontSize: 12 }}>
          <thead style={{ color: muted }}><tr>{["Workspace", "Event", "Status", "Issue category", "Received"].map(label => <th key={label} style={{ padding: "10px 14px", fontWeight: 600 }}>{label}</th>)}</tr></thead>
          <tbody>{data.issues.map(issue => <tr key={issue.id} style={{ borderTop: "1px solid rgba(255,255,255,.07)" }}><td style={{ padding: "11px 14px", fontWeight: 700 }}>{issue.workspace}</td><td style={{ padding: "11px 14px", color: muted }}>{issue.event}</td><td style={{ padding: "11px 14px", color: issue.status === "FAILED" ? "#fca5a5" : "#fcd34d" }}>{issue.status}</td><td style={{ padding: "11px 14px", color: muted }}>{issue.reason}</td><td style={{ padding: "11px 14px", color: muted }}>{new Date(issue.createdAt).toLocaleString()}</td></tr>)}</tbody>
        </table></div>
        {!data.issues.length && <p style={{ padding: 18, margin: 0, color: muted }}>No failed, unmatched, or stale WhatsApp webhook events recorded.</p>}
      </section>
      <p style={{ color: muted, fontSize: 11, lineHeight: 1.6, marginTop: 12 }}>Latest WhatsApp status event: {data.lastReceiptAt ? new Date(data.lastReceiptAt).toLocaleString() : "none recorded"}. “Sent” means ZKWAConnect has no later delivery receipt for that message; it does not prove Meta failed to deliver it. The view does not replay inbound events because replay can repeat CRM or automation side effects.</p>
    </>}
    {loading && !data && <p style={{ color: muted }}>Loading delivery status…</p>}
  </main>
}
