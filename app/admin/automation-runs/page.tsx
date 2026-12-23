"use client"

import { useCallback, useEffect, useState } from "react"

type Run = { id: string; status: string; workspace: string; workflow: string; trigger: string; startedAt: string; finishedAt: string | null; durationMs: number | null; retrySafe: boolean; handoffConfigured: boolean; reason: string }
type Data = { checkedAt: string; counts: { running: number; waiting: number; stale: number; failed: number; completed: number }; issues: Run[] }

const panel: React.CSSProperties = { background: "#172235", border: "1px solid rgba(255,255,255,.08)", borderRadius: 10, padding: 18 }
const muted = "rgba(255,255,255,.58)"

export default function AutomationRunsPage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    setError("")
    try {
      const response = await fetch("/api/admin/automation-runs", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load automation history.")
      setData(body)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load automation history.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  return <main style={{ minHeight: "100vh", background: "#0f172a", color: "#e2e8f0", padding: "24px clamp(16px,4vw,40px)", fontFamily: "DM Sans,system-ui,sans-serif" }}>
    <a href="/admin/dashboard" style={{ color: "#86efac", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>← Admin dashboard</a>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", margin: "10px 0 18px" }}>
      <div><h1 style={{ fontSize: 24, margin: 0 }}>Automation executions</h1><p style={{ color: muted, fontSize: 13, margin: "5px 0 0" }}>Cross-workspace failure and stale-run monitoring. Trigger content and customer details are not shown.</p></div>
      <button onClick={() => { setLoading(true); void load() }} style={{ border: 0, borderRadius: 7, padding: "9px 14px", background: "#25d366", color: "#053d36", fontWeight: 800, cursor: "pointer" }}>Refresh</button>
    </div>
    {error && <div role="alert" style={{ ...panel, marginBottom: 14, color: "#fca5a5", background: "rgba(239,68,68,.12)" }}>{error}</div>}
    {data && <>
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10, marginBottom: 16 }}>
        {([["Running", data.counts.running], ["Waiting for customer", data.counts.waiting], ["Stale (10+ min)", data.counts.stale], ["Failed", data.counts.failed], ["Completed", data.counts.completed]] as [string, number][]).map(([label, value]) => <div key={label} style={panel}><div style={{ color: muted, fontSize: 12 }}>{label}</div><strong style={{ display: "block", fontSize: 25, marginTop: 5, color: (label === "Stale (10+ min)" || label === "Failed") && value ? "#fca5a5" : "#e2e8f0" }}>{value}</strong></div>)}
      </section>
      <section style={{ ...panel, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid rgba(255,255,255,.08)", fontWeight: 800 }}>Failed and stale executions <span style={{ color: muted, fontWeight: 400 }}>({data.issues.length})</span></div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", minWidth: 820, borderCollapse: "collapse", textAlign: "left", fontSize: 12 }}>
          <thead style={{ color: muted }}><tr>{["Workspace", "Workflow", "Status", "Trigger", "Failure category", "Retry marked safe", "Failure handoff configured", "Started"].map(label => <th key={label} style={{ padding: "10px 14px", fontWeight: 600 }}>{label}</th>)}</tr></thead>
          <tbody>{data.issues.map(run => <tr key={run.id} style={{ borderTop: "1px solid rgba(255,255,255,.07)" }}>
            <td style={{ padding: "11px 14px", fontWeight: 700 }}>{run.workspace}</td><td style={{ padding: "11px 14px" }}>{run.workflow}</td>
            <td style={{ padding: "11px 14px", color: run.status === "FAILED" ? "#fca5a5" : "#fcd34d" }}>{run.status}</td>
            <td style={{ padding: "11px 14px", color: muted }}>{run.trigger}</td><td style={{ padding: "11px 14px", color: muted }}>{run.reason}</td>
            <td style={{ padding: "11px 14px", color: run.retrySafe ? "#86efac" : muted }}>{run.retrySafe ? "Yes" : "No"}</td><td style={{ padding: "11px 14px", color: run.handoffConfigured ? "#86efac" : muted }}>{run.handoffConfigured ? "Configured" : "No"}</td><td style={{ padding: "11px 14px", color: muted }}>{new Date(run.startedAt).toLocaleString()}</td>
          </tr>)}</tbody>
        </table></div>
        {!data.issues.length && <p style={{ padding: 18, margin: 0, color: muted }}>No failed or stale workflow runs recorded.</p>}
      </section>
      <p style={{ color: muted, fontSize: 11, marginTop: 12 }}>Snapshot: {new Date(data.checkedAt).toLocaleString()}. “Retry marked safe” is the workflow engine’s recorded eligibility signal; retry remains a tenant-level action.</p>
    </>}
    {loading && !data && <p style={{ color: muted }}>Loading automation executions…</p>}
  </main>
}
