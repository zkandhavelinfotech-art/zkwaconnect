"use client"

import { useEffect, useState } from "react"

type Capability = { ready: boolean; missing: string[] }
type Portfolio = { id: string; name: string; people: unknown[]; systemUsers: unknown[]; ownedWabas: unknown[]; clientWabas: unknown[]; ownedPages: unknown[]; clientPages: unknown[]; adAccounts: unknown[]; clientAdAccounts: unknown[]; catalogs: unknown[]; pixels: unknown[] }
type Inventory = { portfolios: Portfolio[]; capabilityStatus: Record<string, Capability>; errors: string[]; checkedAt: string; error?: string }

export function MetaAssetInventory() {
  const [data, setData] = useState<Inventory | null>(null)
  const [loading, setLoading] = useState(true)
  const load = () => { setLoading(true); fetch("/api/meta/assets").then(r => r.json()).then(setData).finally(() => setLoading(false)) }
  useEffect(() => { load() }, [])

  return <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
      <div><h2 style={{ margin: 0, fontSize: 17 }}>Meta asset and permission inventory</h2><p style={{ margin: "4px 0 0", fontSize: 12, color: "#64748b" }}>Live, read-only view of Business Portfolios, people, system users and assigned assets.</p></div>
      <button onClick={load} disabled={loading} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 7, padding: "7px 11px", fontWeight: 700 }}>{loading ? "Checking…" : "Refresh"}</button>
    </div>
    {data?.error && <p style={{ color: "#b91c1c", fontSize: 13 }}>{data.error}</p>}
    {data?.capabilityStatus && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
      {Object.entries(data.capabilityStatus).map(([name, status]) => <span key={name} title={status.missing.join(", ")} style={{ fontSize: 12, fontWeight: 800, borderRadius: 20, padding: "5px 9px", background: status.ready ? "#dcfce7" : "#fef3c7", color: status.ready ? "#166534" : "#92400e" }}>{status.ready ? "✓" : "!"} {name}</span>)}
    </div>}
    {data?.portfolios.map(portfolio => <div key={portfolio.id} style={{ marginTop: 14, border: "1px solid #e2e8f0", borderRadius: 9, padding: 13 }}>
      <div style={{ fontWeight: 800 }}>{portfolio.name} <span style={{ color: "#94a3b8", fontSize: 11 }}>({portfolio.id})</span></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(125px,1fr))", gap: 7, marginTop: 10, fontSize: 12 }}>
        {[['People', portfolio.people], ['System users', portfolio.systemUsers], ['Owned WABAs', portfolio.ownedWabas], ['Client WABAs', portfolio.clientWabas], ['Owned Pages', portfolio.ownedPages], ['Client Pages', portfolio.clientPages], ['Ad accounts', portfolio.adAccounts], ['Client ads', portfolio.clientAdAccounts], ['Catalogs', portfolio.catalogs], ['Pixels', portfolio.pixels]].map(([label, items]) => <div key={label as string} style={{ background: "#f8fafc", borderRadius: 6, padding: 8 }}><strong>{(items as unknown[]).length}</strong><br />{label as string}</div>)}
      </div>
    </div>)}
    {!!data?.errors.length && <details style={{ marginTop: 12, fontSize: 12, color: "#92400e" }}><summary>Unavailable Meta edges ({data.errors.length})</summary><ul>{data.errors.map((error, i) => <li key={i}>{error}</li>)}</ul></details>}
  </section>
}
