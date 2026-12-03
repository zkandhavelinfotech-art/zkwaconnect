"use client"
import { useState, useEffect } from "react"
import Link from "next/link"
import type { NativeFlowDefinition, FlowScreen, FlowField, FlowCategory } from "@/lib/whatsapp/flows"
import { homecareNativeFlowPresets } from "@/lib/whatsapp/homecare-native-flows"

const SMERAM_SCALP_FLOW: NativeFlowDefinition = {
  name: "ðŸŒ¿ Smeram Ayurvedic Scalp Assessment",
  categories: ["LEAD_GENERATION", "CUSTOMER_SUPPORT"],
  status: "DRAFT",
  updatedAt: new Date().toISOString(),
  screens: [
    {
      id: "SCREEN_HAIR_ASSESSMENT",
      title: "Scalp Health Assessment",
      heading: "Tell us about your hair goals",
      subheading: "Answer 3 quick questions to receive a custom Ayurvedic Sneha Kalka Drava routine.",
      buttonLabel: "Submit & Get Scalp Advice",
      fields: [
        {
          id: "f_concern",
          type: "Dropdown",
          name: "hair_concern",
          label: "Primary Scalp Concern",
          required: true,
          options: [
            { id: "hair_fall", title: "Severe Hair Fall & Thinning" },
            { id: "dandruff", title: "Dry Dandruff & Scalp Itchiness" },
            { id: "premature_greying", title: "Premature Greying" },
            { id: "slow_growth", title: "Slow Growth & Lack of Volume" },
          ],
        },
        {
          id: "f_duration",
          type: "Dropdown",
          name: "concern_duration",
          label: "How long have you noticed this?",
          required: true,
          options: [
            { id: "under_3m", title: "Less than 3 months" },
            { id: "3_to_6m", title: "3 to 6 months" },
            { id: "over_1yr", title: "More than 1 year" },
          ],
        },
        {
          id: "f_name",
          type: "TextInput",
          name: "full_name",
          label: "Your Full Name",
          required: true,
          placeholder: "e.g. Ramesh Kumar",
        },
      ],
    },
  ],
}

const APPOINTMENT_FLOW: NativeFlowDefinition = {
  name: "ðŸ“… Ayurvedic Doctor Consultation Booking",
  categories: ["APPOINTMENT_BOOKING"],
  status: "DRAFT",
  updatedAt: new Date().toISOString(),
  screens: [
    {
      id: "SLOT_SELECT",
      title: "Book Free Doctor Consultation",
      heading: "Choose your preferred slot",
      subheading: "Connect with our certified B.A.M.S. Ayurvedic hair practitioner via WhatsApp call.",
      buttonLabel: "Confirm Appointment",
      fields: [
        {
          id: "f_date",
          type: "DatePicker",
          name: "preferred_date",
          label: "Select Consultation Date",
          required: true,
          helperText: "Available Mon-Sat between 10 AM and 6 PM",
        },
        {
          id: "f_slot",
          type: "Dropdown",
          name: "preferred_time_slot",
          label: "Time Slot",
          required: true,
          options: [
            { id: "morning", title: "Morning (10:00 AM - 1:00 PM)" },
            { id: "afternoon", title: "Afternoon (2:00 PM - 5:00 PM)" },
            { id: "evening", title: "Evening (5:00 PM - 7:00 PM)" },
          ],
        },
        {
          id: "f_notes",
          type: "TextArea",
          name: "notes",
          label: "Specific concerns or medications (Optional)",
          required: false,
          placeholder: "Mention any current hair treatments or medical history...",
        },
      ],
    },
  ],
}

const GENERIC_LEAD_FLOW: NativeFlowDefinition = {
  name: "New enquiry form", categories: ["LEAD_GENERATION"], status: "DRAFT", updatedAt: new Date().toISOString(),
  screens: [{ id: "NEW_ENQUIRY", title: "New enquiry", heading: "How can we help?", buttonLabel: "Send enquiry", fields: [
    { id: "contact_name", type: "TextInput", name: "contact_name", label: "Your name", required: true },
    { id: "requirement", type: "TextArea", name: "requirement", label: "What do you need help with?", required: true },
    { id: "preferred_contact_time", type: "TextInput", name: "preferred_contact_time", label: "Preferred contact time", required: false },
  ] }],
}

