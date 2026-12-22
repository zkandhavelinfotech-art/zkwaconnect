"use client"

import { useCallback, useEffect, useState } from "react"

type Business = { id: string; name?: string; verification_status?: string }
type Result = { businesses: Business[]; selectedBusinessId: string | null; canManage?: boolean; error?: string }

export function MetaBusinessPortfolioPicker() {
  const [data, setData] = useState<Result | null>(null)
  const [selected, setSelected] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const response = await fetch("/api/meta/business-portfolios", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load Business Portfolios.")
      setData(body)
      setSelected(current => current || body.selectedBusinessId || "")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load Business Portfolios.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  async function save() {
    if (!selected) return
    setSaving(true); setMessage(""); setError("")
    try {
      const response = await fetch("/api/meta/business-portfolios", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId: selected }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not link Business Portfolio.")
      setMessage(body.message || "Business Portfolio linked.")
      window.dispatchEvent(new Event("meta-portfolio-changed"))
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not link Business Portfolio.") }
    finally { setSaving(false) }
  }

  if (loading) return <p style={{ margin: "14px 0 0", fontSize: 12, color: "#64748b" }}>Loading your Business Portfolios…</p>
  if (error && !data) return <div style={{ marginTop: 14, padding: 12, background: "#fff7ed", borderRadius: 9, color: "#9a3412", fontSize: 12 }}>{error}<button type="button" onClick={() => void load()} style={{ marginLeft: 8 }}>Retry</button></div>
  if (!data?.businesses?.length) return <div style={{ marginTop: 14, padding: 14, border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 10, fontSize: 12, color: "#92400e" }}>
    No Business Portfolio was returned by Meta. Confirm the Facebook user is an admin of the client portfolio and reconnect with the <code>business_management</code> permission.
  </div>

  return <section style={{ marginTop: 16, padding: 16, border: "1px solid #bfdbfe", background: "#eff6ff", borderRadius: 11 }}>
    <strong style={{ color: "#1e3a8a", fontSize: 14 }}>Choose this client&apos;s Meta Business Portfolio</strong>
    <p style={{ margin: "5px 0 11px", color: "#475569", fontSize: 12, lineHeight: 1.5 }}>This saves the portfolio to the current workspace only. Facebook Pages, linked Instagram accounts, and ad accounts will be discovered and scoped to this client.</p>
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <select aria-label="Client Meta Business Portfolio" value={selected} disabled={!data.canManage} onChange={event => setSelected(event.target.value)} style={{ flex: "1 1 240px", minWidth: 0, border: "1px solid #bfdbfe", borderRadius: 7, background: "white", padding: "9px 10px" }}>
        <option value="">Select a portfolio…</option>
        {data.businesses.map(business => <option key={business.id} value={business.id}>{business.name || business.id} ({business.id})</option>)}
      </select>
      <button type="button" onClick={() => void save()} disabled={!data.canManage || !selected || saving || selected === data.selectedBusinessId} style={{ border: 0, borderRadius: 7, padding: "9px 14px", background: "#1877f2", color: "white", fontWeight: 800, opacity: !data.canManage || !selected || saving || selected === data.selectedBusinessId ? .55 : 1 }}>
        {saving ? "Saving…" : selected === data.selectedBusinessId ? "Linked to workspace" : "Link portfolio"}
      </button>
    </div>
    {!data.canManage && <p style={{ margin: "9px 0 0", color: "#64748b", fontSize: 11 }}>Ask a workspace owner, admin or manager to link or change this portfolio.</p>}
    {message && <p role="status" style={{ margin: "9px 0 0", color: "#166534", fontSize: 12 }}>{message}</p>}
    {error && <p role="alert" style={{ margin: "9px 0 0", color: "#b91c1c", fontSize: 12 }}>{error}</p>}
  </section>
}
