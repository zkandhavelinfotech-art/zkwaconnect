"use client"
import { useEffect, useState } from "react"

type Slot = { open: string; close: string }
type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
type Settings = {
  autoAssign: "OFF" | "ROUND_ROBIN" | "LEAST_BUSY"
  agentIds: string[]
  businessHoursEnabled: boolean
  timezone: string
  hours: Record<Day, Slot[]>
  awayMessage: string
  awayCooldownMinutes: number
  optOutEnabled: boolean
  optOutKeywords: string[]
  optInKeywords: string[]
  optOutMessage: string
  optInMessage: string
}
type Member = { id: string; name: string; email: string; role: string }
type QuickReply = { id: string; shortcut: string; content: string }
type PhoneNumber = { id: string; phoneNumberId: string; phoneNumber: string; displayName: string | null }

const DAYS: [Day, string][] = [
  ["mon", "Monday"],
  ["tue", "Tuesday"],
  ["wed", "Wednesday"],
  ["thu", "Thursday"],
  ["fri", "Friday"],
  ["sat", "Saturday"],
  ["sun", "Sunday"],
]

const ZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Riyadh",
  "Asia/Dhaka",
  "Asia/Kathmandu",
  "Asia/Colombo",
  "Europe/London",
  "America/New_York",
  "Australia/Sydney",
  "UTC",
]

const COOLDOWNS: [number, string][] = [
  [15, "15 minutes"],
  [60, "1 hour"],
  [240, "4 hours (recommended)"],
  [720, "12 hours"],
  [1440, "24 hours"],
]

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 10,
  padding: 22,
  marginBottom: 20,
  boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
}
const input: React.CSSProperties = {
  boxSizing: "border-box",
  border: "1px solid #cbd5d3",
  borderRadius: 6,
  padding: "8px 10px",
  fontSize: 13,
  color: "#183633",
  background: "#fff",
}
const h2: React.CSSProperties = {
  fontFamily: "Sora,sans-serif",
  fontSize: 16,
  margin: "0 0 4px",
  color: "#102a2a",
}
const hint: React.CSSProperties = { fontSize: 12, color: "#64748b", margin: "0 0 14px" }
const primary: React.CSSProperties = {
  border: 0,
  borderRadius: 6,
  padding: "9px 14px",
  background: "#075e54",
  color: "#fff",
  fontSize: 12,
  fontWeight: 700,
  cursor: "pointer",
}

