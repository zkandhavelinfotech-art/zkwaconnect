"use client"
import { useEffect, useState } from "react"

type Rule = { key: string; op: "equals" | "contains" | "exists" | "missing"; value: string }
type Filters = {
  tagsAny: string[]
  tagsAll: string[]
  tagsNone: string[]
  consent: "ALL" | "OPTED_IN" | "NOT_OPTED_IN"
  sources: string[]
  addedWithinDays: number | null
  messagedWithinDays: number | null
  attributes: Rule[]
  campaign: { id: string; status: "received" | "delivered" | "read" | "not_read" | "replied" | "clicked" | "not_clicked" | "failed" } | null
  adInteraction: "ALL" | "CLICKED_AD_NO_REPLY" | "CLICKED_AD_ANY" | "AD_CONVERTED" | "NO_AD_CLICK"
  commerceStatus: "ALL" | "ABANDONED_CART" | "PURCHASED" | "REPEAT_BUYER" | "NO_PURCHASE"
  minOrderValue: number | null
  inactiveDays: number | null
  metaAdCampaignId: string | null
}

type Segment = {
  id: string
  name: string
  filters: Filters
  isSmart?: boolean
  description: string
  count: number
  optedIn: number
  updatedAt: string
}

const EMPTY: Filters = {
  tagsAny: [],
  tagsAll: [],
  tagsNone: [],
  consent: "ALL",
  sources: [],
  addedWithinDays: null,
  messagedWithinDays: null,
  attributes: [],
  campaign: null,
  adInteraction: "ALL",
  commerceStatus: "ALL",
  minOrderValue: null,
  inactiveDays: null,
  metaAdCampaignId: null,
}

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 20, marginBottom: 18 }
const input: React.CSSProperties = { boxSizing: "border-box", border: "1px solid #cbd5d3", borderRadius: 6, padding: "8px 10px", fontSize: 13, color: "#183633", background: "#fff" }
const label: React.CSSProperties = { display: "block", fontSize: 11, fontWeight: 700, color: "#526763", margin: "12px 0 6px" }
const primary: React.CSSProperties = { border: 0, borderRadius: 6, padding: "9px 14px", background: "#075e54", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", textDecoration: "none" }
const ghost: React.CSSProperties = { ...primary, background: "#fff", color: "#075e54", border: "1px solid #cbd5d3" }

const CAMPAIGN_STATUS: [Filters["campaign"] extends infer T ? T extends { status: infer S } ? S : never : never, string][] = [
  ["received", "received"],
  ["delivered", "got it delivered"],
  ["read", "read"],
  ["not_read", "received but didn't read"],
  ["replied", "replied to"],
  ["clicked", "clicked a link in"],
  ["not_clicked", "received but didn't click"],
  ["failed", "failed to receive"]
]

function Tags({ value, onChange, options, placeholder }: { value: string[]; onChange: (next: string[]) => void; options: string[]; placeholder: string }) {
  const [text, setText] = useState("")
  const add = (tag: string) => { const clean = tag.trim().slice(0, 40); if (clean && !value.includes(clean)) onChange([...value, clean]); setText("") }
  return <div>
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: value.length ? 6 : 0 }}>
      {value.map(tag => <span key={tag} style={{ background: "#eef2ff", color: "#4338ca", borderRadius: 12, padding: "3px 9px", fontSize: 11 }}>
        {tag} <button type="button" aria-label={`Remove ${tag}`} onClick={() => onChange(value.filter(item => item !== tag))} style={{ border: 0, background: "none", cursor: "pointer", color: "#4338ca" }}>✕</button>
      </span>)}
    </div>
    <input list="segment-tags" value={text} placeholder={placeholder} onChange={event => setText(event.target.value)}
      onKeyDown={event => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); add(text) } }} onBlur={() => text && add(text)} style={{ ...input, width: "100%" }} />
    <datalist id="segment-tags">{options.map(option => <option key={option} value={option} />)}</datalist>
  </div>
}