export default function NativeFlowsPage() {
  const [flows, setFlows] = useState<NativeFlowDefinition[]>([])
  const [wabas, setWabas] = useState<Array<{ id: string; wabaId: string; name: string }>>([])
  const [selectedWabaId, setSelectedWabaId] = useState("")
  const [currentFlow, setCurrentFlow] = useState<NativeFlowDefinition>(GENERIC_LEAD_FLOW)
  const [homecareFlows, setHomecareFlows] = useState<NativeFlowDefinition[]>([])
  const [workspaceSlug, setWorkspaceSlug] = useState("")
  const [workspaceName, setWorkspaceName] = useState("WhatsApp Business")
  const [activeScreenIndex, setActiveScreenIndex] = useState(0)

  const [loading, setLoading] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [testSending, setTestSending] = useState(false)
  const [testPhone, setTestPhone] = useState("")
  const [testModalOpen, setTestModalOpen] = useState(false)
  const [jsonModalOpen, setJsonModalOpen] = useState(false)
  const [flowJsonPreview, setFlowJsonPreview] = useState("")

  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")

  // Load existing flows
  useEffect(() => {
    setLoading(true)
    fetch("/api/whatsapp/flows")
      .then(res => res.json())
      .then(data => {
        if (data.flows) setFlows(data.flows)
        const slug = data.workspaceSlug || ""
        const name = data.workspaceName || "WhatsApp Business"
        setWorkspaceSlug(slug)
        setWorkspaceName(name)
        if (["muruga-homecare", "muruga-homecare-service", "sai-mangala-homecare", "sai-mangala-homecare-service"].includes(slug)) {
          const presets = homecareNativeFlowPresets(String(name), slug)
          setHomecareFlows(presets)
          setCurrentFlow(presets[0])
        } else if (slug === "smeram-industries" || String(name).toLowerCase().includes("smeram")) {
          setHomecareFlows([])
          setCurrentFlow(SMERAM_SCALP_FLOW)
        } else {
          setHomecareFlows([])
          setCurrentFlow(GENERIC_LEAD_FLOW)
        }
        if (data.wabas && data.wabas.length > 0) {
          setWabas(data.wabas)
          setSelectedWabaId(data.wabas[0].wabaId)
        }
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const currentScreen = currentFlow.screens[activeScreenIndex] || currentFlow.screens[0]

  // Update current screen fields
  function updateScreen(patch: Partial<FlowScreen>) {
    setCurrentFlow(prev => {
      const nextScreens = [...prev.screens]
      nextScreens[activeScreenIndex] = { ...nextScreens[activeScreenIndex], ...patch }
      return { ...prev, screens: nextScreens }
    })
  }

  // Add field to current screen
  function addField(type: FlowField["type"]) {
    const id = `f_${Date.now()}`
    const newField: FlowField = {
      id,
      type,
      name: `field_${currentScreen.fields.length + 1}`,
      label: type === "TextInput" ? "Full Name" : type === "DatePicker" ? "Appointment Date" : type === "Dropdown" ? "Select Option" : "Enter Details",
      required: true,
      options: type === "Dropdown" || type === "RadioButtonsGroup" ? [
        { id: "opt_1", title: "Option 1" },
        { id: "opt_2", title: "Option 2" },
      ] : undefined,
    }
    updateScreen({ fields: [...currentScreen.fields, newField] })
  }

  // Remove field
  function removeField(fieldId: string) {
    updateScreen({ fields: currentScreen.fields.filter(f => f.id !== fieldId) })
  }

  // Update field
  function updateField(fieldId: string, patch: Partial<FlowField>) {
    updateScreen({
      fields: currentScreen.fields.map(f => (f.id === fieldId ? { ...f, ...patch } : f)),
    })
  }

  // Publish Flow to Meta
  async function publishToMeta() {
    setPublishing(true)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          wabaId: selectedWabaId,
          flow: currentFlow,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to publish flow to Meta.")
      setNotice(data.message || "Flow published successfully!")
      // Refresh list
      fetch("/api/whatsapp/flows").then(r => r.json()).then(d => { if (d.flows) setFlows(d.flows) })
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to publish flow.")
    } finally {
      setPublishing(false)
    }
  }

  // Send Test Flow Message
  async function sendTestMessage() {
    setTestSending(true)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_test",
          toPhone: testPhone,
          flow: currentFlow,
          ctaText: currentScreen.buttonLabel || "Open Form",
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to send test flow.")
      setNotice(`ðŸš€ Test flow message sent to ${testPhone}! Check your WhatsApp chat.`)
      setTestModalOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to send test.")
    } finally {
      setTestSending(false)
    }
  }

  // Preview Meta Flow JSON
  async function openJsonPreview() {
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview_json", flow: currentFlow }),
      })
      const data = await res.json()
      setFlowJsonPreview(JSON.stringify(data.json, null, 2))
      setJsonModalOpen(true)
    } catch (e) {
      console.error(e)
    }
  }

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", paddingBottom: 60 }}>
      {/* Top Breadcrumb & Navigation */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <Link href="/app/automation" style={{ fontSize: 12, fontWeight: 700, color: "#075e54", textDecoration: "none" }}>
          â† Back to Chatbot Flows
        </Link>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {(workspaceSlug === "muruga-homecare" || workspaceSlug === "muruga-homecare-service" || workspaceSlug === "sai-mangala-homecare" || workspaceSlug === "sai-mangala-homecare-service") ? <>
            <button type="button" onClick={() => homecareFlows[0] && setCurrentFlow(homecareFlows[0])} style={{ fontSize: 11.5, background: "#f0fdf4", color: "#166534", border: "1px solid #86efac", borderRadius: 6, padding: "6px 10px", fontWeight: 700, cursor: "pointer" }}>Homecare service form</button>
            <button type="button" onClick={() => homecareFlows[1] && setCurrentFlow(homecareFlows[1])} style={{ fontSize: 11.5, background: "#eff6ff", color: "#1e40af", border: "1px solid #bfdbfe", borderRadius: 6, padding: "6px 10px", fontWeight: 700, cursor: "pointer" }}>Job seeker form</button>
          </> : (workspaceSlug === "smeram-industries" || workspaceName.toLowerCase().includes("smeram")) ? <>
            <button type="button" onClick={() => setCurrentFlow(SMERAM_SCALP_FLOW)} style={{ fontSize: 11.5, background: "#f0fdf4", color: "#166534", border: "1px solid #86efac", borderRadius: 6, padding: "6px 10px", fontWeight: 700, cursor: "pointer" }}>Smeram Scalp Preset</button>
            <button type="button" onClick={() => setCurrentFlow(APPOINTMENT_FLOW)} style={{ fontSize: 11.5, background: "#eff6ff", color: "#1e40af", border: "1px solid #bfdbfe", borderRadius: 6, padding: "6px 10px", fontWeight: 700, cursor: "pointer" }}>Doctor Booking Preset</button>
          </> : <button type="button" onClick={() => setCurrentFlow(GENERIC_LEAD_FLOW)} style={{ fontSize: 11.5, background: "#f8fafc", color: "#334155", border: "1px solid #cbd5e1", borderRadius: 6, padding: "6px 10px", fontWeight: 700, cursor: "pointer" }}>Lead form preset</button>}        </div>
      </div>

      {/* Main Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 14, marginBottom: 20 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 22 }}>ðŸ“‹</span>
            <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, fontWeight: 800, color: "#0f172a", margin: 0 }}>
              WhatsApp Native Flows Builder
            </h1>
            <span style={{ background: "#25D366", color: "#053d36", fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 12 }}>
              Meta Cloud API v21.0+
            </span>
          </div>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0" }}>
            Build multi-screen in-chat interactive forms (Lead forms, Date/Time pickers, Consultation surveys) directly inside WhatsApp without external websites.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={openJsonPreview}
            style={{ border: "1px solid #cbd5e1", background: "#fff", color: "#334155", borderRadius: 6, padding: "8px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            ðŸ‘ï¸ Meta JSON
          </button>
          <button
            type="button"
            onClick={() => setTestModalOpen(true)}
            style={{ border: "1.5px solid #00a884", background: "#f0fdf4", color: "#065f46", borderRadius: 6, padding: "8px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            ðŸ“± Send Test to Phone
          </button>
          <button
            type="button"
            onClick={publishToMeta}
            disabled={publishing}
            style={{ border: 0, background: "#054640", color: "#fff", borderRadius: 6, padding: "9px 18px", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}
          >
            {publishing ? "Publishing to Metaâ€¦" : "ðŸš€ Publish to Meta Cloud API"}
          </button>
        </div>
      </div>

      {notice && (
        <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", color: "#166534", borderRadius: 8, padding: "12px 16px", marginBottom: 16, fontSize: 13, fontWeight: 600 }}>
          {notice}
        </div>
      )}
      {error && (
        <div style={{ background: "#fff1f2", border: "1.5px solid #fecdd3", color: "#9f1239", borderRadius: 8, padding: "12px 16px", marginBottom: 16, fontSize: 13, fontWeight: 600 }}>
          {error}
        </div>
      )}

      {/* Main Grid: Left Builder | Right Mobile Simulator */}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(360px, 1fr)", gap: 24, alignItems: "start" }}>
        {/* LEFT COLUMN: Visual Builder Form */}
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 20 }}>
          {/* Flow Settings */}
          <div style={{ paddingBottom: 16, borderBottom: "1px solid #e2e8f0", marginBottom: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", color: "#64748b", marginBottom: 8 }}>
              Flow Identity &amp; WABA Assignment
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Flow Name (Meta Ads &amp; WhatsApp Suite)
                </label>
                <input
                  type="text"
                  value={currentFlow.name}
                  onChange={e => setCurrentFlow({ ...currentFlow, name: e.target.value })}
                  style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Primary Category
                </label>
                <select
                  value={currentFlow.categories[0] || "LEAD_GENERATION"}
                  onChange={e => setCurrentFlow({ ...currentFlow, categories: [e.target.value as FlowCategory] })}
                  style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13 }}
                >
                  <option value="LEAD_GENERATION">Lead Gen</option>
                  <option value="APPOINTMENT_BOOKING">Booking</option>
                  <option value="CUSTOMER_SUPPORT">Support</option>
                  <option value="SURVEY">Survey / NPS</option>
                </select>
              </div>
            </div>
          </div>

          {/* Screen Manager Tabs */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {currentFlow.screens.map((screen, sIdx) => (
                <button
                  key={screen.id}
                  type="button"
                  onClick={() => setActiveScreenIndex(sIdx)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 6,
                    fontSize: 11.5,
                    fontWeight: 700,
                    cursor: "pointer",
                    border: `1.5px solid ${activeScreenIndex === sIdx ? "#00a884" : "#cbd5e1"}`,
                    background: activeScreenIndex === sIdx ? "#f0fdf4" : "#fff",
                    color: activeScreenIndex === sIdx ? "#065f46" : "#475569",
                  }}
                >
                  Screen {sIdx + 1}: {screen.title}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const newScreen: FlowScreen = {
                  id: `SCREEN_${currentFlow.screens.length + 1}`,
                  title: `Step ${currentFlow.screens.length + 1}`,
                  heading: "Next Step",
                  fields: [],
                  buttonLabel: "Complete",
                }
                setCurrentFlow(prev => ({ ...prev, screens: [...prev.screens, newScreen] }))
                setActiveScreenIndex(currentFlow.screens.length)
              }}
              style={{ fontSize: 11, color: "#00a884", background: "none", border: 0, fontWeight: 700, cursor: "pointer" }}
            >
              + Add Screen
            </button>
          </div>

          {/* Current Screen Content Header */}
          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, marginBottom: 16 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 10.5, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>
                  SCREEN TITLE
                </label>
                <input
                  type="text"
                  value={currentScreen.title}
                  onChange={e => updateScreen({ title: e.target.value })}
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 10.5, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>
                  ACTION BUTTON LABEL
                </label>
                <input
                  type="text"
                  value={currentScreen.buttonLabel || ""}
                  onChange={e => updateScreen({ buttonLabel: e.target.value })}
                  placeholder="e.g. Submit Assessment"
                  style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                />
              </div>
            </div>
            <div style={{ marginBottom: 10 }}>
              <label style={{ display: "block", fontSize: 10.5, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>
                SCREEN HEADING
              </label>
              <input
                type="text"
                value={currentScreen.heading || ""}
                onChange={e => updateScreen({ heading: e.target.value })}
                placeholder="e.g. Tell us about your hair goals"
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 10.5, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>
                SCREEN SUBHEADING (OPTIONAL)
              </label>
              <input
                type="text"
                value={currentScreen.subheading || ""}
                onChange={e => updateScreen({ subheading: e.target.value })}
                placeholder="Brief instruction explaining the question..."
                style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
              />
            </div>
          </div>

          {/* Form Fields List */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", color: "#64748b", marginBottom: 10 }}>
              Screen Form Controls ({currentScreen.fields.length})
            </div>

            {currentScreen.fields.map((field, fIdx) => (
              <div key={field.id} style={{ background: "#fff", border: "1px solid #cbd5e1", borderRadius: 8, padding: 12, marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 10, fontWeight: 800, background: "#f1f5f9", padding: "2px 6px", borderRadius: 4, color: "#475569" }}>
                      #{fIdx + 1}
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 800, color: "#00a884" }}>{field.type}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeField(field.id)}
                    style={{ fontSize: 11, color: "#dc2626", background: "none", border: 0, cursor: "pointer", fontWeight: 700 }}
                  >
                    âœ• Delete
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, marginBottom: 8 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>LABEL</label>
                    <input
                      type="text"
                      value={field.label}
                      onChange={e => updateField(field.id, { label: e.target.value })}
                      style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 10, fontWeight: 700, color: "#64748b", marginBottom: 2 }}>VARIABLE KEY (FORM JSON)</label>
                    <input
                      type="text"
                      value={field.name}
                      onChange={e => updateField(field.id, { name: e.target.value.toLowerCase().replace(/\s+/g, "_") })}
                      style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12, fontFamily: "monospace" }}
                    />
                  </div>
                </div>

                {/* Dropdown / Radio options editor */}
                {(field.type === "Dropdown" || field.type === "RadioButtonsGroup") && (
                  <div style={{ background: "#f8fafc", padding: 8, borderRadius: 6, marginTop: 6, border: "1px dashed #cbd5e1" }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: "#475569", marginBottom: 4 }}>OPTIONS:</div>
                    {(field.options || []).map((opt, oIdx) => (
                      <div key={opt.id} style={{ display: "flex", gap: 6, marginBottom: 4 }}>
                        <input
                          type="text"
                          value={opt.title}
                          onChange={e => {
                            const nextOpts = [...(field.options || [])]
                            nextOpts[oIdx] = { ...nextOpts[oIdx], title: e.target.value }
                            updateField(field.id, { options: nextOpts })
                          }}
                          style={{ flex: 1, padding: "4px 8px", fontSize: 11, borderRadius: 4, border: "1px solid #cbd5e1" }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            updateField(field.id, { options: (field.options || []).filter((_, idx) => idx !== oIdx) })
                          }}
                          style={{ border: 0, background: "none", color: "#94a3b8", cursor: "pointer", fontSize: 11 }}
                        >
                          âœ•
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const nextOpts = [...(field.options || []), { id: `opt_${Date.now()}`, title: `Option ${(field.options || []).length + 1}` }]
                        updateField(field.id, { options: nextOpts })
                      }}
                      style={{ fontSize: 10.5, color: "#00a884", background: "none", border: 0, fontWeight: 700, cursor: "pointer", marginTop: 4 }}
                    >
                      + Add Option
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Add Field Palette */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", color: "#64748b", marginBottom: 6 }}>
              + Add Form Control to Screen
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
              {[
                { type: "TextInput" as const, icon: "ðŸ“", label: "Text Input" },
                { type: "Dropdown" as const, icon: "ðŸ”½", label: "Dropdown" },
                { type: "DatePicker" as const, icon: "ðŸ“…", label: "Date Picker" },
                { type: "RadioButtonsGroup" as const, icon: "ðŸ”˜", label: "Radio Group" },
                { type: "TextArea" as const, icon: "ðŸ“„", label: "Text Area" },
              ].map(ctrl => (
                <button
                  key={ctrl.type}
                  type="button"
                  onClick={() => addField(ctrl.type)}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 6,
                    border: "1px dashed #cbd5e1",
                    background: "#f8fafc",
                    color: "#334155",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span>{ctrl.icon}</span> {ctrl.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Authentic WhatsApp In-Chat Simulator */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", color: "#64748b", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
            <span>ðŸ“±</span> Live WhatsApp Native Flow Simulator
          </div>

          {/* Smartphone Frame */}
          <div style={{
            background: "#efeae2",
            borderRadius: 28,
            border: "8px solid #1e293b",
            overflow: "hidden",
            boxShadow: "0 20px 40px rgba(0,0,0,0.15)",
            maxWidth: 380,
            margin: "0 auto",
            minHeight: 620,
            display: "flex",
            flexDirection: "column",
            position: "relative",
          }}>
            {/* Phone Top Notch */}
            <div style={{ background: "#054640", height: 24, display: "flex", justifyContent: "center", alignItems: "center" }}>
              <div style={{ width: 80, height: 4, background: "rgba(255,255,255,0.3)", borderRadius: 2 }}></div>
            </div>

            {/* WhatsApp App Bar */}
            <div style={{ background: "#054640", padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, color: "#fff" }}>
              <div style={{ width: 34, height: 34, borderRadius: "50%", background: "#25D366", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 14 }}>
                ðŸŒ¿
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.2 }}>{workspaceName}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.7)" }}>Official WhatsApp Business</div>
              </div>
            </div>

            {/* Chat Body (Interactive Flow Trigger Message) */}
            <div style={{ flex: 1, padding: 14, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{
                alignSelf: "flex-start",
                background: "#fff",
                borderRadius: "0 10px 10px 10px",
                padding: 10,
                boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
                maxWidth: "88%",
              }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#00a884", marginBottom: 4, textTransform: "uppercase" }}>
                  {currentFlow.name}
                </div>
                <div style={{ fontSize: 12.5, color: "#111827", lineHeight: 1.4 }}>
                  Tap below to start your quick 1-minute assessment directly in WhatsApp.
                </div>
                <div style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid #f1f5f9" }}>
                  <div style={{
                    background: "#f0fdf4",
                    border: "1px solid #86efac",
                    borderRadius: 6,
                    padding: "7px 10px",
                    textAlign: "center",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#166534",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}>
                    <span>ðŸ“‹</span> {currentScreen.buttonLabel || "Start Form"}
                  </div>
                </div>
              </div>

              {/* Bottom Sheet Native Flow Dialog Simulator */}
              <div style={{
                background: "#fff",
                borderRadius: "16px 16px 0 0",
                boxShadow: "0 -4px 15px rgba(0,0,0,0.15)",
                padding: 16,
                marginTop: "auto",
                borderTop: "2px solid #00a884",
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#00a884", textTransform: "uppercase" }}>
                    {currentScreen.title}
                  </span>
                  <span style={{ fontSize: 10, color: "#94a3b8" }}>Step {activeScreenIndex + 1} of {currentFlow.screens.length}</span>
                </div>

                <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>
                  {currentScreen.heading}
                </div>
                {currentScreen.subheading && (
                  <div style={{ fontSize: 11, color: "#64748b", marginBottom: 12 }}>
                    {currentScreen.subheading}
                  </div>
                )}

                {/* Rendered Inputs */}
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {currentScreen.fields.map(field => (
                    <div key={field.id}>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#374151", marginBottom: 3 }}>
                        {field.label} {field.required && <span style={{ color: "#dc2626" }}>*</span>}
                      </label>
                      {field.type === "Dropdown" ? (
                        <select style={{ width: "100%", padding: "7px 9px", borderRadius: 6, border: "1.5px solid #cbd5e1", fontSize: 12, background: "#fff" }}>
                          <option value="">Choose an option...</option>
                          {(field.options || []).map(o => (
                            <option key={o.id} value={o.id}>{o.title}</option>
                          ))}
                        </select>
                      ) : field.type === "DatePicker" ? (
                        <input
                          type="date"
                          style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1.5px solid #cbd5e1", fontSize: 12 }}
                        />
                      ) : field.type === "TextArea" ? (
                        <textarea
                          rows={2}
                          placeholder={field.placeholder || "Enter details..."}
                          style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1.5px solid #cbd5e1", fontSize: 12 }}
                        />
                      ) : (
                        <input
                          type="text"
                          placeholder={field.placeholder || "Your answer..."}
                          style={{ width: "100%", boxSizing: "border-box", padding: "6px 8px", borderRadius: 6, border: "1.5px solid #cbd5e1", fontSize: 12 }}
                        />
                      )}
                    </div>
                  ))}
                </div>

                {/* Submit Action */}
                <button
                  type="button"
                  style={{
                    width: "100%",
                    marginTop: 14,
                    padding: "9px 0",
                    background: "#00a884",
                    color: "#fff",
                    borderRadius: 8,
                    border: 0,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {currentScreen.buttonLabel || "Submit Assessment"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PUBLISHED FLOWS CATALOG TABLE */}
      <div style={{ marginTop: 36, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, fontWeight: 700, color: "#0f172a", margin: 0 }}>
              Native Flows in this workspace ({flows.length})
            </h2>
            <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
              Workspace drafts and flows registered under this workspace&apos;s WhatsApp Business Account. Drafts must be published to Meta before they can be sent.
            </p>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
            <thead style={{ background: "#f8fafc", color: "#64748b" }}>
              <tr>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Flow Name</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Meta Flow ID</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Category</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Screens</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Status</th>
                <th style={{ padding: "10px 12px", fontWeight: 700 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {flows.map(f => (
                <tr key={f.id || f.metaFlowId} style={{ borderTop: "1px solid #f1f5f9" }}>
                  <td style={{ padding: 12, fontWeight: 700, color: "#1e293b" }}>{f.name}</td>
                  <td style={{ padding: 12, fontFamily: "monospace", color: "#00a884" }}>
                    {f.metaFlowId || "DRAFT"}
                  </td>
                  <td style={{ padding: 12 }}>
                    <span style={{ background: "#f1f5f9", padding: "3px 8px", borderRadius: 4, fontWeight: 700, color: "#475569" }}>
                      {f.categories?.[0] || "LEAD_GENERATION"}
                    </span>
                  </td>
                  <td style={{ padding: 12 }}>{f.screens?.length || 1} screen(s)</td>
                  <td style={{ padding: 12 }}>
                    <span style={{
                      background: f.status === "PUBLISHED" ? "#dcfce7" : "#fef3c7",
                      color: f.status === "PUBLISHED" ? "#15803d" : "#b45309",
                      padding: "3px 8px",
                      borderRadius: 4,
                      fontWeight: 800,
                    }}>
                      {f.status || "PUBLISHED"}
                    </span>
                  </td>
                  <td style={{ padding: 12 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentFlow(f)
                          setActiveScreenIndex(0)
                        }}
                        style={{ border: "1px solid #cbd5e1", background: "#fff", borderRadius: 4, padding: "4px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentFlow(f)
                          setTestModalOpen(true)
                        }}
                        disabled={!f.metaFlowId || f.metaFlowId.startsWith("flow_")}
                        style={{ border: "1px solid #86efac", background: "#f0fdf4", color: "#166534", borderRadius: 4, padding: "4px 8px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                      >
                        {f.metaFlowId && !f.metaFlowId.startsWith("flow_") ? "ðŸ“± Test" : "Draft"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* TEST SEND MODAL */}
      {testModalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 999 }}>
          <div style={{ background: "#fff", borderRadius: 12, width: 440, padding: 22, boxShadow: "0 20px 40px rgba(0,0,0,0.2)" }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
              ðŸ“± Send Test WhatsApp Flow Message
            </h3>
            <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 16px" }}>
              Dispatches an authentic interactive WhatsApp Flow message directly to your mobile phone.
            </p>

            <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
              Recipient Phone Number (E.164 with Country Code)
            </label>
            <input
              type="text"
              value={testPhone}
              onChange={e => setTestPhone(e.target.value)}
              placeholder="Enter a test phone number"
              style={{ width: "100%", boxSizing: "border-box", padding: "9px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, marginBottom: 16 }}
            />

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                style={{ padding: "8px 14px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={sendTestMessage}
                disabled={testSending}
                style={{ padding: "8px 18px", borderRadius: 6, border: 0, background: "#054640", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                {testSending ? "Dispatchingâ€¦" : "ðŸš€ Send Test Flow"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* META JSON PREVIEW MODAL */}
      {jsonModalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 999 }}>
          <div style={{ background: "#fff", borderRadius: 12, width: 600, maxHeight: "80vh", padding: 22, display: "flex", flexDirection: "column" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
              Official Meta Flow JSON Schema (v6.0)
            </h3>
            <pre style={{ flex: 1, overflowY: "auto", background: "#0f172a", color: "#38bdf8", padding: 14, borderRadius: 8, fontSize: 11, lineHeight: 1.5 }}>
              {flowJsonPreview}
            </pre>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                style={{ padding: "8px 16px", borderRadius: 6, border: 0, background: "#0f172a", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
