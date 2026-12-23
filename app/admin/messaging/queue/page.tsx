"use client"

import { useCallback, useEffect, useState } from "react"

type QueueData = {
  checkedAt: string
  counts: { queued: number; due: number; sending: number; staleSending: number; failed: number; sent: number }
  failures: { id: string; workspace: string; attempts: number; maxAttempts: number; createdAt: string; updatedAt: string; reason: string }[]
}

const bg = "#0f172a"
const panel: React.CSSProperties = { background: "#172235", border: "1px solid rgba(255,255,255,.08)", borderRadius: 10, padding: 18 }
const muted = "rgba(255,255,255,.58)"

export default function MessageQueuePage() {
  const [data, setData] = useState<QueueData | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setError("")
    try {
      const response = await fetch("/api/admin/message-jobs", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load queue.")
      setData(body)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load queue.")
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  return <main style={{ minHeight: "100vh", background: bg, color: "#e2e8f0", padding: "24px clamp(16px,4vw,40px)", fontFamily: "DM Sans,system-ui,sans-serif" }}>
    <a href="/admin/dashboard" style={{ color: "#86efac", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>← Admin dashboard</a>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", margin: "10px 0 18px" }}>
      <div><h1 style={{ fontSize: 24, margin: 0 }}>WhatsApp message queue</h1><p style={{ color: muted, fontSize: 13, margin: "5px 0 0" }}>Operational status across tenant workspaces. Message content and recipient details are intentionally excluded.</p></div>
      <button onClick={() => { setLoading(true); void load() }} style={{ border: 0, borderRadius: 7, padding: "9px 14px", background: "#25d366", color: "#053d36", fontWeight: 800, cursor: "pointer" }}>Refresh</button>
    </div>
    {error && <div role="alert" style={{ ...panel, marginBottom: 14, color: "#fca5a5", background: "rgba(239,68,68,.12)" }}>{error}</div>}
    {data && <>
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10, marginBottom: 16 }}>
        {([["Queued", data.counts.queued], ["Due now", data.counts.due], ["Sending", data.counts.sending], ["Stale sending", data.counts.staleSending], ["Failed / uncertain", data.counts.failed], ["Sent", data.counts.sent]] as [string, number][]).map(([label, count]) => <div key={label} style={panel}><div style={{ color: muted, fontSize: 12 }}>{label}</div><strong style={{ display: "block", fontSize: 25, marginTop: 5, color: (label === "Failed / uncertain" || label === "Stale sending") && count ? "#fca5a5" : "#e2e8f0" }}>{count}</strong></div>)}
      </section>
      <section style={{ ...panel, marginBottom: 14, fontSize: 13, lineHeight: 1.6 }}>
        <strong>Retry safety</strong><p style={{ color: muted, margin: "5px 0 0" }}>Failed jobs are shown for investigation. Delivery-uncertain sends must be checked in WhatsApp before a manual retry to avoid sending a duplicate. This page does not retry or replay messages.</p>
      </section>
      <section style={{ ...panel, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid rgba(255,255,255,.08)", fontWeight: 800 }}>Recent failed jobs <span style={{ color: muted, fontWeight: 400 }}>({data.failures.length})</span></div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse", textAlign: "left", fontSize: 12 }}>
          <thead style={{ color: muted }}><tr>{["Workspace", "Job", "Attempts", "Failure category", "Last updated"].map(label => <th key={label} style={{ padding: "10px 14px", fontWeight: 600 }}>{label}</th>)}</tr></thead>
          <tbody>{data.failures.map(job => <tr key={job.id} style={{ borderTop: "1px solid rgba(255,255,255,.07)" }}>
            <td style={{ padding: "11px 14px", fontWeight: 700 }}>{job.workspace}</td><td style={{ padding: "11px 14px", color: muted, fontFamily: "monospace" }}>{job.id.slice(0, 12)}</td><td style={{ padding: "11px 14px" }}>{job.attempts} / {job.maxAttempts}</td><td style={{ padding: "11px 14px", color: "#fcd34d" }}>{job.reason}</td><td style={{ padding: "11px 14px", color: muted }}>{new Date(job.updatedAt).toLocaleString()}</td>
          </tr>)}</tbody>
        </table></div>
        {!data.failures.length && <p style={{ padding: 18, margin: 0, color: muted }}>No failed message jobs recorded.</p>}
      </section>
      <p style={{ color: muted, fontSize: 11, marginTop: 12 }}>Snapshot: {new Date(data.checkedAt).toLocaleString()}. Counts are current database records, not a delivery guarantee from Meta.</p>
    </>}
    {loading && !data && <p style={{ color: muted }}>Loading queue…</p>}
  </main>
}
