"use client"

import { useState } from "react"

type AdSet = { id: string; name?: string; status?: string; effective_status?: string; daily_budget?: string; lifetime_budget?: string; start_time?: string; end_time?: string; optimization_goal?: string; ads: Array<{ id: string; name?: string; status?: string }> }
const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "KRW", "CLP", "VND", "PYG", "ISK"])
const displayBudget = (minor: string, currency: string) => (Number(minor) / (ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 1 : 100)).toFixed(2)

export function AdSetManager({ adAccountId, campaignId, currency, onChanged }: { adAccountId: string; campaignId: string; currency: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sets, setSets] = useState<AdSet[]>([])
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState("")
  const [budget, setBudget] = useState("")
  const [startTime, setStartTime] = useState("")
  const [endTime, setEndTime] = useState("")
  const [duplicateFrom, setDuplicateFrom] = useState<AdSet | null>(null)

  async function load() {
    setLoading(true); setError("")
    try {
      const params = new URLSearchParams({ adAccountId, campaignId })
      const response = await fetch(`/api/meta/ads/adsets?${params}`)
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load ad sets.")
      setSets(body.adSets || [])
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load ad sets.") }
    finally { setLoading(false) }
  }

  async function show() { setOpen(true); await load() }

  function beginEdit(set: AdSet) {
    setEditing(set.id); setDuplicateFrom(null); setName(set.name || "")
    setBudget(set.daily_budget ? displayBudget(set.daily_budget, currency) : "")
    setStartTime(set.start_time ? new Date(set.start_time).toISOString().slice(0, 16) : "")
    setEndTime(set.end_time ? new Date(set.end_time).toISOString().slice(0, 16) : "")
  }

  async function save(set: AdSet, status?: "ACTIVE" | "PAUSED") {
    setSaving(true); setError(""); setNotice("")
    try {
      const response = await fetch("/api/meta/ads/adsets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        action: "update", adAccountId, campaignId, adSetId: set.id,
        ...(status ? { status } : { name, dailyBudget: Number(budget), startTime: startTime ? new Date(startTime).toISOString() : "", endTime: endTime ? new Date(endTime).toISOString() : "" }),
      }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not save ad set.")
      setNotice(status ? `Ad set ${status === "ACTIVE" ? "activated" : "paused"}.` : "Ad set changes saved to Meta.")
      setEditing(null); await load(); onChanged()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save ad set.") }
    finally { setSaving(false) }
  }

  async function duplicate() {
    if (!duplicateFrom) return
    setSaving(true); setError(""); setNotice("")
    try {
      const response = await fetch("/api/meta/ads/adsets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        action: "duplicate", adAccountId, campaignId, adSetId: duplicateFrom.id, name, dailyBudget: Number(budget),
        startTime: startTime ? new Date(startTime).toISOString() : "", endTime: endTime ? new Date(endTime).toISOString() : "",
      }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not duplicate ad set.")
      setNotice("Ad set and its ads were duplicated as paused. Review them in Meta before activation.")
      setDuplicateFrom(null); await load(); onChanged()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not duplicate ad set.") }
    finally { setSaving(false) }
  }

  const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 6, padding: "7px 9px", fontSize: 12 }
  return <>
    <button type="button" onClick={show} style={{ border: "1px solid #c4b5fd", background: "#f5f3ff", color: "#5b21b6", borderRadius: 6, padding: "5px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Ad sets</button>
    {open && <div role="dialog" aria-modal="true" aria-labelledby={`adsets-title-${campaignId}`} style={{ position: "fixed", inset: 0, zIndex: 120, background: "rgba(15,23,42,.48)", display: "grid", placeItems: "center", padding: 16 }}>
      <section style={{ width: "min(100%, 820px)", maxHeight: "90vh", overflowY: "auto", background: "#fff", borderRadius: 12, padding: 18, boxShadow: "0 20px 60px rgba(15,23,42,.25)" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div><h2 id={`adsets-title-${campaignId}`} style={{ margin: 0, fontSize: 17, color: "#183633" }}>Ad sets</h2><div style={{ fontSize: 11, color: "#647b77", marginTop: 3 }}>Manage delivery settings for campaign {campaignId}</div></div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" style={{ border: 0, background: "transparent", fontSize: 22, cursor: "pointer" }}>×</button>
        </header>
        {error && <div role="alert" style={{ padding: 9, marginBottom: 10, background: "#fef2f2", color: "#991b1b", borderRadius: 6, fontSize: 12 }}>{error}</div>}
        {notice && <div role="status" style={{ padding: 9, marginBottom: 10, background: "#f0fdf4", color: "#166534", borderRadius: 6, fontSize: 12 }}>{notice}</div>}
        {loading ? <div style={{ padding: 18, color: "#647b77", fontSize: 12 }}>Loading Meta ad sets…</div> : !sets.length ? <div style={{ padding: 18, color: "#647b77", fontSize: 12 }}>No ad sets found.</div> : <div style={{ display: "grid", gap: 9 }}>
          {sets.map(set => <article key={set.id} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "start" }}>
              <div><strong style={{ fontSize: 13 }}>{set.name || "Ad set"}</strong><div style={{ fontSize: 10, color: "#647b77", marginTop: 3 }}>{set.id} · {set.effective_status || set.status || "UNKNOWN"} · {set.optimization_goal || "Optimization not returned"} · {set.ads.length} ad(s)</div></div>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" onClick={() => beginEdit(set)} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 5, padding: "5px 8px", fontSize: 11, cursor: "pointer" }}>Edit</button>
                <button type="button" onClick={() => { setDuplicateFrom(set); setEditing(null); setName(`${set.name || "Ad set"} copy`); setBudget(set.daily_budget ? displayBudget(set.daily_budget, currency) : ""); setStartTime(""); setEndTime("") }} style={{ border: "1px solid #c4b5fd", background: "#f5f3ff", color: "#5b21b6", borderRadius: 5, padding: "5px 8px", fontSize: 11, cursor: "pointer" }}>Duplicate</button>
                {set.status === "ACTIVE" ? <button type="button" disabled={saving} onClick={() => save(set, "PAUSED")} style={{ border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 5, padding: "5px 8px", fontSize: 11, cursor: "pointer" }}>Pause</button> : <button type="button" disabled={saving} onClick={() => save(set, "ACTIVE")} style={{ border: "1px solid #86efac", background: "#f0fdf4", color: "#166534", borderRadius: 5, padding: "5px 8px", fontSize: 11, cursor: "pointer" }}>Activate</button>}
              </div>
            </div>
            {editing === set.id && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8, marginTop: 10, paddingTop: 10, borderTop: "1px solid #eef2f1" }}>
              <label style={{ fontSize: 10, color: "#647b77" }}>Name<input value={name} onChange={event => setName(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
              <label style={{ fontSize: 10, color: "#647b77" }}>Daily budget ({currency})<input type="number" min="0.01" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
                <label style={{ fontSize: 10, color: "#647b77" }}>Start time<input type="datetime-local" value={startTime} onChange={event => setStartTime(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
                <label style={{ fontSize: 10, color: "#647b77" }}>End time<input type="datetime-local" value={endTime} onChange={event => setEndTime(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
              <div style={{ display: "flex", gap: 6, alignItems: "end" }}><button type="button" disabled={saving || !name.trim() || Number(budget) <= 0} onClick={() => save(set)} style={{ border: 0, background: "#075e54", color: "#fff", borderRadius: 5, padding: "7px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{saving ? "Saving…" : "Save changes"}</button><button type="button" onClick={() => setEditing(null)} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 5, padding: "7px 10px", fontSize: 11, cursor: "pointer" }}>Cancel</button></div>
            </div>}
            {duplicateFrom?.id === set.id && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8, marginTop: 10, paddingTop: 10, borderTop: "1px solid #eef2f1" }}>
              <label style={{ fontSize: 10, color: "#647b77" }}>New ad set name<input value={name} onChange={event => setName(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
              <label style={{ fontSize: 10, color: "#647b77" }}>Daily budget ({currency})<input type="number" min="0.01" step="0.01" value={budget} onChange={event => setBudget(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
              <label style={{ fontSize: 10, color: "#647b77" }}>Start time<input type="datetime-local" value={startTime} onChange={event => setStartTime(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
              <label style={{ fontSize: 10, color: "#647b77" }}>End time<input type="datetime-local" value={endTime} onChange={event => setEndTime(event.target.value)} style={{ ...field, marginTop: 4 }} /></label>
              <div style={{ display: "flex", gap: 6, alignItems: "end" }}><button type="button" disabled={saving || !name.trim() || Number(budget) <= 0} onClick={duplicate} style={{ border: 0, background: "#5b21b6", color: "#fff", borderRadius: 5, padding: "7px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>{saving ? "Duplicating…" : "Duplicate paused"}</button><button type="button" onClick={() => setDuplicateFrom(null)} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 5, padding: "7px 10px", fontSize: 11, cursor: "pointer" }}>Cancel</button></div>
              <div style={{ gridColumn: "1 / -1", fontSize: 10, color: "#647b77" }}>Meta will copy the targeting and creative associations. The new ad set and ads remain paused until reviewed and activated.</div>
            </div>}
          </article>)}
        </div>}
        <footer style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}><button type="button" onClick={() => load()} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 6, padding: "7px 10px", fontSize: 11, cursor: "pointer" }}>Refresh from Meta</button><button type="button" onClick={() => setOpen(false)} style={{ border: 0, background: "#075e54", color: "#fff", borderRadius: 6, padding: "7px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Done</button></footer>
      </section>
    </div>}
  </>
}
