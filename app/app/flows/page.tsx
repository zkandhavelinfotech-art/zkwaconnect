"use client"

import { useState, useEffect } from "react"
import Link from "next/link"

export interface FlowOption {
  id: string
  title: string
}

export interface FlowField {
  id: string
  type: "TextInput" | "Dropdown" | "DatePicker" | "TextArea" | "CheckboxGroup" | "RadioButtonsGroup"
  name: string
  label: string
  required: boolean
  placeholder?: string
  helperText?: string
  options?: FlowOption[]
}

export interface FlowScreen {
  id: string
  title: string
  heading?: string
  subheading?: string
  fields: FlowField[]
  buttonLabel?: string
}

export interface NativeFlowDefinition {
  id?: string
  metaFlowId?: string
  name: string
  categories: string[]
  status: "DRAFT" | "PUBLISHED" | "DEPRECATED"
  screens: FlowScreen[]
  updatedAt: string
  wabaId?: string
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  minHeight: 38,
  padding: "8px 12px",
  border: "1px solid #cbd5e1",
  borderRadius: 8,
  fontSize: 13,
  color: "#0f172a",
  background: "#fff",
  outline: "none",
}

export default function WhatsAppNativeFlowsPage() {
  const [flows, setFlows] = useState<NativeFlowDefinition[]>([])
  const [wabas, setWabas] = useState<Array<{ id: string; name: string; wabaId: string }>>([])
  const [selectedFlow, setSelectedFlow] = useState<NativeFlowDefinition | null>(null)
  const [activeScreenIndex, setActiveScreenIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [actionBusy, setActionBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null)
  
  // Test send state
  const [testModalOpen, setTestModalOpen] = useState(false)
  const [testPhone, setTestPhone] = useState("+91 98765 43210")
  const [jsonModalOpen, setJsonModalOpen] = useState(false)
  const [metaJsonPreview, setMetaJsonPreview] = useState<any>(null)

  useEffect(() => {
    fetchFlows()
  }, [])

  async function fetchFlows() {
    setLoading(true)
    try {
      const res = await fetch("/api/whatsapp/flows")
      const data = await res.json()
      if (res.ok && data.flows) {
        setFlows(data.flows)
        if (data.wabas) setWabas(data.wabas)
        if (!selectedFlow && data.flows.length > 0) {
          setSelectedFlow(data.flows[0])
        }
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: "Failed to load WhatsApp Native Flows" })
    } finally {
      setLoading(false)
    }
  }

  async function handlePublishFlow() {
    if (!selectedFlow || !wabas[0]?.wabaId) return
    setActionBusy(true)
    setFeedback(null)
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          wabaId: wabas[0].wabaId,
          flow: selectedFlow,
        }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        setFeedback({
          type: "success",
          text: data.message || `Flow "${selectedFlow.name}" published live to Meta!`,
        })
        fetchFlows()
      } else {
        setFeedback({ type: "error", text: data.error || "Failed to publish flow to Meta" })
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Failed to publish flow" })
    } finally {
      setActionBusy(false)
    }
  }

  async function handlePreviewJson() {
    if (!selectedFlow) return
    setActionBusy(true)
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview_json",
          flow: selectedFlow,
        }),
      })
      const data = await res.json()
      if (res.ok && data.json) {
        setMetaJsonPreview(data.json)
        setJsonModalOpen(true)
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: "Failed to generate Meta Flow JSON" })
    } finally {
      setActionBusy(false)
    }
  }

  async function handleSendTestMessage() {
    if (!selectedFlow || !testPhone) return
    setActionBusy(true)
    setFeedback(null)
    try {
      const res = await fetch("/api/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_test",
          toPhone: testPhone,
          ctaText: selectedFlow.screens[0]?.buttonLabel || "Open Form",
          flow: selectedFlow,
        }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        setFeedback({
          type: "success",
          text: `📱 Interactive WhatsApp Flow sent to ${testPhone}! Check your WhatsApp chat.`,
        })
        setTestModalOpen(false)
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Could not dispatch test flow. Check WhatsApp Phone connection.",
        })
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err.message || "Network error sending test" })
    } finally {
      setActionBusy(false)
    }
  }

  function handleCreateNewFlow() {
    const newFlow: NativeFlowDefinition = {
      id: `zkflow_${Date.now()}`,
      name: "New WhatsApp Lead Qualification Flow",
      categories: ["LEAD_GENERATION"],
      status: "DRAFT",
      updatedAt: new Date().toISOString(),
      screens: [
        {
          id: "WELCOME_SCREEN",
          title: "Lead Qualification",
          heading: "Tell us about your requirement",
          subheading: "Answer a couple of questions for personalized assistance.",
          fields: [
            {
              id: "f_name",
              type: "TextInput",
              name: "customer_name",
              label: "Full Name",
              required: true,
              placeholder: "Your Name",
            },
            {
              id: "f_intent",
              type: "Dropdown",
              name: "interest_type",
              label: "What are you looking for?",
              required: true,
              options: [
                { id: "opt_buy", title: "Looking to buy products" },
                { id: "opt_doctor", title: "Consult with Ayurvedic Doctor" },
                { id: "opt_dealership", title: "Distributor & Wholesale Inquiry" },
              ],
            },
          ],
          buttonLabel: "Submit Details",
        },
      ],
    }
    setFlows([newFlow, ...flows])
    setSelectedFlow(newFlow)
    setActiveScreenIndex(0)
  }

  const currentScreen = selectedFlow?.screens[activeScreenIndex] || selectedFlow?.screens[0]

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto", paddingBottom: 60 }}>
      {/* Top Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 24 }}>📱</span>
            <h1 style={{ fontFamily: "Sora, sans-serif", fontSize: 22, fontWeight: 700, color: "#0f172a", margin: 0 }}>
              WhatsApp Native Flows
            </h1>
            <span style={{ background: "#dcfce7", color: "#15803d", fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 12 }}>
              Meta Flows v3.0 / v6.0 Active
            </span>
          </div>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0" }}>
            Design and deploy native multi-screen forms inside WhatsApp without opening external links or web browsers. 100% compliant with Meta WhatsApp Cloud API.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button
            onClick={handleCreateNewFlow}
            style={{
              background: "#0f172a",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              padding: "9px 16px",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>+</span> Create New Flow
          </button>
          <Link
            href="/app/ads/create"
            style={{
              background: "#0284c7",
              color: "#fff",
              textDecoration: "none",
              borderRadius: 8,
              padding: "9px 16px",
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>📢</span> Link Flow to Meta Ad
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: 8,
            marginBottom: 16,
            fontSize: 13,
            fontWeight: 500,
            background: feedback.type === "success" ? "#f0fdf4" : "#fef2f2",
            color: feedback.type === "success" ? "#166534" : "#991b1b",
            border: `1px solid ${feedback.type === "success" ? "#bbf7d0" : "#fecaca"}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{feedback.text}</span>
          <button
            onClick={() => setFeedback(null)}
            style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Grid: Left Flow List, Middle Canvas/Editor, Right Mobile Simulator */}
      <div style={{ display: "grid", gridTemplateColumns: "300px 1fr 340px", gap: 20, alignItems: "start" }}>
        
        {/* Left Column: Flows List */}
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16, boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#334155", marginBottom: 12, textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Available Native Flows ({flows.length})
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {flows.map((flow) => {
              const isSelected = selectedFlow?.id === flow.id || selectedFlow?.metaFlowId === flow.metaFlowId
              return (
                <div
                  key={flow.id || flow.metaFlowId}
                  onClick={() => {
                    setSelectedFlow(flow)
                    setActiveScreenIndex(0)
                  }}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    border: `1.5px solid ${isSelected ? "#10b981" : "#e2e8f0"}`,
                    background: isSelected ? "#f0fdf4" : "#fff",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: "2px 6px",
                        borderRadius: 4,
                        background: flow.status === "PUBLISHED" ? "#dcfce7" : "#fef3c7",
                        color: flow.status === "PUBLISHED" ? "#166534" : "#92400e",
                      }}
                    >
                      {flow.status === "PUBLISHED" ? "🟢 PUBLISHED" : "🟡 DRAFT"}
                    </span>
                    <span style={{ fontSize: 11, color: "#64748b" }}>
                      {flow.screens.length} Screen{flow.screens.length > 1 ? "s" : ""}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a", marginBottom: 4, lineHeight: 1.3 }}>
                    {flow.name}
                  </div>
                  <div style={{ fontSize: 11, color: "#64748b" }}>
                    ID: {flow.metaFlowId || "Local Draft"}
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px dashed #e2e8f0" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: 6 }}>
              Connected WABA
            </div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "#0f172a" }}>
              {wabas[0]?.name || "No WhatsApp Business Account connected"}
            </div>
            <div style={{ fontSize: 11, color: "#64748b" }}>
              WABA ID: {wabas[0]?.wabaId || "Not available"}
            </div>
          </div>
        </div>

        {/* Middle Column: Flow Screen Editor */}
        {selectedFlow ? (
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20, boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
            {/* Action Bar */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #f1f5f9", paddingBottom: 14 }}>
              <div>
                <input
                  type="text"
                  value={selectedFlow.name}
                  onChange={(e) => setSelectedFlow({ ...selectedFlow, name: e.target.value })}
                  style={{
                    fontFamily: "Sora, sans-serif",
                    fontSize: 16,
                    fontWeight: 700,
                    color: "#0f172a",
                    border: "1px dashed #cbd5e1",
                    padding: "4px 8px",
                    borderRadius: 6,
                    width: 380,
                  }}
                />
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                  Categories: {selectedFlow.categories?.join(", ") || "LEAD_GENERATION"}
                </div>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={handlePreviewJson}
                  style={{
                    background: "#f1f5f9",
                    color: "#334155",
                    border: "1px solid #cbd5e1",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  📄 View Meta JSON
                </button>
                <button
                  type="button"
                  onClick={() => setTestModalOpen(true)}
                  style={{
                    background: "#eff6ff",
                    color: "#2563eb",
                    border: "1px solid #bfdbfe",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  📱 Test on WhatsApp
                </button>
                <button
                  type="button"
                  onClick={handlePublishFlow}
                  disabled={actionBusy || !wabas[0]?.wabaId}
                  style={{
                    background: "#10b981",
                    color: "#fff",
                    border: "none",
                    borderRadius: 6,
                    padding: "6px 14px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: actionBusy || !wabas[0]?.wabaId ? "not-allowed" : "pointer",
                  }}
                >
                  {actionBusy ? "Publishing..." : "⚡ Publish to Meta"}
                </button>
              </div>
            </div>

            {/* Screen Tabs */}
            <div style={{ display: "flex", gap: 8, marginBottom: 16, borderBottom: "1px solid #e2e8f0", paddingBottom: 8, overflowX: "auto" }}>
              {selectedFlow.screens.map((screen, idx) => (
                <button
                  key={screen.id || idx}
                  onClick={() => setActiveScreenIndex(idx)}
                  style={{
                    padding: "6px 14px",
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    border: "none",
                    background: activeScreenIndex === idx ? "#0f172a" : "#f1f5f9",
                    color: activeScreenIndex === idx ? "#fff" : "#475569",
                  }}
                >
                  Screen {idx + 1}: {screen.title || screen.id}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const newScreen: FlowScreen = {
                    id: `SCREEN_${selectedFlow.screens.length + 1}`,
                    title: `Step ${selectedFlow.screens.length + 1}`,
                    heading: "Additional Details",
                    subheading: "Please complete this step.",
                    fields: [
                      {
                        id: `f_${Date.now()}`,
                        type: "TextInput",
                        name: "additional_info",
                        label: "Remarks",
                        required: false,
                        placeholder: "Type here...",
                      },
                    ],
                    buttonLabel: "Complete Form",
                  }
                  setSelectedFlow({
                    ...selectedFlow,
                    screens: [...selectedFlow.screens, newScreen],
                  })
                  setActiveScreenIndex(selectedFlow.screens.length)
                }}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  border: "1px dashed #94a3b8",
                  background: "#fff",
                  color: "#0284c7",
                }}
              >
                + Add Screen
              </button>
            </div>

            {/* Current Screen Configuration */}
            {currentScreen && (
              <div style={{ background: "#f8fafc", padding: 16, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Screen ID (Meta internal)
                    </label>
                    <input
                      style={inputStyle}
                      value={currentScreen.id}
                      onChange={(e) => {
                        const updated = [...selectedFlow.screens]
                        updated[activeScreenIndex].id = e.target.value.toUpperCase().replace(/\s+/g, "_")
                        setSelectedFlow({ ...selectedFlow, screens: updated })
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Screen Title (Top Bar)
                    </label>
                    <input
                      style={inputStyle}
                      value={currentScreen.title}
                      onChange={(e) => {
                        const updated = [...selectedFlow.screens]
                        updated[activeScreenIndex].title = e.target.value
                        setSelectedFlow({ ...selectedFlow, screens: updated })
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Primary Heading
                    </label>
                    <input
                      style={inputStyle}
                      value={currentScreen.heading || ""}
                      onChange={(e) => {
                        const updated = [...selectedFlow.screens]
                        updated[activeScreenIndex].heading = e.target.value
                        setSelectedFlow({ ...selectedFlow, screens: updated })
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                      Subheading / Helper
                    </label>
                    <input
                      style={inputStyle}
                      value={currentScreen.subheading || ""}
                      onChange={(e) => {
                        const updated = [...selectedFlow.screens]
                        updated[activeScreenIndex].subheading = e.target.value
                        setSelectedFlow({ ...selectedFlow, screens: updated })
                      }}
                    />
                  </div>
                </div>

                {/* Form Fields Component List */}
                <div style={{ marginTop: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", textTransform: "uppercase" }}>
                      Screen Form Fields ({currentScreen.fields.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const newField: FlowField = {
                          id: `f_${Date.now()}`,
                          type: "TextInput",
                          name: `field_${currentScreen.fields.length + 1}`,
                          label: "New Question",
                          required: true,
                          placeholder: "Enter value",
                        }
                        const updated = [...selectedFlow.screens]
                        updated[activeScreenIndex].fields.push(newField)
                        setSelectedFlow({ ...selectedFlow, screens: updated })
                      }}
                      style={{
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: 6,
                        padding: "4px 10px",
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#0f172a",
                        cursor: "pointer",
                      }}
                    >
                      + Add Field
                    </button>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {currentScreen.fields.map((field, fIdx) => (
                      <div
                        key={field.id || fIdx}
                        style={{
                          background: "#fff",
                          border: "1px solid #e2e8f0",
                          borderRadius: 8,
                          padding: 10,
                          display: "grid",
                          gridTemplateColumns: "140px 1fr 140px auto auto",
                          gap: 8,
                          alignItems: "center",
                        }}
                      >
                        <div>
                          <span style={{ fontSize: 10, color: "#64748b", display: "block" }}>Key Name</span>
                          <input
                            style={{ ...inputStyle, minHeight: 32, padding: "4px 8px", fontSize: 12 }}
                            value={field.name}
                            onChange={(e) => {
                              const updated = [...selectedFlow.screens]
                              updated[activeScreenIndex].fields[fIdx].name = e.target.value
                              setSelectedFlow({ ...selectedFlow, screens: updated })
                            }}
                          />
                        </div>

                        <div>
                          <span style={{ fontSize: 10, color: "#64748b", display: "block" }}>Display Label</span>
                          <input
                            style={{ ...inputStyle, minHeight: 32, padding: "4px 8px", fontSize: 12 }}
                            value={field.label}
                            onChange={(e) => {
                              const updated = [...selectedFlow.screens]
                              updated[activeScreenIndex].fields[fIdx].label = e.target.value
                              setSelectedFlow({ ...selectedFlow, screens: updated })
                            }}
                          />
                        </div>

                        <div>
                          <span style={{ fontSize: 10, color: "#64748b", display: "block" }}>Type</span>
                          <select
                            style={{ ...inputStyle, minHeight: 32, padding: "4px 8px", fontSize: 12 }}
                            value={field.type}
                            onChange={(e) => {
                              const updated = [...selectedFlow.screens]
                              updated[activeScreenIndex].fields[fIdx].type = e.target.value as any
                              setSelectedFlow({ ...selectedFlow, screens: updated })
                            }}
                          >
                            <option value="TextInput">Text Input</option>
                            <option value="Dropdown">Dropdown Menu</option>
                            <option value="RadioButtonsGroup">Radio Group</option>
                            <option value="DatePicker">Date Picker</option>
                            <option value="TextArea">Text Area</option>
                            <option value="CheckboxGroup">Checkbox Group</option>
                          </select>
                        </div>

                        <label style={{ fontSize: 11, color: "#475569", display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) => {
                              const updated = [...selectedFlow.screens]
                              updated[activeScreenIndex].fields[fIdx].required = e.target.checked
                              setSelectedFlow({ ...selectedFlow, screens: updated })
                            }}
                          />
                          Req
                        </label>

                        <button
                          type="button"
                          onClick={() => {
                            const updated = [...selectedFlow.screens]
                            updated[activeScreenIndex].fields = updated[activeScreenIndex].fields.filter((_, i) => i !== fIdx)
                            setSelectedFlow({ ...selectedFlow, screens: updated })
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#ef4444",
                            cursor: "pointer",
                            fontSize: 14,
                            padding: "4px",
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer Button Label */}
                <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px dashed #cbd5e1" }}>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                    Screen Action Button (Footer CTA)
                  </label>
                  <input
                    style={inputStyle}
                    value={currentScreen.buttonLabel || (activeScreenIndex === selectedFlow.screens.length - 1 ? "Submit Assessment" : "Continue")}
                    onChange={(e) => {
                      const updated = [...selectedFlow.screens]
                      updated[activeScreenIndex].buttonLabel = e.target.value
                      setSelectedFlow({ ...selectedFlow, screens: updated })
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ background: "#fff", padding: 40, textAlign: "center", borderRadius: 12, border: "1px solid #e2e8f0" }}>
            Select a flow from the left or create a new one.
          </div>
        )}

        {/* Right Column: Live Interactive Mobile Phone Simulator */}
        <div style={{ position: "sticky", top: 20 }}>
          <div
            style={{
              width: 320,
              height: 640,
              background: "#000",
              borderRadius: 36,
              padding: "12px",
              boxShadow: "0 20px 40px rgba(0,0,0,0.2), inset 0 0 4px rgba(255,255,255,0.2)",
              display: "flex",
              flexDirection: "column",
              margin: "0 auto",
            }}
          >
            {/* Phone Screen Area */}
            <div
              style={{
                flex: 1,
                background: "#f0f2f5",
                borderRadius: 26,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                position: "relative",
              }}
            >
              {/* WhatsApp App Bar */}
              <div
                style={{
                  background: "#075e54",
                  color: "#fff",
                  padding: "10px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12, cursor: "pointer" }}>✕</span>
                  <div style={{ fontSize: 13, fontWeight: 600, maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {currentScreen?.title || "WhatsApp Flow"}
                  </div>
                </div>
                <div style={{ fontSize: 11, background: "rgba(255,255,255,0.2)", padding: "2px 6px", borderRadius: 10 }}>
                  {activeScreenIndex + 1}/{selectedFlow?.screens.length || 1}
                </div>
              </div>

              {/* Form Content in Chat */}
              <div style={{ flex: 1, padding: "14px 12px", overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
                {currentScreen?.heading && (
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#111827", lineHeight: 1.3 }}>
                    {currentScreen.heading}
                  </div>
                )}
                {currentScreen?.subheading && (
                  <div style={{ fontSize: 12, color: "#4b5563", lineHeight: 1.4 }}>
                    {currentScreen.subheading}
                  </div>
                )}

                {/* Simulated Fields */}
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
                  {currentScreen?.fields.map((f) => (
                    <div key={f.id} style={{ background: "#fff", padding: "8px 10px", borderRadius: 8, border: "1px solid #d1d5db" }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "#374151", marginBottom: 4 }}>
                        {f.label} {f.required && <span style={{ color: "#ef4444" }}>*</span>}
                      </div>

                      {f.type === "Dropdown" ? (
                        <select style={{ width: "100%", fontSize: 12, padding: "4px", border: "1px solid #e5e7eb", borderRadius: 4 }}>
                          <option>Select an option...</option>
                          {f.options?.map((opt) => (
                            <option key={opt.id}>{opt.title}</option>
                          ))}
                        </select>
                      ) : f.type === "RadioButtonsGroup" ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          {f.options?.map((opt, oIdx) => (
                            <label key={opt.id} style={{ fontSize: 11, color: "#4b5563", display: "flex", alignItems: "center", gap: 6 }}>
                              <input type="radio" name={f.name} defaultChecked={oIdx === 0} />
                              {opt.title}
                            </label>
                          ))}
                        </div>
                      ) : f.type === "DatePicker" ? (
                        <input type="date" style={{ width: "100%", fontSize: 12, padding: "4px", border: "1px solid #e5e7eb", borderRadius: 4 }} />
                      ) : f.type === "TextArea" ? (
                        <textarea
                          placeholder={f.placeholder || "Enter notes..."}
                          rows={2}
                          style={{ width: "100%", fontSize: 11, padding: "4px", border: "1px solid #e5e7eb", borderRadius: 4 }}
                        />
                      ) : (
                        <input
                          type="text"
                          placeholder={f.placeholder || "Enter text..."}
                          style={{ width: "100%", fontSize: 12, padding: "4px", border: "1px solid #e5e7eb", borderRadius: 4 }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer Button inside Flow */}
              <div style={{ padding: "10px 12px", background: "#fff", borderTop: "1px solid #e5e7eb" }}>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedFlow && activeScreenIndex < selectedFlow.screens.length - 1) {
                      setActiveScreenIndex(activeScreenIndex + 1)
                    } else {
                      alert("🎉 WhatsApp Flow submission completed simulated!")
                      setActiveScreenIndex(0)
                    }
                  }}
                  style={{
                    width: "100%",
                    background: "#00a884",
                    color: "#fff",
                    border: "none",
                    borderRadius: 20,
                    padding: "10px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 2px 4px rgba(0,0,0,0.1)",
                  }}
                >
                  {currentScreen?.buttonLabel || (activeScreenIndex === (selectedFlow?.screens.length || 1) - 1 ? "Submit" : "Next")}
                </button>
              </div>
            </div>
          </div>
          <div style={{ textAlign: "center", fontSize: 11, color: "#64748b", marginTop: 8 }}>
            Interactive Meta Flow Simulator (Mobile Native)
          </div>
        </div>
      </div>

      {/* Test Send Modal */}
      {testModalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 24, width: 440, boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1)" }}>
            <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700, color: "#0f172a" }}>
              📱 Dispatch WhatsApp Native Flow Test
            </h3>
            <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px" }}>
              Sends an interactive message with a native flow button using the WhatsApp Business Account connected to this workspace.
            </p>

            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 6 }}>
              Recipient WhatsApp Number (with country code)
            </label>
            <input
              style={{ ...inputStyle, marginBottom: 16 }}
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="+91 98765 43210"
            />

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setTestModalOpen(false)}
                style={{
                  background: "#f1f5f9",
                  color: "#475569",
                  border: "none",
                  borderRadius: 6,
                  padding: "8px 14px",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleSendTestMessage}
                style={{
                  background: "#10b981",
                  color: "#fff",
                  border: "none",
                  borderRadius: 6,
                  padding: "8px 16px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: actionBusy ? "not-allowed" : "pointer",
                }}
              >
                {actionBusy ? "Sending..." : "Send Test Flow"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Meta Flow JSON Modal */}
      {jsonModalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 12, padding: 24, width: 620, maxHeight: "80vh", display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
                Meta WhatsApp Flow JSON (v6.0 Specification)
              </h3>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                style={{ background: "none", border: "none", fontSize: 16, cursor: "pointer" }}
              >
                ✕
              </button>
            </div>
            <pre
              style={{
                flex: 1,
                overflowY: "auto",
                background: "#0f172a",
                color: "#38bdf8",
                padding: 14,
                borderRadius: 8,
                fontSize: 11,
                lineHeight: 1.4,
              }}
            >
              {JSON.stringify(metaJsonPreview, null, 2)}
            </pre>
            <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(JSON.stringify(metaJsonPreview, null, 2))
                  alert("Copied Meta Flow JSON to clipboard!")
                }}
                style={{
                  background: "#0284c7",
                  color: "#fff",
                  border: "none",
                  borderRadius: 6,
                  padding: "6px 14px",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Copy JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
