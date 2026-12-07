"use client"

import { useState } from "react"

type Kind = "BUTTONS" | "LIST" | "LOCATION_REQUEST"

export function InteractiveMessageComposer({ onClose, onSend }: {
  onClose: () => void
  onSend: (payload: Record<string, unknown>) => Promise<boolean>
}) {
  const [kind, setKind] = useState<Kind>("BUTTONS")
  const [body, setBody] = useState("")
  const [options, setOptions] = useState(["Yes", "No"])
  const [listTitle, setListTitle] = useState("Choose an option")
  const [buttonText, setButtonText] = useState("View options")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")

  async function submit() {
    setError("")
    setSending(true)
    const payload = { interactiveKind: kind, body: body.trim(), options: options.map(value => value.trim()).filter(Boolean), listTitle: listTitle.trim(), buttonText: buttonText.trim() }
    try {
      if (await onSend(payload)) onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send interactive message.")
    } finally {
      setSending(false)
    }
  }

  const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 6, padding: "7px 9px", fontSize: 12 }
  const maxOptions = kind === "BUTTONS" ? 3 : 10
  const validOptions = options.filter(value => value.trim())
  const canSend = body.trim().length > 0 && (kind === "LOCATION_REQUEST" || (validOptions.length > 0 && validOptions.length <= maxOptions))

  return <div role="dialog" aria-modal="true" aria-labelledby="interactive-title" style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(15,23,42,.42)", display: "grid", placeItems: "center", padding: 16 }}>
    <section style={{ width: "min(100%, 480px)", background: "#fff", borderRadius: 12, padding: 18, boxShadow: "0 18px 60px rgba(15,23,42,.25)" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <h2 id="interactive-title" style={{ margin: 0, fontSize: 16, color: "#102a2a" }}>Interactive WhatsApp message</h2>
        <button type="button" onClick={onClose} aria-label="Close" style={{ border: 0, background: "transparent", fontSize: 20, cursor: "pointer" }}>×</button>
      </header>
      <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 5 }}>Message type</label>
      <select value={kind} onChange={event => setKind(event.target.value as Kind)} style={{ ...field, marginBottom: 12 }}>
        <option value="BUTTONS">Reply buttons (up to 3)</option>
        <option value="LIST">List menu (up to 10)</option>
        <option value="LOCATION_REQUEST">Request customer location</option>
      </select>
      <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 5 }}>Message text</label>
      <textarea value={body} maxLength={1024} onChange={event => setBody(event.target.value)} rows={3} placeholder="What would you like to ask?" style={{ ...field, resize: "vertical", marginBottom: 4 }} />
      <div style={{ textAlign: "right", fontSize: 10, color: "#64748b", marginBottom: 12 }}>{body.length}/1024</div>
      {kind === "LIST" && <>
        <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 5 }}>List button label</label>
        <input value={buttonText} maxLength={20} onChange={event => setButtonText(event.target.value)} style={{ ...field, marginBottom: 10 }} />
        <label style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 5 }}>Section title</label>
        <input value={listTitle} maxLength={24} onChange={event => setListTitle(event.target.value)} style={{ ...field, marginBottom: 10 }} />
      </>}
      {kind !== "LOCATION_REQUEST" && <div style={{ display: "grid", gap: 7, marginBottom: 12 }}>
        <label style={{ fontSize: 12, fontWeight: 700 }}>Options</label>
        {options.map((option, index) => <div key={index} style={{ display: "flex", gap: 6 }}>
          <input aria-label={`Option ${index + 1}`} value={option} maxLength={kind === "BUTTONS" ? 20 : 24} onChange={event => setOptions(current => current.map((item, i) => i === index ? event.target.value : item))} style={field} />
          {options.length > 1 && <button type="button" aria-label={`Remove option ${index + 1}`} onClick={() => setOptions(current => current.filter((_, i) => i !== index))} style={{ border: 0, background: "transparent", color: "#b91c1c", cursor: "pointer" }}>×</button>}
        </div>)}
        {options.length < maxOptions && <button type="button" onClick={() => setOptions(current => [...current, ""])} style={{ justifySelf: "start", border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 6, padding: "5px 9px", fontSize: 11, cursor: "pointer" }}>+ Add option</button>}
      </div>}
      <p style={{ margin: "0 0 12px", fontSize: 11, color: "#64748b", lineHeight: 1.5 }}>WhatsApp only allows buttons and list messages during the 24-hour customer service window.</p>
      {error && <div role="alert" style={{ color: "#b91c1c", fontSize: 12, marginBottom: 10 }}>{error}</div>}
      <footer style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button type="button" onClick={onClose} style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 6, padding: "8px 12px", cursor: "pointer" }}>Cancel</button>
        <button type="button" disabled={!canSend || sending} onClick={submit} style={{ border: 0, background: canSend && !sending ? "#075e54" : "#94a3b8", color: "#fff", borderRadius: 6, padding: "8px 12px", fontWeight: 700, cursor: canSend && !sending ? "pointer" : "not-allowed" }}>{sending ? "Sending…" : "Send message"}</button>
      </footer>
    </section>
  </div>
}
