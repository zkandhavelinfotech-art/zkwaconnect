"use client"
import { useEffect, useMemo, useState } from "react"

type Campaign = { id: string; name: string; platform: "META" | "GOOGLE"; clientId: string; clientName: string; accountId: string; accountName: string; currency: string; status: string; objective: string
  dailyBudget: number | null; startDate: string | null; endDate: string | null; metrics: { spend: number; impressions: number; reach: number | null; clicks: number; conversions: number; conversionValue: number | null; ctr: number; cpc: number; roas: number | null } }
type Client = { id: string; name: string; googleCustomerIds: string[] }
type Data = { campaigns: Campaign[]; clients: Client[]; warnings: string[] }
type Approval = { id: string; clientId: string; platform: "META" | "GOOGLE"; accountId: string; campaignId: string; action: string; changes: Record<string, unknown>; requestedBy: string; requestedAt: string; status: string }
type GoogleAsset = { adGroupId: string; adGroupName: string; adGroupStatus: string; adId?: string; adResourceName?: string; adStatus?: string; adType?: string; finalUrls: string[]; headlines: string[]; descriptions: string[] }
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
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [editing, setEditing] = useState<Campaign | null>(null)
  const [editForm, setEditForm] = useState({ name: "", dailyBudget: "", startDate: "", endDate: "" })
  const [creating, setCreating] = useState(false)
  const [createForm, setCreateForm] = useState({ clientId: "", customerId: "", name: "", adGroupName: "", finalUrl: "", dailyBudget: "", startDate: "", endDate: "", headlines: "", descriptions: "", keywords: "" })
  const [assetCampaign, setAssetCampaign] = useState<Campaign | null>(null)
  const [googleAssets, setGoogleAssets] = useState<GoogleAsset[]>([])
  const [assetForm, setAssetForm] = useState({ groupName: "", keywords: "", adGroupId: "", finalUrl: "", headlines: "", descriptions: "" })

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
  async function loadApprovals() {
    const response = await fetch("/api/partner/campaign-approvals", { cache: "no-store" })
    const body = await response.json()
    if (response.ok) setApprovals(body.approvals || [])
  }
  useEffect(() => { loadApprovals().catch(() => {}) }, [])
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
  async function requestAction(campaign: Campaign, action: string, changes: Record<string, unknown> = {}) {
    setBusy(`${campaign.platform}-${campaign.id}`); setError("")
    try {
      const response = await fetch("/api/partner/campaign-approvals", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "request", clientId: campaign.clientId, platform: campaign.platform, accountId: campaign.accountId, campaignId: campaign.id, action, changes }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not request client approval.")
      setError("Approval requested. The client action will remain unchanged until an authorized teammate approves it.")
      await loadApprovals()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not request approval.") }
    finally { setBusy("") }
  }
  async function decideApproval(approval: Approval, intent: "approve" | "reject") {
    setBusy(approval.id); setError("")
    try {
      const response = await fetch("/api/partner/campaign-approvals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ intent, approvalId: approval.id }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not update approval.")
      await loadApprovals()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update approval.") }
    finally { setBusy("") }
  }
  async function applyApproval(approval: Approval) {
    setBusy(approval.id); setError("")
    try {
      const response = await fetch("/api/partner/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId: approval.clientId,
        platform: approval.platform, accountId: approval.accountId, campaignId: approval.campaignId, action: approval.action, approvalId: approval.id, ...approval.changes }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not apply approved change.")
      setError(body.message || "Approved change applied."); await Promise.all([load(), loadApprovals()])
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not apply approved change.") }
    finally { setBusy("") }
  }
  function edit(campaign: Campaign) {
    setEditing(campaign); setEditForm({ name: campaign.name, dailyBudget: campaign.dailyBudget == null ? "" : String(campaign.dailyBudget), startDate: asDateTime(campaign.startDate), endDate: asDateTime(campaign.endDate) })
  }
  async function saveEdit(event: React.FormEvent) {
    event.preventDefault(); if (!editing) return
    await requestAction(editing, "update", { name: editForm.name, ...(editForm.dailyBudget ? { dailyBudget: Number(editForm.dailyBudget) } : {}),
      ...(editForm.startDate ? { startDate: editForm.startDate } : {}), ...(editForm.endDate ? { endDate: editForm.endDate } : {}) })
    setEditing(null)
  }
  async function createGoogle(event: React.FormEvent) {
    event.preventDefault(); setBusy("create"); setError("")
    try {
      const response = await fetch("/api/partner/campaigns", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...createForm,
        dailyBudget: Number(createForm.dailyBudget), startDate: createForm.startDate, endDate: createForm.endDate,
        headlines:createForm.headlines.split("\n").map(value=>value.trim()).filter(Boolean), descriptions:createForm.descriptions.split("\n").map(value=>value.trim()).filter(Boolean),
        keywords:createForm.keywords.split("\n").map(value=>value.trim()).filter(Boolean) }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not create campaign.")
      setError(body.message); setCreating(false); await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not create campaign.") }
    finally { setBusy("") }
  }
  async function openGoogleAssets(campaign: Campaign) {
    setAssetCampaign(campaign); setGoogleAssets([]); setError("")
    try {
      const params = new URLSearchParams({ clientId: campaign.clientId, customerId: campaign.accountId.replace(/\D/g, ""), campaignId: campaign.id })
      const response = await fetch(`/api/partner/google-ads/assets?${params}`, { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load Google Ads assets.")
      setGoogleAssets(body.assets || [])
      setAssetForm(current => ({ ...current, adGroupId: body.assets?.[0]?.adGroupId || "" }))
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load Google Ads assets.") }
  }
  async function mutateGoogleAsset(payload: Record<string, unknown>) {
    if (!assetCampaign) return
    setBusy("google-assets"); setError("")
    try {
      const response = await fetch("/api/partner/google-ads/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        clientId: assetCampaign.clientId, customerId: assetCampaign.accountId.replace(/\D/g, ""), campaignId: assetCampaign.id, ...payload }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Google Ads asset update failed.")
      setError(body.message || "Google Ads updated.")
      await openGoogleAssets(assetCampaign)
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Google Ads asset update failed.") }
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
    {approvals.filter(item => item.status === "PENDING" || item.status === "APPROVED").length > 0 && <div style={{ margin: "0 16px 12px", padding: 12, border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 8 }}>
      <strong style={{ fontSize: 12 }}>Client campaign approvals</strong>
      {approvals.filter(item => item.status === "PENDING" || item.status === "APPROVED").map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap", borderTop: "1px solid #fde68a", paddingTop: 8, marginTop: 8, fontSize: 11 }}>
        <span>{item.platform} · {item.clientId} · {item.action} · campaign {item.campaignId} · {item.status.toLowerCase()}</span>
        <span style={{ display: "flex", gap: 5 }}>{item.status === "PENDING" && <><button type="button" disabled={!!busy} onClick={() => decideApproval(item, "approve")} style={button()}>Approve</button><button type="button" disabled={!!busy} onClick={() => decideApproval(item, "reject")} style={button()}>Reject</button></>}{item.status === "APPROVED" && <button type="button" disabled={!!busy} onClick={() => applyApproval(item)} style={button(true)}>Apply approved change</button>}</span>
      </div>)}
    </div>}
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
          <button type="button" disabled={!!busy} onClick={() => requestAction(campaign, /PAUSED/i.test(campaign.status) ? "resume" : "pause")} style={button()}>{/PAUSED/i.test(campaign.status) ? "Request resume" : "Request pause"}</button>
          <button type="button" disabled={!!busy} onClick={() => edit(campaign)} style={button()}>Request edit</button>
          {campaign.platform === "GOOGLE" && /PAUSED/i.test(campaign.status) && <button type="button" disabled={!!busy} onClick={() => openGoogleAssets(campaign)} style={button()}>Manage Search ads</button>}
          <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(`Duplicate ${campaign.name}? The copy is paused.`)) action(campaign, "duplicate") }} style={button()}>Duplicate</button>
          <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(`Request approval to remove ${campaign.name}?`)) requestAction(campaign, "delete") }} style={{ ...button(), color: "#b91c1c" }}>Request removal</button>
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
      <p style={{ fontSize: 11, color: "#92400e" }}>These changes are submitted for client approval and are not applied immediately.</p>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 7, marginTop: 12 }}><button type="button" onClick={() => setEditing(null)} style={button()}>Cancel</button><button disabled={!!busy} style={button(true)}>Request approval</button></div>
    </form></div>}
    {creating && <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 120, background: "rgba(15,23,42,.45)", display: "grid", placeItems: "center", padding: 16 }}><form onSubmit={createGoogle} style={{ ...card, width: "min(560px,100%)", maxHeight: "90vh", overflowY: "auto", margin: 0 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Create Google Search campaign</h3>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Client<select required value={createForm.clientId} onChange={event => { const id = event.target.value; const client = data?.clients.find(item => item.id === id); setCreateForm({ ...createForm, clientId: id, customerId: client?.googleCustomerIds[0] || "" }) }} style={field}>{data?.clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Google Ads customer<select required value={createForm.customerId} onChange={event => setCreateForm({ ...createForm, customerId: event.target.value })} style={field}>{selectedClient?.googleCustomerIds.map(id => <option key={id} value={id}>{id}</option>)}</select></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Campaign name<input required minLength={3} value={createForm.name} onChange={event => setCreateForm({ ...createForm, name: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Ad group name<input required minLength={3} value={createForm.adGroupName} onChange={event => setCreateForm({ ...createForm, adGroupName: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Daily budget<input required type="number" min="0.01" step="0.01" value={createForm.dailyBudget} onChange={event => setCreateForm({ ...createForm, dailyBudget: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Landing page URL<input required type="url" placeholder="https://example.com/landing" value={createForm.finalUrl} onChange={event => setCreateForm({ ...createForm, finalUrl: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Keywords (one per line; up to 100)<textarea required rows={3} value={createForm.keywords} onChange={event => setCreateForm({ ...createForm, keywords: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Headlines (3–15; max 30 characters each)<textarea required rows={4} value={createForm.headlines} onChange={event => setCreateForm({ ...createForm, headlines: event.target.value })} style={field} /></label>
      <label style={{ display: "grid", gap: 5, fontSize: 11, marginBottom: 9 }}>Descriptions (2–4; max 90 characters each)<textarea required rows={3} value={createForm.descriptions} onChange={event => setCreateForm({ ...createForm, descriptions: event.target.value })} style={field} /></label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}><label style={{ display: "grid", gap: 5, fontSize: 11 }}>Start date<input type="date" value={createForm.startDate} onChange={event => setCreateForm({ ...createForm, startDate: event.target.value })} style={field} /></label><label style={{ display: "grid", gap: 5, fontSize: 11 }}>End date<input type="date" value={createForm.endDate} onChange={event => setCreateForm({ ...createForm, endDate: event.target.value })} style={field} /></label></div>
      <p style={{ fontSize: 11, color: "#64748b" }}>Creates a paused Search campaign with its ad group, broad-match keywords, and responsive search ad. Review policy status and make any edits in Google Ads before activation.</p>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 7 }}><button type="button" onClick={() => setCreating(false)} style={button()}>Cancel</button><button disabled={!!busy || !createForm.customerId} style={button(true)}>Create paused campaign</button></div>
    </form></div>}
    {assetCampaign && <div role="dialog" aria-modal="true" aria-label="Manage Google Search ads" style={{ position: "fixed", inset: 0, zIndex: 121, background: "rgba(15,23,42,.5)", display: "grid", placeItems: "center", padding: 16 }}><div style={{ ...card, width: "min(760px,100%)", maxHeight: "90vh", overflowY: "auto", margin: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><h3 style={{ margin: 0, fontSize: 16 }}>Search assets · {assetCampaign.name}</h3><button type="button" onClick={() => setAssetCampaign(null)} style={button()}>Close</button></div>
      <p style={{ fontSize: 11, color: "#92400e" }}>Asset changes are allowed only while the campaign is paused. New ad groups, keywords and ads are created paused. Approve campaign activation separately.</p>
      {googleAssets.map((asset, index) => <div key={`${asset.adGroupId}-${asset.adId || index}`} style={{ border: "1px solid #e2e8f0", borderRadius: 7, padding: 10, marginBottom: 8, fontSize: 11 }}>
        <strong>{asset.adGroupName}</strong> · {asset.adGroupStatus}{asset.adId && <><div style={{ marginTop: 4 }}>Ad {asset.adId} · {asset.adType} · {asset.adStatus}</div><div>{asset.headlines.join(" · ")}</div><div style={{ color: "#64748b" }}>{asset.descriptions.join(" · ")}</div>
          <div style={{ display: "flex", gap: 5, marginTop: 6 }}><button type="button" disabled={!!busy} onClick={() => mutateGoogleAsset({ action: /PAUSED/i.test(asset.adStatus || "") ? "resume_ad" : "pause_ad", adGroupId: asset.adGroupId, adId: asset.adId })} style={button()}>{/PAUSED/i.test(asset.adStatus || "") ? "Enable ad" : "Pause ad"}</button><button type="button" disabled={!!busy} onClick={() => { if (window.confirm("Remove this ad permanently from Google Ads?")) mutateGoogleAsset({ action: "remove_ad", adGroupId: asset.adGroupId, adId: asset.adId }) }} style={button()}>Remove ad</button></div></>}</div>)}
      <form onSubmit={event => { event.preventDefault(); mutateGoogleAsset({ action: "create_ad_group", name: assetForm.groupName, keywords: assetForm.keywords.split("\n").map(value => value.trim()).filter(Boolean) }) }} style={{ borderTop: "1px solid #e2e8f0", paddingTop: 10, marginTop: 12 }}>
        <strong style={{ fontSize: 12 }}>Add a paused ad group</strong><input required placeholder="Ad group name" value={assetForm.groupName} onChange={event => setAssetForm({ ...assetForm, groupName: event.target.value })} style={{ ...field, width: "100%", marginTop: 7 }} /><textarea required rows={3} placeholder="Keywords, one per line" value={assetForm.keywords} onChange={event => setAssetForm({ ...assetForm, keywords: event.target.value })} style={{ ...field, width: "100%", marginTop: 7 }} /><button disabled={!!busy} style={{ ...button(true), marginTop: 7 }}>Create ad group & keywords</button>
      </form>
      <form onSubmit={event => { event.preventDefault(); mutateGoogleAsset({ action: "create_ad", adGroupId: assetForm.adGroupId, finalUrl: assetForm.finalUrl, headlines: assetForm.headlines.split("\n").map(value => value.trim()).filter(Boolean), descriptions: assetForm.descriptions.split("\n").map(value => value.trim()).filter(Boolean) }) }} style={{ borderTop: "1px solid #e2e8f0", paddingTop: 10, marginTop: 12 }}>
        <strong style={{ fontSize: 12 }}>Add a paused responsive search ad</strong><select required value={assetForm.adGroupId} onChange={event => setAssetForm({ ...assetForm, adGroupId: event.target.value })} style={{ ...field, width: "100%", marginTop: 7 }}><option value="">Choose an ad group</option>{[...new Map(googleAssets.map(asset => [asset.adGroupId, asset])).values()].map(asset => <option key={asset.adGroupId} value={asset.adGroupId}>{asset.adGroupName}</option>)}</select>
        <input required type="url" placeholder="Landing page URL" value={assetForm.finalUrl} onChange={event => setAssetForm({ ...assetForm, finalUrl: event.target.value })} style={{ ...field, width: "100%", marginTop: 7 }} /><textarea required rows={3} placeholder="3–15 headlines, one per line (30 chars max)" value={assetForm.headlines} onChange={event => setAssetForm({ ...assetForm, headlines: event.target.value })} style={{ ...field, width: "100%", marginTop: 7 }} /><textarea required rows={2} placeholder="2–4 descriptions, one per line (90 chars max)" value={assetForm.descriptions} onChange={event => setAssetForm({ ...assetForm, descriptions: event.target.value })} style={{ ...field, width: "100%", marginTop: 7 }} /><button disabled={!!busy || !assetForm.adGroupId} style={{ ...button(true), marginTop: 7 }}>Create paused ad</button>
      </form>
    </div></div>}
  </section>
}
