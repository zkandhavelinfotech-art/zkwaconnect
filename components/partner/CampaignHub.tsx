"use client"
import { useEffect, useMemo, useState } from "react"

type Campaign = { id: string; name: string; platform: "META" | "GOOGLE"; clientId: string; clientName: string; accountId: string; accountName: string; currency: string; status: string; objective: string
  dailyBudget: number | null; startDate: string | null; endDate: string | null; metrics: { spend: number; impressions: number; reach: number | null; clicks: number; conversions: number; conversionValue: number | null; ctr: number; cpc: number; roas: number | null } }
type Client = { id: string; name: string; googleCustomerIds: string[] }
type Data = { campaigns: Campaign[]; clients: Client[]; warnings: string[] }
const card: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16, marginBottom: 14 }
const field: React.CSSProperties = { boxSizing: "border-box", minHeight: 38, padding: "7px 9px", border: "1px solid #cbd5d3", borderRadius: 6, fontSize: 12, background: "#fff" }
const button = (primary = false): React.CSSProperties => ({ border: primary ? 0 : "1px solid #cbd5d3", borderRadius: 6, padding: "7px 10px", background: primary ? "#075e54" : "#fff", color: primary ? "#fff" : "#075e54", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" })
const asDateTime = (value?: string | null) => value ? (/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : new Date(value).toISOString().slice(0, 16)) : ""
const money = (value: number, currency: string) => `${currency} ${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function CampaignHub() {
  const [data, setData] = useState<Data | null>(null)
  const [clientFilter, setClientFilter] = useState("ALL")
  const [platformFilter, setPlatformFilter] = useState("ALL")
  const [datePreset, setDatePreset] = useState("last_30d")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")
  const [editing, setEditing] = useState<Campaign | null>(null)
  const [editForm, setEditForm] = useState({ name: "", dailyBudget: "", startDate: "", endDate: "" })
  const [creating, setCreating] = useState(false)
  const [createForm, setCreateForm] = useState({ clientId: "", customerId: "", name: "", dailyBudget: "", startDate: "", endDate: "" })

  async function load() {
    const params = new URLSearchParams({ platform: platformFilter, datePreset })
    if (clientFilter !== "ALL") params.set("clientId", clientFilter)
    const response = await fetch(`/api/partner/campaigns?${params}`)
    const body = await response.json()
    if (!response.ok) throw new Error(body.error || "Could not load campaigns.")
    setData(body)
    if (!createForm.clientId && body.clients?.[0]) setCreateForm(current => ({ ...current, clientId: body.clients[0].id, customerId: body.clients[0].googleCustomerIds?.[0] || "" }))
    return body as Data
  }
  useEffect(() => { load().catch(reason => setError(reason.message)) }, [clientFilter, platformFilter, datePreset])
  const selectedClient = useMemo(() => data?.clients.find(client => client.id === createForm.clientId), [data, createForm.clientId])

  async function action(campaign: Campaign, action: string, extras: Record<string, unknown> = {}) {
    setBusy(`${campaign.platform}-${campaign.id}`); setError("")
    try {
      const response = await fetch("/api/partner/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: campaign.clientId,
        platform: campaign.platform, accountId: campaign.accountId, campaignId: campaign.id, action, ...extras }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Campaign action failed.")
      if (body.message) setError(body.message)
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Campaign action failed.") }
    finally { setBusy("") }
  }
  function edit(campaign: Campaign) {
    setEditing(campaign); setEditForm({ name: campaign.name, dailyBudget: campaign.dailyBudget == null ? "" : String(campaign.dailyBudget), startDate: asDateTime(campaign.startDate), endDate: asDateTime(campaign.endDate) })
  }
  async function saveEdit(event: React.FormEvent) {
    event.preventDefault(); if (!editing) return
    await action(editing, "update", { name: editForm.name, ...(editForm.dailyBudget ? { dailyBudget: Number(editForm.dailyBudget) } : {}),
      startDate: editForm.startDate, endDate: editForm.endDate })
    setEditing(null)
  }
  async function createGoogle(event: React.FormEvent) {
    event.preventDefault(); setBusy("create"); setError("")
    try {
      const response = await fetch("/api/partner/campaigns", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...createForm,
        dailyBudget: Number(createForm.dailyBudget), startDate: createForm.startDate, endDate: createForm.endDate }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not create campaign.")
      setError(body.message); setCreating(false); await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not create campaign.") }
    finally { setBusy("") }
  }
  async function openMetaCreator() {
    const clientId = clientFilter !== "ALL" ? clientFilter : createForm.clientId
    if (!clientId) { setError("Choose a client first."); return }
    setBusy("meta-create")
    try {
      const response = await fetch("/api/workspaces/select", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organizationId: clientId }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not open client workspace.")
      window.location.href = "/app/ads/create"
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not open Meta campaign creator.") }
    finally { setBusy("") }
  }

  const visibleCampaigns = data?.campaigns || []
  return <section style={{ ...card, padding: 0, overflow: "hidden" }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: 16, flexWrap: "wrap" }}>
      <div><h2 style={{ margin: 0, fontSize: 16 }}>Campaign management</h2><p style={{ margin: "4px 0 0", fontSize: 11, color: "#64748b" }}>Campaign delivery, budgets and performance by client and platform.</p></div>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        <select aria-label="Filter campaigns by client" value={clientFilter} onChange={event => setClientFilter(event.target.value)} style={field}><option value="ALL">All clients</option>{data?.clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select>
        <select aria-label="Filter campaigns by platform" value={platformFilter} onChange={event => setPlatformFilter(event.target.value)} style={field}><option value="ALL">All platforms</option><option value="META">Meta</option><option value="GOOGLE">Google Ads</option></select>
        <select aria-label="Campaign insights date range" value={datePreset} onChange={event => setDatePreset(event.target.value)} style={field}><option value="last_7d">7 days</option><option value="last_30d">30 days</option><option value="this_month">This month</option><option value="last_month">Last month</option><option value="maximum">Maximum</option></select>
        <button type="button" onClick={() => setCreating(true)} style={button(true)}>Create Google Search campaign</button>
        <button type="button" disabled={busy === "meta-create"} onClick={openMetaCreator} style={button()}>Create Meta campaign</button>
      </div>
    </div>
    {error && <div role="status" style={{ margin: "0 16px 12px", padding: 9, background: "#f0fdf4", color: "#166534", borderRadius: 6, fontSize: 12 }}>{error}</div>}
    {data?.warnings?.length ? <details style={{ margin: "0 16px 12px", color: "#8a5a10", fontSize: 11 }}><summary>Some platform accounts could not be loaded ({data.warnings.length})</summary><ul>{data.warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul></details> : null}
    <div style={{ overflowX: "auto" }}><table style={{ width: "100%", minWidth: 1120, borderCollapse: "collapse", textAlign: "left", fontSize: 11 }}>
      <thead style={{ background: "#f7faf9", color: "#647b77" }}><tr>{["Campaign", "Platform / client", "Status", "Budget / schedule", "Spend", "Impr.", "Reach", "Clicks", "CTR", "CPC", "Conversions", "ROAS", "Actions"].map(label => <th key={label} style={{ padding: "10px 8px", fontWeight: 700 }}>{label}</th>)}</tr></thead>
      <tbody>{visibleCampaigns.map(campaign => <tr key={`${campaign.platform}-${campaign.accountId}-${campaign.id}`} style={{ borderTop: "1px solid #edf1f0", verticalAlign: "top" }}>
        <td style={{ padding: "10px 8px", minWidth: 150 }}><strong>{campaign.name}</strong><div style={{ color: "#64748b", marginTop: 3 }}>{campaign.objective || "Campaign"} · {campaign.accountName}</div></td>
        <td style={{ padding: "10px 8px" }}><strong>{campaign.platform === "META" ? "Meta" : "Google Ads"}</strong><div>{campaign.clientName}</div></td>
        <td style={{ padding: "10px 8px" }}>{campaign.status}</td>
        <td style={{ padding: "10px 8px", minWidth: 125 }}>{campaign.dailyBudget == null ? "Ad set budget" : `${money(campaign.dailyBudget, campaign.currency)}/day`}<div style={{ color: "#64748b" }}>{campaign.startDate ? new Date(campaign.startDate).toLocaleDateString() : "No start"} – {campaign.endDate ? new Date(campaign.endDate).toLocaleDateString() : "No end"}</div></td>
        <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>{money(campaign.metrics.spend, campaign.currency)}</td><td style={{ padding: "10px 8px" }}>{campaign.metrics.impressions.toLocaleString("en-IN")}</td>
        <td style={{ padding: "10px 8px" }}>{campaign.metrics.reach == null ? "—" : campaign.metrics.reach.toLocaleString("en-IN")}</td><td style={{ padding: "10px 8px" }}>{campaign.metrics.clicks.toLocaleString("en-IN")}</td>
        <td style={{ padding: "10px 8px" }}>{campaign.metrics.ctr.toFixed(2)}%</td><td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>{money(campaign.metrics.cpc, campaign.currency)}</td>
        <td style={{ padding: "10px 8px" }}>{campaign.metrics.conversions.toLocaleString("en-IN")}</td><td style={{ padding: "10px 8px" }}>{campaign.metrics.roas == null ? "—" : `${campaign.metrics.roas.toFixed(2)}×`}</td>
        <td style={{ padding: "8px", minWidth: 175 }}><div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          <button type="button" disabled={!!busy} onClick={() => action(campaign, /PAUSED/i.test(campaign.status) ? "resume" : "pause")} style={button()}>{/PAUSED/i.test(campaign.status) ? "Resume" : "Pause"}</button>
          <button type="button" disabled={!!busy} onClick={() => edit(campaign)} style={button()}>Edit</button>
          <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(`Duplicate ${campaign.name}? The copy is paused.`)) action(campaign, "duplicate") }} style={button()}>Duplicate</button>
          <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(`Remove ${campaign.name}? This cannot be undone.`)) action(campaign, "delete") }} style={{ ...button(), color: "#b91c1c" }}>Remove</button>
        </div></td>
      </tr>)}</tbody>
    </table></div>
    {!data && <div style={{ padding: 16, fontSize: 12, color: "#64748b" }}>Loading campaigns…</div>}
    {data && !visibleCampaigns.length && <div style={{ padding: 16, fontSize: 12, color: "#64748b" }}>No campaigns matched the selected clients and platforms.</div>}
    {editing && <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 120, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}><form onSubmit={saveEdit} style={{ ...card, width: "min(460px,100%)", margin: 0 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Edit {editing.platform === "META" ? "Meta" : "Google Ads"} campaign</h3>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Campaign name<input required value={editForm.name} onChange={event => setEditForm({ ...editForm, name: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Daily budget ({editing.currency})<input type="number" min="0.01" step="0.01" disabled={editing.platform === "META" && editing.dailyBudget == null} placeholder={editing.platform === "META" && editing.dailyBudget == null ? "Managed at ad set level" : "Leave blank to keep current"} value={editForm.dailyBudget} onChange={event => setEditForm({ ...editForm, dailyBudget: event.target.value })} style={field} /></label>
      {editing.platform === "META" && editing.dailyBudget == null && <p style={{ fontSize: 11, color: "#64748b", margin: "-4px 0 8px" }}>This campaign uses ad set budgets. Edit those in the client Ads workspace.</p>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><label style={{ display: "grid", gap: 5, fontSize: 11 }}>Start<input type="datetime-local" value={editForm.startDate} onChange={event => setEditForm({ ...editForm, startDate: event.target.value })} style={field} /></label><label style={{ display: "grid", gap: 5, fontSize: 11 }}>End<input type="datetime-local" value={editForm.endDate} onChange={event => setEditForm({ ...editForm, endDate: event.target.value })} style={field} /></label></div>
      {editing.platform === "GOOGLE" && <p style={{ fontSize: 11, color: "#8a5a10" }}>Google Ads campaign dates use account time. Clear a schedule in Google Ads if you need to remove an existing date.</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 7, marginTop: 12 }}><button type="button" onClick={() => setEditing(null)} style={button()}>Cancel</button><button disabled={!!busy} style={button(true)}>Save changes</button></div>
    </form></div>}
    {creating && <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 120, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}><form onSubmit={createGoogle} style={{ ...card, width: "min(480px,100%)", margin: 0 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Create Google Search campaign</h3>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Client<select required value={createForm.clientId} onChange={event => { const id = event.target.value; const client = data?.clients.find(item => item.id === id); setCreateForm({ ...createForm, clientId: id, customerId: client?.googleCustomerIds[0] || "" }) }} style={field}>{data?.clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Google Ads customer<select required value={createForm.customerId} onChange={event => setCreateForm({ ...createForm, customerId: event.target.value })} style={field}>{selectedClient?.googleCustomerIds.map(id => <option key={id} value={id}>{id}</option>)}</select></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Campaign name<input required minLength={3} value={createForm.name} onChange={event => setCreateForm({ ...createForm, name: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Daily budget<input required type="number" min="0.01" step="0.01" value={createForm.dailyBudget} onChange={event => setCreateForm({ ...createForm, dailyBudget: event.target.value })} style={field} /></label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><label style={{ display: "grid", gap: 5, fontSize: 11 }}>Start date<input type="date" value={createForm.startDate} onChange={event => setCreateForm({ ...createForm, startDate: event.target.value })} style={field} /></label><label style={{ display: "grid", gap: 5, fontSize: 11 }}>End date<input type="date" value={createForm.endDate} onChange={event => setCreateForm({ ...createForm, endDate: event.target.value })} style={field} /></label></div>
      <p style={{ fontSize: 11, color: "#64748b" }}>Creates a paused Search campaign with a new daily budget. Add ad groups and ads before enabling it.</p>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 7 }}><button type="button" onClick={() => setCreating(false)} style={button()}>Cancel</button><button disabled={!!busy || !createForm.customerId} style={button(true)}>Create paused campaign</button></div>
    </form></div>}
  </section>
}