export default function SegmentsPage() {
  const [segments, setSegments] = useState<Segment[]>([])
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([])
  const [metaAdCampaigns, setMetaAdCampaigns] = useState<{ id: string; name: string; type: string }[]>([])
  const [metaAdCampaignCache, setMetaAdCampaignCache] = useState<{ source: string; updatedAt: string | null } | null>(null)
  const [attributeKeys, setAttributeKeys] = useState<string[]>([])
  const [sources, setSources] = useState<string[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [editing, setEditing] = useState<{ id?: string; name: string; filters: Filters } | null>(null)
  const [preview, setPreview] = useState<{ count: number; optedIn: number; sample: { name: string | null; phone: string }[] } | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [syncingSegmentId, setSyncingSegmentId] = useState<string | null>(null)
  const [tabFilter, setTabFilter] = useState<"ALL" | "SMART" | "CUSTOM">("ALL")

  async function load() {
    const [a, b] = await Promise.all([fetch("/api/segments"), fetch("/api/contacts?page=1")])
    const [body, contacts] = await Promise.all([a.json(), b.json()])
    if (!a.ok) throw new Error(body.error || "Could not load segments.")
    setSegments(body.segments || [])
    setCampaigns(body.campaigns || [])
    setMetaAdCampaigns(body.metaAdCampaigns || [])
    setMetaAdCampaignCache(body.metaAdCampaignCache || null)
    setAttributeKeys(body.attributeKeys || [])
    setSources(body.sources || [])
    setTags((contacts.tags || []).map((item: { tag: string }) => item.tag))
  }

  useEffect(() => {
    load().catch(reason => setError(reason.message))
    if (new URLSearchParams(window.location.search).has("new")) setEditing({ name: "", filters: EMPTY })
  }, [])

  // Live count while editing.
  useEffect(() => {
    if (!editing) return
    const timer = setTimeout(() => {
      fetch("/api/segments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preview: true, filters: editing.filters }) })
        .then(async response => { const body = await response.json(); if (response.ok) setPreview(body); else setPreview(null) }).catch(() => setPreview(null))
    }, 350)
    return () => clearTimeout(timer)
  }, [editing])

  const f = editing?.filters
  const setF = (patch: Partial<Filters>) => setEditing(current => current && { ...current, filters: { ...current.filters, ...patch } })

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!editing) return
    setError(""); setNotice("")
    const response = await fetch("/api/segments", { method: editing.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing) })
    const body = await response.json()
    if (!response.ok) { setError(body.error || "Could not save."); return }
    setNotice(body.message); setEditing(null); setPreview(null); await load()
  }

  async function remove(segment: Segment) {
    if (!window.confirm(`Delete segment “${segment.name}”? Contacts are not deleted.`)) return
    const response = await fetch(`/api/segments?id=${segment.id}`, { method: "DELETE" })
    const body = await response.json()
    if (!response.ok) { setError(body.error); return }
    setNotice(body.message); await load()
  }

  async function syncSegmentToMeta(segment: Segment, createLookalike = false) {
    setSyncingSegmentId(segment.id)
    setError(""); setNotice("")
    try {
      const res = await fetch("/api/meta/audiences/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "SEGMENT",
          segmentId: segment.id,
          audienceName: `ZKWA - Segment: ${segment.name}`
        })
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || "Failed to sync segment to Meta Custom Audience.")

      let successMsg = body.message || `Successfully synced ${body.contactsProcessed} contacts from segment "${segment.name}" to Meta Custom Audience!`

      if (createLookalike && body.audienceId) {
        try {
          const lalRes = await fetch("/api/meta/audiences/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "create_lookalike",
              seedAudienceId: body.audienceId,
              ratio: 0.01,
              country: "IN",
              lookalikeName: `ZKWA - 1% Lookalike of ${segment.name}`,
            }),
          })
          const lalData = await lalRes.json()
          if (lalRes.ok && lalData.ok) {
            successMsg += ` Plus created Meta 1% Lookalike (${lalData.audienceName}) with ~4.5 Lakhs prospective customer reach!`
          }
        } catch (lalErr) {
          console.warn("[Lookalike Segment] Non-blocking warning:", lalErr)
        }
      }

      setNotice(successMsg)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to sync segment to Meta.")
    } finally {
      setSyncingSegmentId(null)
    }
  }

  const filteredSegments = segments.filter(seg => {
    if (tabFilter === "SMART") return seg.isSmart
    if (tabFilter === "CUSTOM") return !seg.isSmart
    return true
  })

  return (
    <div style={{ maxWidth: 980 }}>
      <a href="/app/contacts" style={{ fontSize: 12, color: "#075e54", fontWeight: 700, textDecoration: "none" }}>← Contacts</a>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", margin: "8px 0 18px" }}>
        <div>
          <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, fontWeight: 700, color: "#0f172a", margin: 0 }}>
            Dynamic Retargeting Segments
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0" }}>
            Auto-evaluating audience segments for Meta Ads &amp; WhatsApp broadcasts. Contacts update dynamically in real time based on ad clicks, orders, and chat activity.
          </p>
        </div>
        {!editing && (
          <button onClick={() => { setEditing({ name: "", filters: EMPTY }); setPreview(null) }} style={{ ...primary, fontSize: 13, padding: "10px 16px" }}>
            + New segment
          </button>
        )}
      </div>

      {error && <div role="alert" style={{ padding: 11, background: "#fff1f0", color: "#9f2d22", borderRadius: 6, marginBottom: 14, fontSize: 13 }}>{error}</div>}
      {notice && <div role="status" style={{ padding: 11, background: "#eaf8f1", color: "#176b4b", borderRadius: 6, marginBottom: 14, fontSize: 13 }}>{notice}</div>}

      {/* 1-CLICK DYNAMIC RETARGETING PRESETS */}
      <div style={{ background: "linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)", border: "1.5px solid #cbd5e1", borderRadius: 10, padding: "16px 18px", marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", color: "#0f172a", display: "flex", alignItems: "center", gap: 6 }}>
            <span>⚡</span> 1-Click Smart Auto-Segmentation Presets
          </div>
          <span style={{ fontSize: 11, background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: 6, fontWeight: 700 }}>
            Enterprise Retargeting Rules
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 10 }}>
          <button
            type="button"
            onClick={() => {
              setEditing({
                name: "🎯 Clicked Ad but did not reply",
                filters: { ...EMPTY, adInteraction: "CLICKED_AD_NO_REPLY", consent: "ALL" },
              })
              window.scrollTo({ top: 180, behavior: "smooth" })
            }}
            style={{ textAlign: "left", padding: "12px 14px", background: "#fff", border: "1.5px solid #cbd5e1", borderRadius: 8, cursor: "pointer", transition: "all 0.15s" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>🎯 Clicked Ad But Did Not Reply</div>
              <span style={{ fontSize: 10, background: "#fef3c7", color: "#92400e", padding: "1px 6px", borderRadius: 4, fontWeight: 800 }}>HOT LEAD</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
              Contacts referred via Meta Ads who have not sent an inbound reply. Re-engage with an irresistible introductory offer.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing({
                name: "🛒 Abandoned WhatsApp Cart",
                filters: { ...EMPTY, commerceStatus: "ABANDONED_CART", consent: "ALL" },
              })
              window.scrollTo({ top: 180, behavior: "smooth" })
            }}
            style={{ textAlign: "left", padding: "12px 14px", background: "#fff", border: "1.5px solid #cbd5e1", borderRadius: 8, cursor: "pointer", transition: "all 0.15s" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>🛒 Abandoned WhatsApp Cart</div>
              <span style={{ fontSize: 10, background: "#fee2e2", color: "#b91c1c", padding: "1px 6px", borderRadius: 4, fontWeight: 800 }}>HIGH INTENT</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
              Customers who initiated checkout on WhatsApp or catalog but have not completed payment. Send 10% coupon recovery nudge.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing({
                name: "💤 Inactive Contacts (30+ Days)",
                filters: { ...EMPTY, inactiveDays: 30, consent: "OPTED_IN" },
              })
              window.scrollTo({ top: 180, behavior: "smooth" })
            }}
            style={{ textAlign: "left", padding: "12px 14px", background: "#fff", border: "1.5px solid #cbd5e1", borderRadius: 8, cursor: "pointer", transition: "all 0.15s" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>💤 Inactive Contacts (30+ Days)</div>
              <span style={{ fontSize: 10, background: "#e0f2fe", color: "#0369a1", padding: "1px 6px", borderRadius: 4, fontWeight: 800 }}>WIN-BACK</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
              Opted-in audience with zero conversations or orders in the past 30 days. Win back with new arrivals or restock alerts.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing({
                name: "👑 High-Value VIP Buyers (₹1,500+)",
                filters: { ...EMPTY, commerceStatus: "PURCHASED", minOrderValue: 1500, consent: "ALL" },
              })
              window.scrollTo({ top: 180, behavior: "smooth" })
            }}
            style={{ textAlign: "left", padding: "12px 14px", background: "#fff", border: "1.5px solid #cbd5e1", borderRadius: 8, cursor: "pointer", transition: "all 0.15s" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>👑 High-Value VIP Buyers (₹1,500+)</div>
              <span style={{ fontSize: 10, background: "#f3e8ff", color: "#7e22ce", padding: "1px 6px", borderRadius: 4, fontWeight: 800 }}>VIP CLUB</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
              Customers with high average order value. Create a 1% Meta Lookalike Audience to find similar high-spending buyers.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing({
                name: "🔁 Repeat WhatsApp Purchasers",
                filters: { ...EMPTY, commerceStatus: "REPEAT_BUYER", consent: "ALL" },
              })
              window.scrollTo({ top: 180, behavior: "smooth" })
            }}
            style={{ textAlign: "left", padding: "12px 14px", background: "#fff", border: "1.5px solid #cbd5e1", borderRadius: 8, cursor: "pointer", transition: "all 0.15s" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>🔁 Repeat WhatsApp Purchasers</div>
              <span style={{ fontSize: 10, background: "#dcfce7", color: "#15803d", padding: "1px 6px", borderRadius: 4, fontWeight: 800 }}>LOYALTY</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
              Loyal customers who bought multiple times. Send referral bonus or request Google/WhatsApp product reviews.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing({
                name: "🌿 Meta Ad Leads (All CTWA)",
                filters: { ...EMPTY, adInteraction: "CLICKED_AD_ANY", consent: "ALL" },
              })
              window.scrollTo({ top: 180, behavior: "smooth" })
            }}
            style={{ textAlign: "left", padding: "12px 14px", background: "#fff", border: "1.5px solid #cbd5e1", borderRadius: 8, cursor: "pointer", transition: "all 0.15s" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>🌿 Meta Ad Inbound Leads (All)</div>
              <span style={{ fontSize: 10, background: "#ecfdf5", color: "#065f46", padding: "1px 6px", borderRadius: 4, fontWeight: 800 }}>CTWA TRAFFIC</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
              All prospects acquired from Meta Ads Click-to-WhatsApp campaigns. Ready for 1-click Custom Audience sync.
            </div>
          </button>
        </div>
      </div>

      {/* SEGMENT BUILDER FORM */}
      {editing && f && (
        <form onSubmit={save} style={card}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1.6fr) minmax(220px,1fr)", gap: 24 }} className="zk-seg-grid">
            <div>
              <label style={{ ...label, marginTop: 0 }}>Segment Name</label>
              <input
                required
                minLength={2}
                maxLength={60}
                value={editing.name}
                onChange={event => setEditing({ ...editing, name: event.target.value })}
                placeholder="e.g. Clicked Hair Oil Ad but did not purchase"
                style={{ ...input, width: "100%", fontWeight: 700 }}
              />

              {/* 1. META AD RETARGETING RULES */}
              <div style={{ marginTop: 14, background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 8, padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#14532d", display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <span>🎯</span> Meta Ads Click &amp; Retargeting Conditions
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
                  <div>
                    <label style={{ ...label, marginTop: 0 }}>Ad Interaction Status</label>
                    <select
                      value={f.adInteraction || "ALL"}
                      onChange={e => setF({ adInteraction: e.target.value as any })}
                      style={{ ...input, width: "100%", fontWeight: 600 }}
                    >
                      <option value="ALL">— Any (No Ad Filter) —</option>
                      <option value="CLICKED_AD_NO_REPLY">🎯 Clicked Ad but did not reply</option>
                      <option value="CLICKED_AD_ANY">⚡ Clicked any Meta Ad</option>
                      <option value="AD_CONVERTED">🛒 Clicked Ad &amp; Completed Purchase</option>
                      <option value="NO_AD_CLICK">⚪ Never clicked a Meta Ad</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ ...label, marginTop: 0 }}>Specific Meta Ad Campaign</label>
                    {metaAdCampaignCache && <div style={{ fontSize: 10, color: "#92400e", marginBottom: 4 }}>
                      Previously saved workspace list; it may be stale. {metaAdCampaignCache.updatedAt ? `Last changed ${new Date(metaAdCampaignCache.updatedAt).toLocaleString()}.` : "Refresh campaigns in Meta Ads to update it."}
                    </div>}
                    <select
                      value={f.metaAdCampaignId || ""}
                      onChange={e => setF({ metaAdCampaignId: e.target.value || null })}
                      style={{ ...input, width: "100%" }}
                    >
                      <option value="">— Any Ad Campaign —</option>
                      {metaAdCampaigns.map(camp => (
                        <option key={camp.id} value={camp.id}>
                          {camp.name} ({camp.id})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 2. WHATSAPP COMMERCE & CART STATUS */}
              <div style={{ marginTop: 14, background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a", display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <span>🛒</span> WhatsApp Commerce &amp; Purchasing Behavior
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
                  <div>
                    <label style={{ ...label, marginTop: 0 }}>Order / Cart Status</label>
                    <select
                      value={f.commerceStatus || "ALL"}
                      onChange={e => setF({ commerceStatus: e.target.value as any })}
                      style={{ ...input, width: "100%", fontWeight: 600 }}
                    >
                      <option value="ALL">— Any (No Order Filter) —</option>
                      <option value="ABANDONED_CART">🛒 Abandoned WhatsApp Cart</option>
                      <option value="PURCHASED">🛍️ Has Purchased on WhatsApp</option>
                      <option value="REPEAT_BUYER">🔁 Repeat Purchaser (Loyal)</option>
                      <option value="NO_PURCHASE">⚪ No Purchases Yet</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ ...label, marginTop: 0 }}>Minimum Order Value (₹)</label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={f.minOrderValue ?? ""}
                      placeholder="e.g. 1500"
                      onChange={e => setF({ minOrderValue: e.target.value ? Number(e.target.value) : null })}
                      style={{ ...input, width: "100%" }}
                    />
                  </div>
                </div>
              </div>

              {/* 3. TIME-BASED & INACTIVITY RULES */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,180px),1fr))", gap: 12, marginTop: 12 }}>
                <div>
                  <label style={label}>WhatsApp Consent</label>
                  <select value={f.consent} onChange={event => setF({ consent: event.target.value as Filters["consent"] })} style={{ ...input, width: "100%" }}>
                    <option value="ALL">Any</option>
                    <option value="OPTED_IN">Opted in only</option>
                    <option value="NOT_OPTED_IN">Not opted in</option>
                  </select>
                </div>

                <div>
                  <label style={label}>Added in last … days</label>
                  <input type="number" min={1} max={3650} value={f.addedWithinDays ?? ""} placeholder="any time" onChange={event => setF({ addedWithinDays: event.target.value ? Number(event.target.value) : null })} style={{ ...input, width: "100%" }} />
                </div>

                <div>
                  <label style={label}>Inactive for … days (No chat)</label>
                  <input type="number" min={1} max={3650} value={f.inactiveDays ?? ""} placeholder="e.g. 30" onChange={event => setF({ inactiveDays: event.target.value ? Number(event.target.value) : null })} style={{ ...input, width: "100%" }} />
                </div>
              </div>

              {/* TAGS */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))", gap: 12, marginTop: 8 }}>
                <div><label style={label}>Has any of these tags</label><Tags value={f.tagsAny} onChange={tagsAny => setF({ tagsAny })} options={tags} placeholder="Type a tag, Enter" /></div>
                <div><label style={label}>Has all of these tags</label><Tags value={f.tagsAll} onChange={tagsAll => setF({ tagsAll })} options={tags} placeholder="Type a tag, Enter" /></div>
                <div><label style={label}>Doesn&apos;t have these tags</label><Tags value={f.tagsNone} onChange={tagsNone => setF({ tagsNone })} options={tags} placeholder="Type a tag, Enter" /></div>
              </div>

              {/* SOURCES */}
              {sources.length > 0 && (
                <>
                  <label style={label}>Source (any of)</label>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {sources.map(source => {
                      const on = f.sources.includes(source)
                      return (
                        <button type="button" key={source} onClick={() => setF({ sources: on ? f.sources.filter(item => item !== source) : [...f.sources, source] })}
                          style={{ border: `1px solid ${on ? "#075e54" : "#d7e2df"}`, background: on ? "#075e54" : "#fff", color: on ? "#fff" : "#365b57", borderRadius: 14, padding: "4px 10px", fontSize: 11, cursor: "pointer" }}>
                          {on ? "✓ " : ""}{source.toLowerCase().replace(/_/g, " ")}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}

              {/* CUSTOM ATTRIBUTES */}
              <label style={label}>Custom Customer Attributes</label>
              {f.attributes.map((rule, index) => (
                <div key={index} style={{ display: "grid", gridTemplateColumns: "1fr 130px 1fr auto", gap: 6, marginBottom: 6 }}>
                  <input list="segment-fields" value={rule.key} placeholder="field, e.g. city" onChange={event => setF({ attributes: f.attributes.map((item, i) => i === index ? { ...item, key: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") } : item) })} style={input} />
                  <select value={rule.op} onChange={event => setF({ attributes: f.attributes.map((item, i) => i === index ? { ...item, op: event.target.value as Rule["op"] } : item) })} style={input}>
                    <option value="equals">is</option><option value="contains">contains</option><option value="exists">is set</option><option value="missing">is empty</option>
                  </select>
                  {rule.op === "equals" || rule.op === "contains" ? <input value={rule.value} placeholder="value (case-sensitive)" onChange={event => setF({ attributes: f.attributes.map((item, i) => i === index ? { ...item, value: event.target.value } : item) })} style={input} /> : <span />}
                  <button type="button" aria-label="Remove rule" onClick={() => setF({ attributes: f.attributes.filter((_, i) => i !== index) })} style={{ border: 0, background: "none", color: "#b91c1c", cursor: "pointer" }}>✕</button>
                </div>
              ))}
              <datalist id="segment-fields">{attributeKeys.map(key => <option key={key} value={key} />)}</datalist>
              {f.attributes.length < 10 && <button type="button" onClick={() => setF({ attributes: [...f.attributes, { key: attributeKeys[0] || "", op: "equals", value: "" }] })} style={{ ...ghost, padding: "5px 10px", fontSize: 11 }}>+ Add attribute rule</button>}
            </div>

            {/* LIVE PREVIEW SIDEBAR */}
            <aside style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 18, alignSelf: "start", position: "sticky", top: 80 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>Matching Contacts</div>
              <div style={{ fontFamily: "Sora,sans-serif", fontSize: 32, fontWeight: 900, color: "#075e54", margin: "4px 0" }}>
                {preview ? preview.count.toLocaleString("en-IN") : "…"}
              </div>
              {preview && <div style={{ fontSize: 12, color: "#059669", fontWeight: 600 }}>{preview.optedIn.toLocaleString("en-IN")} opted in for WhatsApp broadcast</div>}
              {preview?.sample.length ? (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>Sample contacts:</div>
                  <ul style={{ fontSize: 12, color: "#334155", paddingLeft: 16, margin: 0 }}>
                    {preview.sample.map(item => <li key={item.phone}>{item.name || `+${item.phone}`}</li>)}
                  </ul>
                </div>
              ) : null}
              <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
                <button type="submit" style={{ ...primary, flex: 1 }}>{editing.id ? "Update Segment" : "Save Segment"}</button>
                <button type="button" onClick={() => { setEditing(null); setPreview(null) }} style={{ ...ghost, color: "#64748b" }}>Cancel</button>
              </div>
            </aside>
          </div>
        </form>
      )}

      {/* SEGMENTS LIST VIEW */}
      <section style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, background: "#f8fafc" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>Saved Segments</span>
            <span style={{ fontSize: 11, background: "#e2e8f0", padding: "1px 7px", borderRadius: 10, fontWeight: 700, color: "#475569" }}>
              {segments.length}
            </span>
          </div>

          <div style={{ display: "inline-flex", background: "#e2e8f0", padding: 3, borderRadius: 6 }}>
            {(["ALL", "SMART", "CUSTOM"] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setTabFilter(tab)}
                style={{
                  border: 0,
                  borderRadius: 4,
                  padding: "5px 10px",
                  background: tabFilter === tab ? "#fff" : "transparent",
                  color: tabFilter === tab ? "#075e54" : "#64748b",
                  fontWeight: 700,
                  fontSize: 11,
                  cursor: "pointer",
                }}
              >
                {tab === "ALL" ? `All (${segments.length})` : tab === "SMART" ? `⚡ Smart Auto-Segments (${segments.filter(s => s.isSmart).length})` : `Custom (${segments.filter(s => !s.isSmart).length})`}
              </button>
            ))}
          </div>
        </div>

        {filteredSegments.length ? (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
            <thead style={{ background: "#f8fafc", color: "#647b77" }}>
              <tr>
                {["Segment Name", "Contacts", "Opted In", "Actions"].map(text => (
                  <th key={text} style={{ padding: "12px 14px", fontWeight: 700 }}>{text}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredSegments.map(segment => (
                <tr key={segment.id} style={{ borderTop: "1px solid #edf1f0", verticalAlign: "top" }}>
                  <td style={{ padding: "12px 14px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 800, color: "#0f172a", fontSize: 13 }}>{segment.name}</span>
                      {segment.isSmart && (
                        <span style={{ background: "#dcfce7", color: "#166534", fontSize: 10, fontWeight: 800, padding: "1px 6px", borderRadius: 4, display: "inline-flex", alignItems: "center", gap: 2 }}>
                          ⚡ SMART AUTO-SEGMENT
                        </span>
                      )}
                    </div>
                    <div style={{ color: "#64748b", fontSize: 11.5, marginTop: 4 }}>{segment.description}</div>
                  </td>
                  <td style={{ padding: "12px 14px", fontWeight: 800, color: "#075e54", fontSize: 14 }}>
                    {segment.count.toLocaleString("en-IN")}
                  </td>
                  <td style={{ padding: "12px 14px", color: "#166534", fontWeight: 600 }}>
                    {segment.optedIn.toLocaleString("en-IN")}
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                      <a href={`/app/contacts?segment=${segment.id}`} style={{ ...ghost, padding: "5px 9px", fontSize: 11 }}>View</a>
                      <a href={`/api/contacts?segment=${segment.id}&format=csv`} style={{ ...ghost, padding: "5px 9px", fontSize: 11 }}>⬇ Export</a>
                      <a href={`/app/campaigns?segment=${segment.id}`} style={{ ...primary, padding: "5px 9px", fontSize: 11 }}>📣 Broadcast</a>
                      <button
                        type="button"
                        disabled={syncingSegmentId === segment.id}
                        onClick={() => syncSegmentToMeta(segment, false)}
                        style={{ ...ghost, background: "#f0fdf4", color: "#166534", borderColor: "#86efac", padding: "5px 10px", fontSize: 11, fontWeight: 800 }}
                      >
                        {syncingSegmentId === segment.id ? "Syncing…" : "⚡ Sync to Meta"}
                      </button>
                      <button
                        type="button"
                        disabled={syncingSegmentId === segment.id}
                        onClick={() => syncSegmentToMeta(segment, true)}
                        title="Sync contacts and generate a 1% Lookalike in Meta Ads (~4.5 Lakhs Reach)"
                        style={{ ...ghost, background: "#eff6ff", color: "#1e40af", borderColor: "#93c5fd", padding: "5px 10px", fontSize: 11, fontWeight: 800 }}
                      >
                        👥 + 1% Lookalike
                      </button>
                      <button onClick={() => { setEditing({ id: segment.id, name: segment.name, filters: segment.filters }); setPreview(null); window.scrollTo({ top: 160, behavior: "smooth" }) }} style={{ ...ghost, padding: "5px 9px", fontSize: 11 }}>Edit</button>
                      <button onClick={() => remove(segment)} style={{ ...ghost, padding: "5px 9px", fontSize: 11, color: "#b91c1c" }}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p style={{ padding: 24, fontSize: 13, color: "#64748b", margin: 0, textAlign: "center" }}>
            No segments found matching the selected filter. Click a preset above to create one.
          </p>
        )}
      </section>
      <style>{`@media (max-width: 800px){ .zk-seg-grid{ grid-template-columns: 1fr !important } }`}</style>
    </div>
  )
}