export default function InboxSettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [phoneNumbers, setPhoneNumbers] = useState<PhoneNumber[]>([])
  const [openNow, setOpenNow] = useState(true)
  const [nextOpenTime, setNextOpenTime] = useState("")
  const [currentTime, setCurrentTime] = useState("")
  const [summary, setSummary] = useState("")
  const [canEdit, setCanEdit] = useState(false)
  const [replies, setReplies] = useState<QuickReply[]>([])
  const [draft, setDraft] = useState<{ id?: string; shortcut: string; content: string }>({ shortcut: "", content: "" })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  // Test Out-of-Office modal state
  const [testModalOpen, setTestModalOpen] = useState(false)
  const [testPhone, setTestPhone] = useState("")
  const [testingAway, setTestingAway] = useState(false)
  const [testResult, setTestResult] = useState("")

  async function load() {
    const [a, b] = await Promise.all([fetch("/api/inbox/settings"), fetch("/api/inbox/quick-replies")])
    const [settingsBody, repliesBody] = await Promise.all([a.json(), b.json()])
    if (!a.ok) throw new Error(settingsBody.error || "Could not load settings.")
    setSettings(settingsBody.settings)
    setMembers(settingsBody.members)
    setPhoneNumbers(settingsBody.phoneNumbers || [])
    setOpenNow(settingsBody.openNow)
    setNextOpenTime(settingsBody.nextOpenTime || "")
    setCurrentTime(settingsBody.currentTime || "")
    setSummary(settingsBody.summary || "")
    setCanEdit(settingsBody.canEdit)
    setReplies(repliesBody.quickReplies || [])
  }

  useEffect(() => {
    load().catch(reason => setError(reason.message))
  }, [])

  const update = (patch: Partial<Settings>) => setSettings(current => current && { ...current, ...patch })
  const setSlot = (day: Day, index: number, patch: Partial<Slot>) =>
    settings &&
    update({
      hours: {
        ...settings.hours,
        [day]: settings.hours[day].map((slot, i) => (i === index ? { ...slot, ...patch } : slot)),
      },
    })

  // Quick Preset Handlers
  function applyPreset(type: "standard_ist" | "corporate" | "split_ist" | "always_open") {
    if (!settings) return
    let newHours: Record<Day, Slot[]>
    if (type === "standard_ist") {
      newHours = {
        mon: [{ open: "09:00", close: "19:00" }],
        tue: [{ open: "09:00", close: "19:00" }],
        wed: [{ open: "09:00", close: "19:00" }],
        thu: [{ open: "09:00", close: "19:00" }],
        fri: [{ open: "09:00", close: "19:00" }],
        sat: [{ open: "09:00", close: "19:00" }],
        sun: [],
      }
    } else if (type === "corporate") {
      newHours = {
        mon: [{ open: "09:00", close: "18:00" }],
        tue: [{ open: "09:00", close: "18:00" }],
        wed: [{ open: "09:00", close: "18:00" }],
        thu: [{ open: "09:00", close: "18:00" }],
        fri: [{ open: "09:00", close: "18:00" }],
        sat: [],
        sun: [],
      }
    } else if (type === "split_ist") {
      newHours = {
        mon: [
          { open: "09:00", close: "13:00" },
          { open: "15:00", close: "19:00" },
        ],
        tue: [
          { open: "09:00", close: "13:00" },
          { open: "15:00", close: "19:00" },
        ],
        wed: [
          { open: "09:00", close: "13:00" },
          { open: "15:00", close: "19:00" },
        ],
        thu: [
          { open: "09:00", close: "13:00" },
          { open: "15:00", close: "19:00" },
        ],
        fri: [
          { open: "09:00", close: "13:00" },
          { open: "15:00", close: "19:00" },
        ],
        sat: [
          { open: "09:00", close: "13:00" },
          { open: "15:00", close: "19:00" },
        ],
        sun: [],
      }
    } else {
      newHours = {
        mon: [{ open: "00:00", close: "24:00" }],
        tue: [{ open: "00:00", close: "24:00" }],
        wed: [{ open: "00:00", close: "24:00" }],
        thu: [{ open: "00:00", close: "24:00" }],
        fri: [{ open: "00:00", close: "24:00" }],
        sat: [{ open: "00:00", close: "24:00" }],
        sun: [{ open: "00:00", close: "24:00" }],
      }
    }
    update({
      hours: newHours,
      businessHoursEnabled: true,
      timezone: "Asia/Kolkata",
    })
    setNotice("Schedule preset applied. Click 'Save inbox settings' to commit.")
  }

  function insertVariable(variableName: string) {
    if (!settings) return
    update({ awayMessage: settings.awayMessage + ` {{${variableName}}}` })
  }

  async function call(url: string, method: string, body?: unknown) {
    setError("")
    setNotice("")
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || "Something went wrong.")
    return data
  }

  async function saveSettings() {
    if (!settings) return
    setSaving(true)
    try {
      const data = await call("/api/inbox/settings", "PUT", settings)
      setNotice(data.message)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save.")
    } finally {
      setSaving(false)
    }
  }

  async function handleSendTestMessage(e: React.FormEvent) {
    e.preventDefault()
    if (!testPhone.trim()) return
    setTestingAway(true)
    setTestResult("")
    try {
      const res = await call("/api/inbox/settings", "POST", {
        action: "test_away_message",
        toPhone: testPhone.trim(),
        testMessage: settings?.awayMessage,
      })
      setTestResult(res.message || "Test message sent successfully!")
    } catch (err) {
      setTestResult(err instanceof Error ? `❌ Error: ${err.message}` : "Failed to dispatch test message.")
    } finally {
      setTestingAway(false)
    }
  }

  async function saveReply(event: React.FormEvent) {
    event.preventDefault()
    try {
      await call("/api/inbox/quick-replies", draft.id ? "PATCH" : "POST", draft)
      setNotice(draft.id ? "Quick reply updated." : "Quick reply added.")
      setDraft({ shortcut: "", content: "" })
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save.")
    }
  }

  async function removeReply(item: QuickReply) {
    if (!window.confirm(`Delete /${item.shortcut}?`)) return
    try {
      await call(`/api/inbox/quick-replies?id=${item.id}`, "DELETE")
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete.")
    }
  }

  if (!settings) return <div style={{ padding: 24, color: "#64748b" }}>{error || "Loading inbox settings…"}</div>
  const locked = !canEdit

  // Simulated away message preview
  const previewText = (settings.awayMessage || "")
    .replace(/\{\{\s*name\s*\}\}/gi, "Pooja")
    .replace(/\{\{\s*next_open_time\s*\}\}/gi, nextOpenTime || "Monday at 9:00 AM")
    .replace(/\{\{\s*timezone\s*\}\}/gi, settings.timezone === "Asia/Kolkata" ? "IST" : settings.timezone)

  return (
    <div style={{ maxWidth: 940, margin: "0 auto", paddingBottom: 40 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <a href="/app/inbox" style={{ fontSize: 13, color: "#075e54", fontWeight: 700, textDecoration: "none" }}>
          ← Back to Inbox
        </a>
        <div style={{ fontSize: 12, color: "#64748b" }}>
          Current Server Time: <strong style={{ color: "#0f172a" }}>{currentTime || "IST"}</strong>
        </div>
      </div>

      <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, fontWeight: 700, color: "#0f172a", margin: "4px 0 6px" }}>
        Inbox Automation &amp; Business Hours
      </h1>
      <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 20px" }}>
        Configure operational hours (Mon–Sat 9AM–7PM IST), automated Out-of-Office (OOO) replies, morning shift queueing, and agent routing.
        {locked && " Only owners, admins and managers can change these settings."}
      </p>

      {error && (
        <div role="alert" style={{ padding: 12, background: "#fff1f0", color: "#9f2d22", borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
          ⚠️ {error}
        </div>
      )}
      {notice && (
        <div role="status" style={{ padding: 12, background: "#eaf8f1", color: "#176b4b", borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
          ✅ {notice}
        </div>
      )}

      {/* 1. BUSINESS HOURS & AUTOMATED OUT-OF-OFFICE (OOO) */}
      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap", marginBottom: 14 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <h2 style={h2}>🕘 Business Hours &amp; Out-of-Office (OOO) Rules</h2>
              {settings.businessHoursEnabled && (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    borderRadius: 20,
                    padding: "4px 12px",
                    background: openNow ? "#dcfce7" : "#fee2e2",
                    color: openNow ? "#166534" : "#991b1b",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span style={{ fontSize: 8 }}>●</span> {openNow ? "OPEN NOW" : "CLOSED NOW (After Hours)"}
                </span>
              )}
            </div>
            <p style={hint}>
              Outside these operational hours, incoming customer chats receive an automated out-of-office notification, setting expectations and queueing the conversation for the morning shift.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setTestModalOpen(true)
              setTestResult("")
            }}
            style={{
              ...primary,
              background: "#f0faf6",
              color: "#075e54",
              border: "1px solid #075e54",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>📱</span> Send Test OOO Message
          </button>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#183633", marginBottom: 16, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={settings.businessHoursEnabled}
            onChange={event => update({ businessHoursEnabled: event.target.checked })}
          />{" "}
          Enable Automated Business Hours &amp; Out-of-Office Rules
        </label>

        {settings.businessHoursEnabled && (
          <>
            {/* Quick Presets Bar */}
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "12px 14px", marginBottom: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                ⚡ 1-Click Operational Presets:
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => applyPreset("standard_ist")}
                  style={{
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#0f172a",
                    cursor: "pointer",
                  }}
                >
                  🌿 Mon–Sat 9:00 AM – 7:00 PM IST (Recommended)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("corporate")}
                  style={{
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#0f172a",
                    cursor: "pointer",
                  }}
                >
                  🏢 Mon–Fri 9:00 AM – 6:00 PM IST (Corporate)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("split_ist")}
                  style={{
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#0f172a",
                    cursor: "pointer",
                  }}
                >
                  ⏱️ Split Shift (09:00–13:00 &amp; 15:00–19:00)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("always_open")}
                  style={{
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#0f172a",
                    cursor: "pointer",
                  }}
                >
                  🔄 24/7 Always Open
                </button>
              </div>
            </div>

            {/* Timezone Selector & Schedule Info */}
            <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#334155", fontWeight: 600 }}>
                Operational Time Zone:
                <select
                  value={settings.timezone}
                  onChange={event => update({ timezone: event.target.value })}
                  style={{ ...input, fontWeight: 700 }}
                >
                  {[...new Set([settings.timezone, ...ZONES])].map(zone => (
                    <option key={zone} value={zone}>
                      {zone} {zone === "Asia/Kolkata" ? "(IST - India Standard Time)" : ""}
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ fontSize: 12, color: "#64748b", background: "#f1f5f9", padding: "6px 12px", borderRadius: 6 }}>
                Next Morning Shift: <strong style={{ color: "#0f172a" }}>{nextOpenTime || "Calculating…"}</strong>
              </div>
            </div>

            {/* Weekly Timetable */}
            <div style={{ display: "grid", gap: 8, marginBottom: 20 }}>
              {DAYS.map(([day, label]) => {
                const slots = settings.hours[day] || []
                const isWorking = slots.length > 0
                return (
                  <div
                    key={day}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "140px 1fr",
                      gap: 12,
                      alignItems: "center",
                      padding: "8px 12px",
                      borderRadius: 6,
                      background: isWorking ? "#fff" : "#f8fafc",
                      border: `1px solid ${isWorking ? "#e2e8f0" : "#f1f5f9"}`,
                    }}
                  >
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, color: isWorking ? "#183633" : "#94a3b8", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={isWorking}
                        onChange={event =>
                          update({
                            hours: {
                              ...settings.hours,
                              [day]: event.target.checked ? [{ open: "09:00", close: "19:00" }] : [],
                            },
                          })
                        }
                      />
                      {label}
                    </label>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      {slots.length ? (
                        slots.map((slot, index) => (
                          <span
                            key={index}
                            style={{
                              display: "inline-flex",
                              gap: 6,
                              alignItems: "center",
                              background: "#f8fafc",
                              padding: "4px 8px",
                              borderRadius: 6,
                              border: "1px solid #cbd5e1",
                            }}
                          >
                            <input
                              type="time"
                              aria-label={`${label} opens`}
                              value={slot.open}
                              onChange={event => setSlot(day, index, { open: event.target.value })}
                              style={{ ...input, padding: "4px 6px", fontSize: 12 }}
                            />
                            <span style={{ color: "#64748b", fontSize: 12 }}>to</span>
                            <input
                              type="time"
                              aria-label={`${label} closes`}
                              value={slot.close}
                              onChange={event => setSlot(day, index, { close: event.target.value })}
                              style={{ ...input, padding: "4px 6px", fontSize: 12 }}
                            />
                            {slots.length > 1 && (
                              <button
                                type="button"
                                aria-label="Remove time range"
                                onClick={() =>
                                  update({
                                    hours: {
                                      ...settings.hours,
                                      [day]: slots.filter((_, i) => i !== index),
                                    },
                                  })
                                }
                                style={{ border: 0, background: "none", color: "#b91c1c", cursor: "pointer", fontWeight: 700 }}
                              >
                                ✕
                              </button>
                            )}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: 12, color: "#94a3b8", fontStyle: "italic" }}>Closed all day (Out of office)</span>
                      )}

                      {slots.length > 0 && slots.length < 3 && (
                        <button
                          type="button"
                          onClick={() =>
                            update({
                              hours: {
                                ...settings.hours,
                                [day]: [...slots, { open: "15:00", close: "19:00" }],
                              },
                            })
                          }
                          style={{
                            border: "1px dashed #075e54",
                            background: "#fff",
                            color: "#075e54",
                            fontSize: 11,
                            fontWeight: 700,
                            borderRadius: 6,
                            padding: "4px 8px",
                            cursor: "pointer",
                          }}
                        >
                          + Split Shift
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Out-of-Office Away Message Configuration */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 20, alignItems: "start", marginTop: 20 }}>
              <div>
                <label style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#183633", marginBottom: 6 }}>
                  💬 Automated Out-of-Office (OOO) Message
                </label>
                <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 10px" }}>
                  This message is sent automatically to customers who write outside working hours.
                </p>

                {/* Dynamic Variable Chips */}
                <div style={{ display: "flex", gap: 6, marginBottom: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11, color: "#475569", fontWeight: 600 }}>Insert Variable:</span>
                  <button
                    type="button"
                    onClick={() => insertVariable("name")}
                    style={{ border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 4, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}
                  >
                    + {"{{name}}"}
                  </button>
                  <button
                    type="button"
                    onClick={() => insertVariable("next_open_time")}
                    style={{ border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 4, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}
                  >
                    + {"{{next_open_time}}"}
                  </button>
                  <button
                    type="button"
                    onClick={() => insertVariable("timezone")}
                    style={{ border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 4, padding: "3px 8px", fontSize: 11, cursor: "pointer" }}
                  >
                    + {"{{timezone}}"}
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={settings.awayMessage}
                  maxLength={4096}
                  onChange={event => update({ awayMessage: event.target.value })}
                  placeholder="Hello {{name}}! We are currently closed..."
                  style={{ ...input, width: "100%", fontFamily: "inherit", resize: "vertical", lineHeight: 1.5 }}
                />

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, flexWrap: "wrap", gap: 10 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#526763" }}>
                    Send at most once every:
                    <select
                      value={settings.awayCooldownMinutes}
                      onChange={event => update({ awayCooldownMinutes: Number(event.target.value) })}
                      style={{ ...input, padding: "4px 8px" }}
                    >
                      {COOLDOWNS.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    per conversation
                  </label>
                </div>
              </div>

              {/* Realistic WhatsApp In-Chat Bubble Preview */}
              <div style={{ background: "#e5ddd5", borderRadius: 10, padding: 14, border: "1px solid #d1d5db" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 8, display: "flex", justifyContent: "space-between" }}>
                  <span>📱 Customer WhatsApp View</span>
                  <span>Auto-Reply</span>
                </div>
                <div
                  style={{
                    background: "#dcf8c6",
                    borderRadius: "8px 8px 0px 8px",
                    padding: "10px 12px",
                    fontSize: 12.5,
                    lineHeight: 1.45,
                    color: "#111b21",
                    boxShadow: "0 1px 1px rgba(0,0,0,0.13)",
                    whiteSpace: "pre-wrap",
                    position: "relative",
                  }}
                >
                  {previewText || "Write your away message to preview here…"}
                  <div style={{ fontSize: 10, color: "#667781", textAlign: "right", marginTop: 4 }}>
                    12:05 AM <span style={{ color: "#53bdeb" }}>✓✓</span>
                  </div>
                </div>

                <div style={{ marginTop: 12, padding: "8px 10px", background: "#fef3c7", borderRadius: 6, border: "1px solid #fde68a", fontSize: 11, color: "#92400e" }}>
                  🌅 <strong>Morning Shift Queue:</strong> Chats received after hours are automatically tagged with <code style={{ background: "#fff", padding: "1px 4px", borderRadius: 3 }}>After Hours</code> and prioritised in the morning queue.
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* 2. AUTO-ASSIGNMENT & ROUTING */}
      <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0 }}>
        <section style={card}>
          <h2 style={h2}>👥 Agent Auto-Assignment &amp; Routing</h2>
          <p style={hint}>
            When a customer writes during business hours (or a flow finishes), automatically route the conversation to an agent.
          </p>
          <div style={{ display: "grid", gap: 8 }}>
            {(
              [
                ["OFF", "Off", "Chats stay unassigned until a team member picks them up."],
                ["ROUND_ROBIN", "Round Robin", "Take turns: each new chat is assigned sequentially to the next agent."],
                ["LEAST_BUSY", "Least Busy", "Give the chat to the agent with the lowest number of currently open chats."],
              ] as const
            ).map(([value, label, desc]) => (
              <label
                key={value}
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "flex-start",
                  border: `1px solid ${settings.autoAssign === value ? "#075e54" : "#e2e8f0"}`,
                  borderRadius: 8,
                  padding: "10px 12px",
                  cursor: "pointer",
                  background: settings.autoAssign === value ? "#f0faf6" : "#fff",
                }}
              >
                <input
                  type="radio"
                  checked={settings.autoAssign === value}
                  onChange={() => update({ autoAssign: value })}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong style={{ fontSize: 13, color: "#183633" }}>{label}</strong>
                  <span style={{ display: "block", fontSize: 12, color: "#64748b" }}>{desc}</span>
                </span>
              </label>
            ))}
          </div>

          {settings.autoAssign !== "OFF" && (
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#526763", marginBottom: 6 }}>
                Eligible Agents {settings.agentIds.length ? "" : "(none selected = all team members)"}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {members.map(member => {
                  const on = settings.agentIds.includes(member.id)
                  return (
                    <label
                      key={member.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        border: `1px solid ${on ? "#075e54" : "#d7e2df"}`,
                        borderRadius: 20,
                        padding: "5px 12px",
                        fontSize: 12,
                        cursor: "pointer",
                        background: on ? "#f0faf6" : "#fff",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          update({
                            agentIds: on ? settings.agentIds.filter(id => id !== member.id) : [...settings.agentIds, member.id],
                          })
                        }
                      />
                      {member.name} <span style={{ color: "#94a3b8" }}>· {member.role.toLowerCase()}</span>
                    </label>
                  )
                })}
              </div>
              {members.length < 2 && (
                <p style={{ fontSize: 11, color: "#92400e", marginTop: 8 }}>
                  Only 1 member in this workspace; all chats will be assigned to you.
                </p>
              )}
            </div>
          )}
        </section>

        {/* 3. QUICK REPLIES */}
        <section id="quick-replies" style={card}>
          <h2 style={h2}>⚡ Team Quick Replies</h2>
          <p style={hint}>
            In the inbox, type <strong>/</strong> and the shortcut (e.g. <code>/price</code>) to insert a canned response. <code>{"{{name}}"}</code> dynamically inserts the customer&apos;s name.
          </p>
          {canEdit && (
            <form onSubmit={saveReply} style={{ display: "grid", gridTemplateColumns: "160px 1fr auto", gap: 8, alignItems: "start", marginBottom: 14 }}>
              <input
                aria-label="Shortcut"
                required
                value={draft.shortcut}
                placeholder="shortcut"
                maxLength={30}
                onChange={event =>
                  setDraft(current => ({
                    ...current,
                    shortcut: event.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""),
                  }))
                }
                style={input}
              />
              <textarea
                aria-label="Reply text"
                required
                rows={2}
                value={draft.content}
                maxLength={4096}
                placeholder="Hi {{name}}, our orders ship via express courier in 24 hours…"
                onChange={event => setDraft(current => ({ ...current, content: event.target.value }))}
                style={{ ...input, resize: "vertical", fontFamily: "inherit" }}
              />
              <div style={{ display: "flex", gap: 6 }}>
                <button type="submit" style={primary}>
                  {draft.id ? "Update" : "Add"}
                </button>
                {draft.id && (
                  <button
                    type="button"
                    onClick={() => setDraft({ shortcut: "", content: "" })}
                    style={{ ...primary, background: "#fff", color: "#64748b", border: "1px solid #cbd5d3" }}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}
          {replies.length ? (
            <div style={{ border: "1px solid #edf1f0", borderRadius: 8 }}>
              {replies.map(item => (
                <div key={item.id} style={{ display: "flex", gap: 12, padding: "10px 12px", borderTop: "1px solid #edf1f0", alignItems: "flex-start" }}>
                  <code style={{ fontSize: 12, fontWeight: 700, color: "#075e54", minWidth: 110 }}>/{item.shortcut}</code>
                  <span style={{ flex: 1, fontSize: 12, color: "#334155", whiteSpace: "pre-wrap" }}>{item.content}</span>
                  {canEdit && (
                    <span style={{ display: "flex", gap: 8 }}>
                      <button onClick={() => setDraft(item)} style={{ border: 0, background: "none", color: "#075e54", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                        Edit
                      </button>
                      <button onClick={() => removeReply(item)} style={{ border: 0, background: "none", color: "#b91c1c", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
                        Delete
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: "#94a3b8" }}>No quick replies configured yet.</p>
          )}
        </section>

        {/* 4. OPT-OUT & TELECOM COMPLIANCE */}
        <section style={card}>
          <h2 style={h2}>🚫 Opt-Out &amp; STOP Keywords (Telecom Compliance)</h2>
          <p style={hint}>
            When a customer replies with one of these words, they are unsubscribed from broadcasts and marketing sequences.
          </p>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#183633", marginBottom: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.optOutEnabled}
              onChange={event => update({ optOutEnabled: event.target.checked })}
            />{" "}
            Handle opt-out keywords automatically (recommended)
          </label>
          {settings.optOutEnabled && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))", gap: 14 }}>
              {(
                [
                  ["optOutKeywords", "optOutMessage", "Unsubscribe Words", "Confirmation after unsubscribing"],
                  ["optInKeywords", "optInMessage", "Subscribe-Again Words", "Confirmation after subscribing again"],
                ] as const
              ).map(([keywords, message, label, messageLabel]) => (
                <div key={keywords}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#526763", marginBottom: 6 }}>
                    {label} (comma separated)
                  </label>
                  <input
                    value={settings[keywords].join(", ")}
                    onChange={event =>
                      update({
                        [keywords]: event.target.value
                          .split(",")
                          .map(item => item.trim().toLowerCase())
                          .filter(Boolean),
                      } as Partial<Settings>)
                    }
                    style={{ ...input, width: "100%" }}
                  />
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#526763", margin: "10px 0 6px" }}>
                    {messageLabel}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1024}
                    value={settings[message]}
                    onChange={event => update({ [message]: event.target.value } as Partial<Settings>)}
                    style={{ ...input, width: "100%", fontFamily: "inherit", resize: "vertical" }}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {canEdit && (
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <button
              onClick={saveSettings}
              disabled={saving}
              style={{ ...primary, padding: "12px 24px", fontSize: 14, boxShadow: "0 2px 4px rgba(7,94,84,0.2)" }}
            >
              {saving ? "Saving Changes…" : "Save All Inbox Settings"}
            </button>
            <span style={{ fontSize: 12, color: "#64748b" }}>
              Operational hours and OOO rules take effect immediately across all connected numbers.
            </span>
          </div>
        )}
      </fieldset>

      {/* TEST OUT-OF-OFFICE WHATSAPP MODAL */}
      {testModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 20,
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 12,
              padding: 24,
              maxWidth: 480,
              width: "100%",
              boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
                📱 Send Test Out-of-Office Message
              </h3>
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                style={{ border: 0, background: "none", fontSize: 16, cursor: "pointer", color: "#64748b" }}
              >
                ✕
              </button>
            </div>
            <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px" }}>
              Test the exact WhatsApp message a customer receives when writing outside your business hours ({summary || "Mon–Sat 9AM–7PM IST"}).
            </p>

            <form onSubmit={handleSendTestMessage}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                Your WhatsApp Phone Number (with Country Code):
              </label>
              <input
                required
                type="tel"
                placeholder="e.g. 919876543210"
                value={testPhone}
                onChange={e => setTestPhone(e.target.value)}
                style={{ ...input, width: "100%", marginBottom: 14, fontSize: 14 }}
              />

              <div style={{ background: "#f8fafc", padding: 12, borderRadius: 6, marginBottom: 14, fontSize: 12, color: "#475569" }}>
                <strong>Message to be sent:</strong>
                <p style={{ margin: "6px 0 0", fontStyle: "italic", whiteSpace: "pre-wrap" }}>{previewText}</p>
              </div>

              {testResult && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 6,
                    fontSize: 12,
                    marginBottom: 14,
                    background: testResult.startsWith("❌") ? "#fee2e2" : "#dcfce7",
                    color: testResult.startsWith("❌") ? "#991b1b" : "#166534",
                  }}
                >
                  {testResult}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setTestModalOpen(false)}
                  style={{ ...primary, background: "#fff", color: "#475569", border: "1px solid #cbd5e1" }}
                >
                  Close
                </button>
                <button type="submit" disabled={testingAway} style={primary}>
                  {testingAway ? "Sending…" : "Send Test to WhatsApp"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
