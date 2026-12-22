"use client"

import { useCallback, useEffect, useState } from "react"

type Workspace = { id: string; name: string }
type WabaRow = { id: string; wabaId: string; name: string; status: string; organization: Workspace; phoneNumbers: { id: string; phoneNumberId: string; phoneNumber: string; status: string; verificationStatus: string | null }[] }

export default function WabaOwnershipManager() {
  const [wabas, setWabas] = useState<WabaRow[]>([])
  const [organizations, setOrganizations] = useState<Workspace[]>([])
  const [target, setTarget] = useState<Record<string, string>>({})
  const [phoneTarget, setPhoneTarget] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const response = await fetch("/api/admin/onboarding/waba-ownership", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load WhatsApp ownership.")
      setWabas(body.wabas || []); setOrganizations(body.organizations || [])
      setTarget(current => Object.fromEntries((body.wabas || []).map((item: WabaRow) => [item.wabaId, current[item.wabaId] || item.organization.id])))
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load WhatsApp ownership.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  async function act(wabaId: string, action: "disable" | "assign") {
    const selected = target[wabaId]
    const row = wabas.find(item => item.wabaId === wabaId)
    if (!row) return
    const destination = organizations.find(item => item.id === selected)?.name
    const prompt = action === "disable"
      ? `Disable ${row.name} for ${row.organization.name}? Its verified phone numbers will stop sending and receiving in ZKWAConnect.`
      : `Assign ${row.name} to ${destination}? The current workspace ${row.organization.name} will lose the active connection. Continue?`
    if (!window.confirm(prompt)) return
    setBusy(wabaId); setError(""); setMessage("")
    try {
      const response = await fetch("/api/admin/onboarding/waba-ownership", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "disable" ? { action, wabaId } : { action, wabaId, organizationId: selected }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not update WhatsApp account assignment.")
      setMessage(body.message); await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update WhatsApp account assignment.") }
    finally { setBusy("") }
  }

  async function movePhone(phoneNumberId: string, targetWabaId: string, phoneNumber: string) {
    const destination = wabas.find(item => item.wabaId === targetWabaId)
    if (!destination || !window.confirm(`Assign ${phoneNumber} to ${destination.name} (${destination.organization.name})? Messaging stays disconnected until that workspace completes verification or registration.`)) return
    setBusy(phoneNumberId); setError(""); setMessage("")
    try {
      const response = await fetch("/api/admin/onboarding/waba-ownership", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "move_phone", phoneNumberId, targetWabaId }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not assign phone number.")
      setMessage(body.message); await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not assign phone number.") }
    finally { setBusy("") }
  }

  return <section style={{ background: "#172235", border: "1px solid rgba(255,255,255,.08)", borderRadius: 14, padding: 20, color: "#e2e8f0" }}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
      <div><h2 style={{ margin: 0, fontSize: 17, color: "#fff" }}>WhatsApp Number Ownership</h2><p style={{ margin: "6px 0 0", fontSize: 12, color: "#94a3b8" }}>Disable a workspace connection or assign the WABA to another workspace. Only one workspace can be active at a time.</p></div>
      <button onClick={() => void load()} style={{ background: "#1e293b", color: "#cbd5e1", border: "1px solid #334155", borderRadius: 7, padding: "8px 12px", cursor: "pointer" }}>Refresh</button>
    </header>
    {message && <p role="status" style={{ background: "#052e24", color: "#86efac", padding: 10, borderRadius: 8 }}>{message}</p>}
    {error && <p role="alert" style={{ background: "#450a0a", color: "#fecaca", padding: 10, borderRadius: 8 }}>{error}</p>}
    {loading ? <p>Loading WhatsApp accounts…</p> : !wabas.length ? <p style={{ color: "#94a3b8" }}>No WhatsApp accounts are linked yet.</p> : <div style={{ display: "grid", gap: 12 }}>
      {wabas.map(row => <article key={row.id} style={{ background: "#111a2b", border: "1px solid #334155", borderRadius: 10, padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div><strong style={{ color: "#fff" }}>{row.name}</strong> <span style={{ color: row.status === "CONNECTED" ? "#4ade80" : "#fbbf24", fontSize: 11 }}>{row.status}</span>
            <div style={{ color: "#94a3b8", font: "11px monospace", marginTop: 4 }}>WABA {row.wabaId}</div>
            <div style={{ color: "#cbd5e1", fontSize: 12, marginTop: 6 }}>Current workspace: <strong>{row.organization.name}</strong></div>
            {!row.phoneNumbers.length && <div style={{ color: "#94a3b8", fontSize: 11, marginTop: 4 }}>No saved phone numbers</div>}
            {row.phoneNumbers.map(phone => <div key={phone.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", color: "#cbd5e1", fontSize: 11, marginTop: 7 }}>
              <span>{phone.phoneNumber} · {phone.status}{phone.verificationStatus ? ` · ${phone.verificationStatus}` : ""}</span>
              <select aria-label={`Assign ${phone.phoneNumber} to WABA`} value={phoneTarget[phone.phoneNumberId] || row.wabaId} onChange={event => setPhoneTarget(current => ({ ...current, [phone.phoneNumberId]: event.target.value }))}
                style={{ background: "#0f172a", color: "#e2e8f0", border: "1px solid #475569", borderRadius: 6, padding: "5px 7px", maxWidth: 300 }}>
                {wabas.map(destination => <option key={destination.id} value={destination.wabaId}>{destination.name} · {destination.organization.name}</option>)}
              </select>
              <button disabled={!!busy || (phoneTarget[phone.phoneNumberId] || row.wabaId) === row.wabaId} onClick={() => void movePhone(phone.phoneNumberId, phoneTarget[phone.phoneNumberId] || row.wabaId, phone.phoneNumber)}
                style={{ background: "#334155", color: "#fff", border: 0, borderRadius: 6, padding: "5px 8px", cursor: "pointer" }}>{busy === phone.phoneNumberId ? "Saving…" : "Assign number"}</button>
            </div>)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select aria-label={`Assign ${row.name} to workspace`} value={target[row.wabaId] || row.organization.id} onChange={event => setTarget(current => ({ ...current, [row.wabaId]: event.target.value }))}
              style={{ background: "#0f172a", color: "#e2e8f0", border: "1px solid #475569", borderRadius: 7, padding: "8px 10px", maxWidth: 240 }}>
              {organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}
            </select>
            <button disabled={!!busy} onClick={() => void act(row.wabaId, "assign")} style={{ background: "#0f766e", color: "#fff", border: 0, borderRadius: 7, padding: "8px 11px", cursor: "pointer", opacity: busy ? .6 : 1 }}>{busy === row.wabaId ? "Saving…" : "Assign / Enable"}</button>
            {row.status === "CONNECTED" && <button disabled={!!busy} onClick={() => void act(row.wabaId, "disable")} style={{ background: "#7f1d1d", color: "#fff", border: 0, borderRadius: 7, padding: "8px 11px", cursor: "pointer", opacity: busy ? .6 : 1 }}>Disable</button>}
          </div>
        </div>
      </article>)}
    </div>}
  </section>
}
