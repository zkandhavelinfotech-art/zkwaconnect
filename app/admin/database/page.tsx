"use client"
import { useEffect, useState } from "react"
type Check = { table: string; column: string; release: string; ok: boolean }
type Data = { engine: string; liveMySql: boolean; checks: Check[]; ready: boolean; instructions: { preflight: string; update: string; backup: string } }
export default function DatabaseReadinessPage() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState("")
  const load = () => fetch("/api/admin/database").then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not inspect database."); setData(body) }).catch(reason => setError(reason instanceof Error ? reason.message : "Could not inspect database."))
  useEffect(() => { void load() }, [])
  const panel: React.CSSProperties = { background: "#172235", border: "1px solid rgba(255,255,255,.09)", borderRadius: 12, padding: 20, marginTop: 15 }
  return <main style={{ minHeight: "100vh", background: "#0f172a", color: "#e2e8f0", padding: "24px clamp(16px,4vw,42px)", fontFamily: "DM Sans,system-ui,sans-serif" }}>
    <a href="/admin/dashboard" style={{ color: "#86efac", fontWeight: 800, fontSize: 12, textDecoration: "none" }}>← SaaS control center</a>
    <h1 style={{ fontFamily: "Sora,sans-serif", margin: "10px 0 4px", fontSize: 25 }}>Production database readiness</h1>
    <p style={{ margin: 0, color: "rgba(255,255,255,.58)", fontSize: 13 }}>Separate deployment view for the live MySQL/MariaDB database managed through phpMyAdmin or your hosting panel.</p>
    {error && <p style={{ color: "#fda4af" }}>{error}</p>}
    {!data ? <p style={{ color: "rgba(255,255,255,.58)" }}>Inspecting schema…</p> : <>
      <section style={{ ...panel, borderColor: data.ready ? "rgba(52,211,153,.35)" : "rgba(251,191,36,.35)" }}><strong style={{ color: data.ready ? "#86efac" : "#fde68a" }}>{data.ready ? "Schema release fields are present" : "Schema patches are required"}</strong><p style={{ fontSize: 13, color: "rgba(255,255,255,.58)", marginBottom: 0 }}>Connected runtime: <strong>{data.engine}</strong>{data.liveMySql ? " — this is the live MySQL/MariaDB path." : " — configure a MySQL DATABASE_URL on the production host to validate the GoDaddy/phpMyAdmin database."}</p></section>
      <section style={panel}><h2 style={{ margin: "0 0 10px", fontSize: 16 }}>Release field checks</h2>{data.checks.map(item => <div key={`${item.table}.${item.column}`} style={{ padding: "9px 0", borderTop: "1px solid rgba(255,255,255,.07)", display: "flex", gap: 10, fontSize: 13 }}><span>{item.ok ? "✅" : "❌"}</span><code>{item.table}.{item.column}</code><span style={{ color: "rgba(255,255,255,.55)" }}>{item.release}</span></div>)}</section>
      <section style={panel}><h2 style={{ margin: "0 0 8px", fontSize: 16 }}>Safe MySQL deployment sequence</h2><ol style={{ margin: 0, paddingLeft: 20, color: "rgba(255,255,255,.68)", fontSize: 13, lineHeight: 1.8 }}><li>{data.instructions.backup}</li><li>Set the production host’s <code>DATABASE_URL</code> to the MySQL/MariaDB connection. Do not commit it.</li><li>Run <code>{data.instructions.preflight}</code>.</li><li>Run <code>{data.instructions.update}</code> to apply additive patches and synchronize the canonical MySQL schema.</li><li>Restart Node.js, return here, and verify every release field is green.</li></ol></section>
      <button onClick={load} style={{ marginTop: 15, border: 0, borderRadius: 7, background: "#25d366", color: "#052e2b", padding: "9px 13px", fontWeight: 900, cursor: "pointer" }}>Refresh database status</button>
    </>}
  </main>
}
