"use client"

import React, { useState } from "react"

export type SuperAdminMetaProps = {
  developerApps: any[]
  techProviderBusinessId?: string
  businessPortfolios: any[]
  adAccounts: any[]
  wabaAccounts: any[]
  systemUsers: any[]
  peoples: any[]
  partners: any[]
  onRefresh: () => void
}

export function SuperAdminMetaCommandCenter({
  developerApps = [],
  techProviderBusinessId = "",
  businessPortfolios = [],
  adAccounts = [],
  wabaAccounts = [],
  systemUsers = [],
  peoples = [],
  partners = [],
  onRefresh,
}: SuperAdminMetaProps) {
  const [activeTab, setActiveTab] = useState<
    "apps" | "portfolios" | "ad_accounts" | "wabas" | "permissions" | "peoples" | "partners"
  >("wabas")

  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null)

  // Register App Modal State
  const [showAddAppModal, setShowAddAppModal] = useState(false)
  const [newAppForm, setNewAppForm] = useState({ appId: "", name: "", category: "Business" })

  async function handleAction(endpointAction: string, payload: any = {}) {
    setBusyAction(endpointAction)
    setFeedback(null)
    try {
      const res = await fetch("/api/admin/meta-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: endpointAction, ...payload }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Action failed.")
      setFeedback({ type: "success", message: data.message || "Action completed successfully!" })
      onRefresh()
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Action failed." })
    } finally {
      setBusyAction(null)
    }
  }

  const tabs = [
    { id: "wabas", label: "💬 WABA & Messaging Accounts", count: wabaAccounts.length },
    { id: "apps", label: "📱 Developer Apps", count: developerApps.length },
    { id: "portfolios", label: "🏢 Business Portfolios", count: businessPortfolios.length },
    { id: "ad_accounts", label: "📢 Meta Ad Accounts", count: adAccounts.length },
    { id: "permissions", label: "🔐 Assign Permissions", count: systemUsers.length },
    { id: "peoples", label: "👥 Peoples & Roles", count: peoples.length },
    { id: "partners", label: "🤝 Partners & BSP Migration", count: partners.length },
  ] as const

  return (
    <div style={{ marginTop: 24, background: "#111827", border: "1px solid #1f2937", borderRadius: 14, overflow: "hidden" }}>
      {/* Top Header */}
      <div style={{ padding: "18px 24px", background: "linear-gradient(90deg, #1e293b 0%, #0f172a 100%)", borderBottom: "1px solid #334155" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 20 }}>⚡</span>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#fff", fontFamily: "Sora, sans-serif" }}>
                Super Admin Meta Tech Provider Command Center
              </h2>
              <span style={{ background: "rgba(34,197,94,0.15)", color: "#4ade80", border: "1px solid #22c55e", padding: "2px 8px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
                Solution Provider Mode
              </span>
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
              Enterprise control plane for Developer Apps, Business Portfolios, Ad Accounts, Dual WABA Accounts, Permissions, Team Roles &amp; Two-way Partners.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={Boolean(busyAction)}
            style={{
              background: "#374151",
              color: "#e5e7eb",
              border: "1px solid #4b5563",
              borderRadius: 8,
              padding: "7px 14px",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            🔄 Sync Live Graph Status
          </button>
        </div>

        {/* Tab Navigation */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(155px, 1fr))", gap: 6, marginTop: 16, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          {tabs.map((tab) => {
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                style={{
                  background: active ? "#2563eb" : "rgba(255,255,255,0.04)",
                  color: active ? "#ffffff" : "#9ca3af",
                  border: `1px solid ${active ? "#3b82f6" : "rgba(255,255,255,0.08)"}`,
                  borderRadius: 8,
                  padding: "9px 10px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "normal",
                  width: "100%",
                  justifyContent: "center",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {tab.label}
                <span style={{ background: active ? "rgba(255,255,255,0.25)" : "rgba(0,0,0,0.3)", padding: "1px 6px", borderRadius: 10, fontSize: 11 }}>
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          role="alert"
          style={{
            padding: "12px 20px",
            background: feedback.type === "success" ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)",
            borderBottom: `1px solid ${feedback.type === "success" ? "#22c55e" : "#ef4444"}`,
            color: feedback.type === "success" ? "#86efac" : "#fca5a5",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {feedback.type === "success" ? "✓" : "✕"} {feedback.message}
        </div>
      )}

      {/* Content Area */}
      <div style={{ padding: 24 }}>
        {/* ========================================================================= */}
        {/* TAB 1: WABA & MESSAGING ACCOUNTS (Dual View) */}
        {/* ========================================================================= */}
        {activeTab === "wabas" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, color: "#fff" }}>WABA Accounts (WhatsApp &amp; Messaging Engines)</h3>
                <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                  Distinct breakdown between WhatsApp Business Accounts (phone numbers, PIN registration, quality tiers) and Cloud API Messaging Accounts (throughput, templates, billing).
                </p>
              </div>
            </div>

            <div style={{ display: "grid", gap: 16 }}>
              {wabaAccounts.map((w) => (
                <div key={w.id} style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 10, padding: 18 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16 }}>💬</span>
                        <strong style={{ fontSize: 15, color: "#f9fafb" }}>{w.name}</strong>
                        <code style={{ fontSize: 12, color: "#38bdf8", background: "rgba(56,189,248,0.1)", padding: "2px 6px", borderRadius: 4 }}>
                          WABA ID: {w.wabaId}
                        </code>
                        <span style={{ fontSize: 11, background: "rgba(255,255,255,0.08)", padding: "2px 6px", borderRadius: 4, color: "#9ca3af" }}>
                          Org: {w.organizationName}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
                        Portfolio ID: <code>{w.metaBusinessId || "None"}</code> · Currency: {w.currency} · Timezone: {w.timezone}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6 }}>
                      <a
                        href={w.metaBusinessId ? `https://business.facebook.com/latest/whatsapp_manager/payment_settings?business_id=${w.metaBusinessId}` : "https://business.facebook.com/latest/whatsapp_manager/payment_settings"}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          background: "#059669",
                          color: "#fff",
                          border: 0,
                          borderRadius: 6,
                          padding: "6px 11px",
                          fontSize: 11,
                          fontWeight: 700,
                          textDecoration: "none",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        💳 Manage Payment Card ↗
                      </a>
                    </div>
                  </div>

                  {/* Dual Grid: WhatsApp Account vs Messaging Account */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
                    {/* WhatsApp Account Layer */}
                    <div style={{ background: "rgba(0,0,0,0.25)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#60a5fa", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                        <span>📱</span> WhatsApp Account (Entity &amp; Numbers)
                      </div>
                      {w.whatsappAccount?.phoneNumbers?.map((p: any) => (
                        <div key={p.id || p.phoneNumberId} style={{ fontSize: 12, marginBottom: 8, paddingBottom: 8, borderBottom: "1px solid rgba(255,255,255,0.05)" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <strong style={{ color: "#f3f4f6" }}>{p.phoneNumber}</strong>
                            <span style={{ color: "#4ade80", fontSize: 11 }}>● {p.qualityRating}</span>
                          </div>
                          <div style={{ color: "#9ca3af", fontSize: 11, marginTop: 2 }}>
                            Phone ID: <code>{p.phoneNumberId}</code> · Limit: {p.messagingLimit}
                          </div>
                          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                            <button
                              type="button"
                              onClick={() => handleAction("register_waba_phone_pin", { phoneNumberId: p.phoneNumberId, organizationId: w.organizationId })}
                              disabled={busyAction === "register_waba_phone_pin"}
                              style={{
                                background: "#2563eb",
                                color: "#fff",
                                border: 0,
                                borderRadius: 4,
                                padding: "4px 8px",
                                fontSize: 10,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              🔑 Re-Register 6-Digit PIN
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Messaging Account Layer */}
                    <div style={{ background: "rgba(0,0,0,0.25)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 8, padding: 12 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "#34d399", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                        <span>⚙️</span> Messaging Account (Cloud API Engine)
                      </div>
                      <div style={{ fontSize: 12, color: "#d1d5db", lineHeight: 1.6 }}>
                        <div>Throughput: <strong>{w.messagingAccount.throughput}</strong></div>
                        <div>Approved Templates: <strong>{w.messagingAccount.approvedTemplates}</strong> / {w.messagingAccount.totalTemplates}</div>
                        <div>Webhook Delivery: <span style={{ color: "#4ade80", fontWeight: 700 }}>✓ Subscribed</span></div>
                        <div style={{ marginTop: 6, padding: "6px 8px", background: w.messagingAccount.billingStatus === "DIRECT_PAYMENT_ACTIVE" ? "rgba(34,197,94,0.12)" : "rgba(245,158,11,0.12)", border: `1px solid ${w.messagingAccount.billingStatus === "DIRECT_PAYMENT_ACTIVE" ? "#22c55e" : "#f59e0b"}`, borderRadius: 6, fontSize: 11, color: w.messagingAccount.billingStatus === "DIRECT_PAYMENT_ACTIVE" ? "#86efac" : "#fde68a" }}>
                          {w.messagingAccount.billingNotice}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: DEVELOPER APPS */}
        {/* ========================================================================= */}
        {activeTab === "apps" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, color: "#fff" }}>Meta Developer Apps (Multi-App Catalog)</h3>
                <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                  Track the master Tech Provider app and open Meta’s official app setup, dashboard, and permission review pages.
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <a href="https://developers.facebook.com/apps/create/" target="_blank" rel="noreferrer" style={{ background: "#075e54", color: "#fff", borderRadius: 6, padding: "7px 11px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>Create App in Meta ↗</a>
                <button
                  type="button"
                  onClick={() => setShowAddAppModal(true)}
                  style={{ background: "#2563eb", color: "#fff", border: 0, borderRadius: 6, padding: "7px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  + Add Existing App
                </button>
              </div>
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              {developerApps.map((app) => (
                <div key={app.appId} style={{ background: "#1f2937", border: `1px solid ${app.isPrimary ? "#3b82f6" : "#374151"}`, borderRadius: 10, padding: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16 }}>📱</span>
                        <strong style={{ fontSize: 15, color: "#f9fafb" }}>{app.name}</strong>
                        {app.isPrimary && (
                          <span style={{ background: "rgba(59,130,246,0.2)", color: "#60a5fa", border: "1px solid #3b82f6", padding: "1px 7px", borderRadius: 4, fontSize: 11, fontWeight: 700 }}>
                            ★ Primary Tech Provider
                          </span>
                        )}
                        <span style={{ background: "rgba(34,197,94,0.15)", color: "#4ade80", padding: "1px 7px", borderRadius: 4, fontSize: 11 }}>
                          {app.mode}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>
                        App ID: <code style={{ color: "#38bdf8" }}>{app.appId}</code> · Graph API: {app.graphVersion} · Category: {app.category}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <a href="https://developers.facebook.com/apps/create/" target="_blank" rel="noreferrer" style={{ background: "#075e54", color: "#fff", border: 0, borderRadius: 6, padding: "6px 11px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>
                        Create App in Meta ↗
                      </a>
                      <a
                        href={`https://developers.facebook.com/apps/${app.appId}/dashboard/`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ background: "#374151", color: "#e5e7eb", border: 0, borderRadius: 6, padding: "6px 11px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}
                      >
                        Meta App Dashboard ↗
                      </a>
                      <a href={`https://developers.facebook.com/apps/${app.appId}/app-review/permissions/`} target="_blank" rel="noreferrer" style={{ background: "#1d4ed8", color: "#fff", border: 0, borderRadius: 6, padding: "6px 11px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>
                        Review Permissions ↗
                      </a>
                    </div>
                  </div>
                </div>
              ))}
              {developerApps.length === 0 && <div style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 10, padding: 16, color: "#cbd5e1", fontSize: 12 }}>No Meta app is configured in this environment. Create the master Tech Provider app in Meta, then configure its App ID and secret in the Setup Wizard.</div>}
            </div>

            {/* Existing app catalog entry; Meta creates and approves apps outside this product. */}
            {showAddAppModal && (
              <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
                <div style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 12, padding: 24, maxWidth: 480, width: "100%" }}>
                  <h4 style={{ margin: "0 0 8px", color: "#fff", fontSize: 16 }}>Add an Existing Meta App</h4>
                  <p style={{ margin: "0 0 12px", color: "#9ca3af", fontSize: 12, lineHeight: 1.5 }}>This adds a reference to the catalog. Create the app in Meta first. To connect an app to ZKWAConnect, configure its credentials in the setup wizard; permission diagnostics use the active master Tech Provider app.</p>
                  <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, color: "#9ca3af", marginBottom: 3 }}>Meta App ID *</label>
                      <input
                        value={newAppForm.appId}
                        onChange={(e) => setNewAppForm({ ...newAppForm, appId: e.target.value })}
                        placeholder="Enter the Meta App ID"
                        style={{ width: "100%", background: "#111827", border: "1px solid #374151", borderRadius: 6, padding: "7px 10px", color: "#fff", fontSize: 13 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, color: "#9ca3af", marginBottom: 3 }}>App Display Name</label>
                      <input
                        value={newAppForm.name}
                        onChange={(e) => setNewAppForm({ ...newAppForm, name: e.target.value })}
                        placeholder="e.g. ZKWAConnect Client Gateway"
                        style={{ width: "100%", background: "#111827", border: "1px solid #374151", borderRadius: 6, padding: "7px 10px", color: "#fff", fontSize: 13 }}
                      />
                    </div>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <button type="button" onClick={() => setShowAddAppModal(false)} style={{ background: "#374151", color: "#e5e7eb", border: 0, borderRadius: 6, padding: "7px 12px", fontSize: 12, cursor: "pointer" }}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleAction("register_developer_app", newAppForm)
                        setShowAddAppModal(false)
                      }}
                      style={{ background: "#2563eb", color: "#fff", border: 0, borderRadius: 6, padding: "7px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                    >
                      Add to Catalog
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: BUSINESS PORTFOLIOS */}
        {/* ========================================================================= */}
        {activeTab === "portfolios" && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: "#fff" }}>Tech Provider Business Portfolio &amp; Client Portfolios</h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                The master portfolio owns the Tech Provider relationship and shares only the assets and tasks needed for ZKWAConnect.
              </p>
            </div>

            <div style={{ background: "#172235", border: "1px solid #334155", borderRadius: 10, padding: 16, marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <strong style={{ color: "#fff", fontSize: 14 }}>ZKWAConnect Tech Provider master portfolio</strong>
                  <div style={{ color: "#94a3b8", fontSize: 12, marginTop: 5, lineHeight: 1.5 }}>
                    {techProviderBusinessId ? <>Configured Business Portfolio ID: <code style={{ color: "#7dd3fc" }}>{techProviderBusinessId}</code></> : <>No master portfolio ID configured. Set <code>META_AGENCY_BUSINESS_ID</code> after creating or identifying the provider portfolio.</>}
                    <br />Create a portfolio in Meta Business Suite, then return here to connect accounts. People, partners, and asset permissions must be granted by an authorized portfolio admin.
                  </div>
                </div>
                <a href="https://business.facebook.com/" target="_blank" rel="noreferrer" style={{ background: "#075e54", color: "#fff", borderRadius: 6, padding: "7px 11px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>Create / open portfolio in Meta ↗</a>
              </div>
              {techProviderBusinessId && <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 13 }}>
                <a href={`https://business.facebook.com/latest/settings?business_id=${techProviderBusinessId}`} target="_blank" rel="noreferrer" style={{ background: "#374151", color: "#e5e7eb", borderRadius: 6, padding: "6px 10px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>Portfolio settings ↗</a>
                <a href={`https://business.facebook.com/latest/settings/people?business_id=${techProviderBusinessId}`} target="_blank" rel="noreferrer" style={{ background: "#374151", color: "#e5e7eb", borderRadius: 6, padding: "6px 10px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>Assign people ↗</a>
                <a href={`https://business.facebook.com/latest/settings/partners?business_id=${techProviderBusinessId}`} target="_blank" rel="noreferrer" style={{ background: "#374151", color: "#e5e7eb", borderRadius: 6, padding: "6px 10px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>Manage partners ↗</a>
                <a href={`https://business.facebook.com/latest/settings/business_assets?business_id=${techProviderBusinessId}`} target="_blank" rel="noreferrer" style={{ background: "#374151", color: "#e5e7eb", borderRadius: 6, padding: "6px 10px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>Assign assets ↗</a>
              </div>}
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              {businessPortfolios.map((p) => (
                <div key={p.id} style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 10, padding: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16 }}>🏢</span>
                        <strong style={{ fontSize: 15, color: "#f9fafb" }}>{p.name}</strong>
                        <span style={{ background: p.role === "TECH_PROVIDER" ? "rgba(59,130,246,0.15)" : "rgba(245,158,11,0.15)", color: p.role === "TECH_PROVIDER" ? "#60a5fa" : "#fbbf24", border: `1px solid ${p.role === "TECH_PROVIDER" ? "#3b82f6" : "#f59e0b"}`, padding: "1px 7px", borderRadius: 4, fontSize: 11, fontWeight: 700 }}>
                          {p.role}
                        </span>
                        <span style={{ background: p.verificationStatus === "VERIFIED" ? "rgba(34,197,94,0.15)" : "rgba(239,68,68,0.15)", color: p.verificationStatus === "VERIFIED" ? "#4ade80" : "#f87171", padding: "1px 7px", borderRadius: 4, fontSize: 11 }}>
                          {p.verificationStatus}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>
                        Portfolio ID: <code style={{ color: "#38bdf8" }}>{p.id}</code> · 2FA Policy: {p.twoFactorRequired ? "Enforced" : "Optional"}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <a href={p.deepLinks.settings} target="_blank" rel="noreferrer" style={{ background: "#374151", color: "#e5e7eb", border: 0, borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>
                        Portfolio Settings ↗
                      </a>
                      <a href={p.deepLinks.whatsapp} target="_blank" rel="noreferrer" style={{ background: "#059669", color: "#fff", border: 0, borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>
                        WhatsApp Manager ↗
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: META AD ACCOUNTS */}
        {/* ========================================================================= */}
        {activeTab === "ad_accounts" && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: "#fff" }}>Meta Ad Accounts (Click-to-WhatsApp Ads)</h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                Connected Meta Ad Accounts powering automated Click-to-WhatsApp ad attribution in the Live Inbox.
              </p>
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              {adAccounts.map((ad) => (
                <div key={ad.id} style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 10, padding: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16 }}>📢</span>
                        <strong style={{ fontSize: 15, color: "#f9fafb" }}>{ad.name}</strong>
                        <span style={{ background: "rgba(34,197,94,0.15)", color: "#4ade80", padding: "1px 7px", borderRadius: 4, fontSize: 11 }}>
                          {ad.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>
                        Ad Account ID: <code>{ad.id}</code> · Currency: {ad.currency} · Linked WABA: <code>{ad.linkedWabaId}</code>
                      </div>
                    </div>
                    <a
                      href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${ad.id.replace("act_", "")}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ background: "#374151", color: "#e5e7eb", border: 0, borderRadius: 6, padding: "6px 11px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}
                    >
                      Meta Ads Manager ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: ASSIGN PERMISSIONS & SYSTEM USERS */}
        {/* ========================================================================= */}
        {activeTab === "permissions" && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: "#fff" }}>System Users &amp; Permissions Engine</h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                Manage permanent System User Tokens and grant granular messaging tasks (MANAGE, MESSAGING) to WABAs.
              </p>
            </div>

            <div style={{ display: "grid", gap: 12 }}>
              {systemUsers.map((su) => (
                <div key={su.id} style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 10, padding: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16 }}>🔐</span>
                        <strong style={{ fontSize: 15, color: "#f9fafb" }}>{su.name}</strong>
                        <span style={{ background: "rgba(59,130,246,0.15)", color: "#60a5fa", border: "1px solid #3b82f6", padding: "1px 7px", borderRadius: 4, fontSize: 11, fontWeight: 700 }}>
                          {su.role}
                        </span>
                        <span style={{ background: "rgba(34,197,94,0.15)", color: "#4ade80", padding: "1px 7px", borderRadius: 4, fontSize: 11 }}>
                          {su.tokenValidity}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>
                        System User ID: <code>{su.id}</code> · Portfolio: <code>{su.portfolioId}</code>
                      </div>
                      <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {su.scopes.map((s: string) => (
                          <span key={s} style={{ background: "rgba(0,0,0,0.3)", padding: "2px 6px", borderRadius: 4 }}>
                            ✓ {s}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => handleAction("grant_waba_permissions", { wabaId: su.assignedWabas[0] || wabaAccounts[0]?.wabaId || "", systemUserId: su.id })}
                        disabled={busyAction === "grant_waba_permissions"}
                        style={{ background: "#059669", color: "#fff", border: 0, borderRadius: 6, padding: "6px 11px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                      >
                        ⚡ Grant Full Messaging Tasks
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: PEOPLES & ROLES */}
        {/* ========================================================================= */}
        {activeTab === "peoples" && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: "#fff" }}>Peoples &amp; Role Allocations</h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                Team members granted access to manage Business Portfolios and respond in Live Inbox.
              </p>
            </div>

            <div style={{ display: "grid", gap: 10 }}>
              {peoples.map((person) => (
                <div key={person.id} style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 8, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <strong style={{ color: "#f3f4f6", fontSize: 14 }}>{person.name || "User"}</strong>
                    <span style={{ color: "#9ca3af", fontSize: 12, marginLeft: 8 }}>({person.email})</span>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                      Role: <span style={{ color: "#38bdf8", fontWeight: 700 }}>{person.role}</span> · Live Inbox Messaging: <span style={{ color: "#4ade80" }}>Enabled</span>
                    </div>
                  </div>
                  <span style={{ background: "rgba(34,197,94,0.15)", color: "#4ade80", padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 700 }}>
                    Active
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 7: PARTNERS & BSP MIGRATION */}
        {/* ========================================================================= */}
        {activeTab === "partners" && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: "#fff" }}>Meta Partners &amp; BSP Migration Resolver</h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "#94a3b8" }}>
                Manage Tech Provider two-way asset sharing and resolve number locks from previous providers (AiSensy, Wati, Interakt).
              </p>
            </div>

            <div style={{ display: "grid", gap: 14 }}>
              {partners.map((partner) => (
                <div key={partner.id} style={{ background: "#1f2937", border: "1px solid #374151", borderRadius: 10, padding: 18 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 16 }}>🤝</span>
                        <strong style={{ fontSize: 15, color: "#f9fafb" }}>{partner.partnerName}</strong>
                        <span style={{ background: "rgba(59,130,246,0.15)", color: "#60a5fa", border: "1px solid #3b82f6", padding: "1px 7px", borderRadius: 4, fontSize: 11, fontWeight: 700 }}>
                          Tech Provider
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#9ca3af", marginTop: 4 }}>
                        Partner ID: <code>{partner.partnerId}</code> · Client Portfolios: {partner.clientPortfolios.join(", ")}
                      </div>
                    </div>
                  </div>

                  {/* Coexistence Warning & Handoff Action */}
                  {partner.coexistenceStatus && (
                    <div style={{ background: "rgba(245,158,11,0.1)", border: "1px solid #f59e0b", borderRadius: 8, padding: 14 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "#fbbf24", marginBottom: 4 }}>
                        ⚠️ BSP Coexistence Lock Detected on {partner.coexistenceStatus.phone}
                      </div>
                      <div style={{ fontSize: 12, color: "#fef3c7", lineHeight: 1.5 }}>
                        WABA <code>{partner.coexistenceStatus.wabaId}</code> is currently attached to <strong>{partner.coexistenceStatus.previousBsp}</strong>.
                        Meta blocks direct messaging on unbilled third-party accounts until AiSensy releases its shared credit line.
                      </div>
                      <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => handleAction("detach_bsp_lock", { wabaId: partner.coexistenceStatus.wabaId })}
                          disabled={busyAction === "detach_bsp_lock"}
                          style={{ background: "#d97706", color: "#fff", border: 0, borderRadius: 6, padding: "6px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                        >
                          🔄 Trigger Automated Release
                        </button>
                        <a
                          href={partner.coexistenceStatus?.metaBusinessId || wabaAccounts[0]?.metaBusinessId ? `https://business.facebook.com/latest/whatsapp_manager/payment_settings?business_id=${partner.coexistenceStatus?.metaBusinessId || wabaAccounts[0]?.metaBusinessId}` : "https://business.facebook.com/latest/whatsapp_manager/payment_settings"}
                          target="_blank"
                          rel="noreferrer"
                          style={{ background: "#059669", color: "#fff", border: 0, borderRadius: 6, padding: "6px 12px", fontSize: 11, fontWeight: 700, textDecoration: "none" }}
                        >
                          💳 Attach Direct Card to Override ↗
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
