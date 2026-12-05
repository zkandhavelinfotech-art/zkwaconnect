"use client"

import { useCallback, useEffect, useState } from "react"

type Asset = { id: string; name: string }
type Data = { pages: Asset[]; adAccounts: Asset[]; defaults: { pageId: string; adAccountId: string } | null; canManage: boolean }

export function MetaDefaultAssetsPicker() {
  const [data, setData] = useState<Data | null>(null)
  const [pageId, setPageId] = useState("")
  const [adAccountId, setAdAccountId] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const response = await fetch("/api/meta/default-assets", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load this workspace’s Meta assets.")
      setData(body)
      setPageId(body.defaults?.pageId || body.pages[0]?.id || "")
      setAdAccountId(body.defaults?.adAccountId || body.adAccounts[0]?.id || "")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load this workspace’s Meta assets.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => {
    void load()
    const refresh = () => void load()
    window.addEventListener("meta-portfolio-changed", refresh)
    return () => window.removeEventListener("meta-portfolio-changed", refresh)
  }, [load])

  async function save() {
    setSaving(true); setError(""); setMessage("")
    try {
      const response = await fetch("/api/meta/default-assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pageId, adAccountId }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not save workspace defaults.")
      setMessage(body.message || "Default assets saved.")
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save workspace defaults.") }
    finally { setSaving(false) }
  }

  return <section style={{ background: "#fff", border: "1px solid #dbeafe", borderRadius: 12, padding: 20 }}>
    <h2 style={{ margin: 0, fontSize: 17, color: "#0f172a" }}>Default Page and ad account</h2>
    <p style={{ margin: "5px 0 14px", fontSize: 12, lineHeight: 1.5, color: "#64748b" }}>Choose the Facebook Page and ad account this workspace should use by default. Both choices are checked against the selected Business Portfolio.</p>
    {loading ? <p style={{ fontSize: 13, color: "#64748b" }}>Loading workspace assets…</p> : error && !data ? <p role="alert" style={{ color: "#b91c1c", fontSize: 13 }}>{error}<button type="button" onClick={() => void load()} style={{ marginLeft: 8 }}>Retry</button></p> : <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
        <label style={{ display: "grid", gap: 6, fontSize: 12, fontWeight: 700, color: "#334155" }}>Facebook Page
          <select value={pageId} onChange={event => setPageId(event.target.value)} disabled={!data?.canManage} style={{ minHeight: 42, border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 10px", background: "white" }}>
            <option value="">Select a Page</option>{data?.pages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 12, fontWeight: 700, color: "#334155" }}>Meta ad account
          <select value={adAccountId} onChange={event => setAdAccountId(event.target.value)} disabled={!data?.canManage} style={{ minHeight: 42, border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 10px", background: "white" }}>
            <option value="">Select an ad account</option>{data?.adAccounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </div>
      {data?.canManage && <button type="button" onClick={() => void save()} disabled={saving || !pageId || !adAccountId || (pageId === data.defaults?.pageId && adAccountId === data.defaults?.adAccountId)} style={{ marginTop: 12, border: 0, borderRadius: 8, padding: "9px 14px", color: "white", background: "#1877f2", fontWeight: 800, opacity: saving || !pageId || !adAccountId || (pageId === data.defaults?.pageId && adAccountId === data.defaults?.adAccountId) ? .55 : 1 }}>{saving ? "Saving…" : "Save workspace defaults"}</button>}
      {message && <p role="status" style={{ margin: "10px 0 0", color: "#166534", fontSize: 12 }}>{message}</p>}
      {error && <p role="alert" style={{ margin: "10px 0 0", color: "#b91c1c", fontSize: 12 }}>{error}</p>}
      {data?.pages.length === 0 && <p style={{ margin: "10px 0 0", color: "#92400e", fontSize: 12 }}>No Pages were found in this portfolio. Assign the client Page to the selected Business Portfolio, then refresh.</p>}
      {data?.adAccounts.length === 0 && <p style={{ margin: "10px 0 0", color: "#92400e", fontSize: 12 }}>No ad accounts were found in this portfolio. Assign the client ad account to the selected Business Portfolio, then refresh.</p>}
    </>}
  </section>
}
