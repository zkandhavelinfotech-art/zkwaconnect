"use client"

import { useCallback, useEffect, useState } from "react"

type Group = { id: string; groupId: string; requestId?: string; subject: string; inviteLink?: string; status: string; createdAt?: string }
type ApiData = { groups: Group[]; pending: Group[]; phone: { id: string; number: string; displayName: string | null } }

export default function WhatsAppGroupsPage() {
  const [data, setData] = useState<ApiData | null>(null)
  const [subject, setSubject] = useState("")
  const [description, setDescription] = useState("")
  const [approval, setApproval] = useState<"approval_required" | "auto_approve">("approval_required")
  const [message, setMessage] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const load = useCallback(async () => {
    const response = await fetch("/api/whatsapp/groups")
    const body = await response.json()
    if (!response.ok) throw new Error(body.error || "Could not load WhatsApp groups.")
    setData(body)
  }, [])

  useEffect(() => { load().catch(reason => setError(reason.message)) }, [load])

  async function createGroup(event: React.FormEvent) {
    event.preventDefault()
    if (!data) return
    setBusy(true); setError(""); setNotice("")
    try {
      const response = await fetch("/api/whatsapp/groups", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", phoneNumberId: data.phone.id, subject, description, joinApprovalMode: approval }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not create group.")
      setNotice(body.message || "Group request submitted.")
      setSubject(""); setDescription("")
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not create group.") }
    finally { setBusy(false) }
  }

  async function sendGroup(groupId: string) {
    if (!data) return
    const text = (message[groupId] || "").trim()
    if (!text) return
    setBusy(true); setError(""); setNotice("")
    try {
      const response = await fetch("/api/whatsapp/groups", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", phoneNumberId: data.phone.id, groupId, text }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not send group message.")
      setNotice(`Message sent to ${groupId}.`)
      setMessage(current => ({ ...current, [groupId]: "" }))
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not send group message.") }
    finally { setBusy(false) }
  }

  const card: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16 }
  const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 7, padding: "9px 11px", fontSize: 13 }
  return <main style={{ maxWidth: 960, margin: "0 auto", padding: 22, color: "#183633" }}>
    <header style={{ marginBottom: 18 }}>
      <h1 style={{ margin: 0, fontFamily: "Sora,sans-serif", fontSize: 22 }}>WhatsApp Groups</h1>
      <p style={{ margin: "6px 0 0", color: "#647b77", fontSize: 13 }}>Create API managed groups, share their invite link, and send messages. Meta must enable Groups API for the connected number.</p>
      {data && <div style={{ marginTop: 8, fontSize: 12, color: "#49615e" }}>Using {data.phone.displayName || data.phone.number} · +{data.phone.number}</div>}
    </header>
    {error && <div role="alert" style={{ ...card, color: "#991b1b", background: "#fef2f2", marginBottom: 12 }}>{error}</div>}
    {notice && <div role="status" style={{ ...card, color: "#166534", background: "#f0fdf4", marginBottom: 12 }}>{notice}</div>}
    <form onSubmit={createGroup} style={{ ...card, display: "grid", gap: 10, marginBottom: 16 }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>Create a group</h2>
      <input required maxLength={128} value={subject} onChange={event => setSubject(event.target.value)} placeholder="Group name" style={field} />
      <textarea maxLength={2048} value={description} onChange={event => setDescription(event.target.value)} placeholder="Description (optional)" rows={2} style={field} />
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 12, color: "#49615e" }}>Invite link joins:
          <select value={approval} onChange={event => setApproval(event.target.value as typeof approval)} style={{ ...field, width: "auto", marginLeft: 8 }}>
            <option value="approval_required">After admin approval</option><option value="auto_approve">Automatically</option>
          </select>
        </label>
        <button disabled={!data || busy || !subject.trim()} style={{ border: 0, borderRadius: 7, background: "#075e54", color: "#fff", padding: "9px 14px", fontWeight: 700, cursor: "pointer" }}>{busy ? "Working…" : "Create group"}</button>
      </div>
    </form>
    {(data?.pending.length || 0) > 0 && <section style={{ ...card, marginBottom: 14, background: "#fffbeb" }}>
      <h2 style={{ margin: "0 0 8px", fontSize: 14 }}>Waiting for Meta</h2>
      {data!.pending.map(group => <div key={group.requestId} style={{ fontSize: 12, padding: "5px 0" }}>{group.subject} · group creation pending</div>)}
      <button type="button" onClick={() => load().catch(reason => setError(reason.message))} style={{ marginTop: 8, border: "1px solid #d97706", background: "#fff", borderRadius: 6, padding: "5px 9px", cursor: "pointer" }}>Refresh groups</button>
    </section>}
    <section style={{ display: "grid", gap: 10 }}>
      <h2 style={{ margin: 0, fontSize: 15 }}>Active groups</h2>
      {data?.groups.length ? data.groups.map(group => <article key={group.groupId} style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, flexWrap: "wrap" }}>
          <div><strong>{group.subject || "WhatsApp group"}</strong><div style={{ marginTop: 3, color: "#647b77", fontSize: 11, overflowWrap: "anywhere" }}>{group.groupId}</div></div>
          {group.inviteLink && <a href={group.inviteLink} target="_blank" rel="noreferrer" style={{ color: "#087763", fontSize: 12, fontWeight: 700 }}>Open invite link ↗</a>}
        </div>
        {!group.inviteLink && <p style={{ fontSize: 11, color: "#647b77" }}>Invite link will appear after Meta sends the group creation webhook.</p>}
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <input aria-label={`Message ${group.subject}`} value={message[group.groupId] || ""} onChange={event => setMessage(current => ({ ...current, [group.groupId]: event.target.value }))} placeholder="Write a group message" style={field} />
          <button type="button" disabled={busy || !message[group.groupId]?.trim()} onClick={() => sendGroup(group.groupId)} style={{ border: 0, borderRadius: 7, background: "#25d366", color: "#fff", padding: "8px 13px", fontWeight: 700, cursor: "pointer" }}>Send</button>
        </div>
      </article>) : <div style={{ ...card, color: "#647b77", fontSize: 13 }}>{data ? "No active groups yet." : "Loading groups…"}</div>}
    </section>
  </main>
}
