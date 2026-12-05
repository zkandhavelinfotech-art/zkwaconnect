"use client"
import { useEffect, useState } from "react"
import { RtaConnectorHub } from "@/components/meta/RtaConnectorHub"
import { FacebookPageAccessManager } from "@/components/meta/FacebookPageAccessManager"
import { BusinessProfilesManager } from "@/components/meta/BusinessProfilesManager"
import { WhatsAppGatewaySettings } from "@/components/gateway/WhatsAppGatewaySettings"
import { BusinessVerificationManager } from "@/components/meta/BusinessVerificationManager"
import { MetaAuditHub } from "@/components/meta/MetaAuditHub"
import { MetaAccountDetails } from "@/components/meta/MetaAccountDetails"
import { InstagramConnect } from "@/components/meta/InstagramConnect"
import { ProductionUpgradeManager } from "@/components/meta/ProductionUpgradeManager"
import { WhatsAppOnboardingManagementModule } from "@/components/whatsapp/WhatsAppOnboardingManagementModule"
import { MultiWabaRoutingManager } from "@/components/meta/MultiWabaRoutingManager"
import { MetaAssetInventory } from "@/components/meta/MetaAssetInventory"
import { MetaBusinessPortfolioPicker } from "@/components/meta/MetaBusinessPortfolioPicker"
import { MetaDefaultAssetsPicker } from "@/components/meta/MetaDefaultAssetsPicker"

type MeData = {
  workspace: { id: string; name: string; role: string }
  workspaces?: { id: string; name: string; slug: string; role: string; isCurrent: boolean }[]
  user: { name: string; email: string; isPlatformAdmin?: boolean }
}

export default function MetaAccountPage() {
  const [activeTab, setActiveTab] = useState<"channels" | "routing" | "pages" | "diagnostics">("channels")
  const [showMultiClientUpgrade, setShowMultiClientUpgrade] = useState(false)
  const [me, setMe] = useState<MeData | null>(null)
  const [showRtaConsole, setShowRtaConsole] = useState(false)
  const [switching, setSwitching] = useState(false)

  useEffect(() => {
    fetch("/api/me")
      .then(res => res.json())
      .then(data => {
        setMe(data)
        setShowRtaConsole(false)
      })
      .catch(() => {})
  }, [])

  const isRta = me?.workspace?.name?.toLowerCase().includes("recruitment") || false

  const handleSwitchWorkspace = async (orgId: string) => {
    setSwitching(true)
    try {
      const res = await fetch("/api/workspaces/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId: orgId }),
      })
      if (res.ok) {
        window.location.reload()
      }
    } catch {
      setSwitching(false)
    }
  }

  return (
    <div style={{ maxWidth: 1280, margin: "0 auto", paddingBottom: 40 }}>
      {/* Workspace Context Switcher Banner */}
      <div
        style={{
          marginBottom: 16,
          background: "#054640",
          border: "1px solid #0e8b71",
          borderRadius: 12,
          padding: "12px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          color: "#fff",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 22, background: "rgba(255,255,255,0.1)", borderRadius: 8, padding: "4px 8px" }}>🏢</span>
          <div>
            <div style={{ fontSize: 11, color: "#86efac", textTransform: "uppercase", letterSpacing: ".06em", fontWeight: 700 }}>
              Current Active Workspace
            </div>
            <div style={{ fontFamily: "Sora,sans-serif", fontSize: 16, fontWeight: 800, color: "#fff" }}>
              {me?.workspace?.name || "Loading Workspace…"}
            </div>
          </div>
        </div>

        {me?.workspaces && me.workspaces.length > 1 && (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.8)" }}>Switch Partner Project:</span>
            <select
              value={me.workspace.id}
              disabled={switching}
              onChange={e => handleSwitchWorkspace(e.target.value)}
              style={{
                background: "#075e54",
                color: "#86efac",
                border: "1.5px solid #25D366",
                borderRadius: 8,
                padding: "6px 14px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                outline: "none",
              }}
            >
              {me.workspaces.map(w => (
                <option key={w.id} value={w.id} style={{ background: "#054640", color: "#fff" }}>
                  🏢 {w.name} {w.id === me.workspace.id ? "(Current Active)" : ""}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Header & Streamlined Tab Navigation */}
      <div
        style={{
          marginBottom: 20,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          padding: "18px 24px",
          boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, fontWeight: 800, color: "#0f172a", margin: 0 }}>
              Meta & WhatsApp Center
            </h1>
            <span
              style={{
                background: "#ecfdf5",
                color: "#065f46",
                fontSize: 11,
                fontWeight: 800,
                padding: "2px 8px",
                borderRadius: 12,
                border: "1px solid #a7f3d0",
              }}
            >
              CLOUD API GATEWAY
            </span>
          </div>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0" }}>
            Automated WABA provisioning, official phone numbers, Facebook Page integration, and Cloud API gateway for <strong>{me?.workspace?.name || "your workspace"}</strong>.
          </p>
        </div>

        {/* 3 Core Tabs (AiSensy / Interakt Simplified Model) */}
        <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 4, borderRadius: 10, gap: 4 }}>
          <button
            type="button"
            onClick={() => {
              setActiveTab("channels")
              setShowMultiClientUpgrade(false)
            }}
            style={{
              padding: "8px 16px",
              border: 0,
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 800,
              cursor: "pointer",
              transition: "all 0.15s ease",
              background: activeTab === "channels" ? "#065f46" : "transparent",
              color: activeTab === "channels" ? "#fff" : "#475569",
              boxShadow: activeTab === "channels" ? "0 2px 6px rgba(6, 95, 70, 0.2)" : "none",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>📱</span> WhatsApp Channels &amp; Numbers
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("routing")
              setShowMultiClientUpgrade(false)
            }}
            style={{
              padding: "8px 16px",
              border: 0,
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 800,
              cursor: "pointer",
              transition: "all 0.15s ease",
              background: activeTab === "routing" ? "#065f46" : "transparent",
              color: activeTab === "routing" ? "#fff" : "#475569",
              boxShadow: activeTab === "routing" ? "0 2px 6px rgba(6, 95, 70, 0.2)" : "none",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>⚖️</span> Multi-WABA Routing &amp; VIP Lines
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("pages")}
            style={{
              padding: "8px 16px",
              border: 0,
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 800,
              cursor: "pointer",
              transition: "all 0.15s ease",
              background: activeTab === "pages" ? "#1877F2" : "transparent",
              color: activeTab === "pages" ? "#fff" : "#475569",
              boxShadow: activeTab === "pages" ? "0 2px 6px rgba(24, 119, 242, 0.2)" : "none",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>🏢</span> Facebook Pages &amp; Agency
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("diagnostics")}
            style={{
              padding: "8px 16px",
              border: 0,
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 800,
              cursor: "pointer",
              transition: "all 0.15s ease",
              background: activeTab === "diagnostics" ? "#0f172a" : "transparent",
              color: activeTab === "diagnostics" ? "#fff" : "#475569",
              boxShadow: activeTab === "diagnostics" ? "0 2px 6px rgba(15, 23, 42, 0.2)" : "none",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>🛡️</span> Diagnostics &amp; Security
          </button>
        </div>
      </div>

      {/* TAB 1: WhatsApp Channels & Numbers */}
      {activeTab === "channels" && (
        <div style={{ display: "grid", gap: 20 }}>
          {/* Top Controls: Mode Switcher & Multi-Client Banner */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            {false && me?.user.isPlatformAdmin && (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowRtaConsole(!showRtaConsole)}
                  style={{
                    background: showRtaConsole ? "#1e293b" : "#f1f5f9",
                    color: showRtaConsole ? "#86efac" : "#475569",
                    border: "1px solid #cbd5e1",
                    borderRadius: 8,
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span>🛠️</span> {showRtaConsole ? "Close Special RTA Hub" : "Open RTA Migration & Diagnostics Hub"}
                </button>
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: 10, marginLeft: "auto" }}>
              <span style={{ fontSize: 12, color: "#64748b" }}>
                Managing multiple agency client portfolios?
              </span>
              <button
                type="button"
                onClick={() => setShowMultiClientUpgrade(!showMultiClientUpgrade)}
                style={{
                  background: showMultiClientUpgrade ? "#059669" : "#fff",
                  color: showMultiClientUpgrade ? "#fff" : "#059669",
                  border: "1.5px solid #059669",
                  borderRadius: 8,
                  padding: "6px 14px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span>🌟</span> {showMultiClientUpgrade ? "Hide Multi-Client Manager" : "Open Multi-Client Upgrade Manager"}
              </button>
            </div>
          </div>

          {showMultiClientUpgrade && (
            <div style={{ background: "#fff", border: "1.5px solid #10b981", borderRadius: 12, padding: 20, boxShadow: "0 4px 12px rgba(16, 185, 129, 0.1)" }}>
              <ProductionUpgradeManager />
            </div>
          )}

          {/* If RTA console toggle is active or inside RTA org */}
          {showRtaConsole ? (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "10px 16px", fontSize: 13, color: "#1e40af", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>Viewing dedicated Freelancer &amp; RTA Client Migration Hub. To manage standard workspace numbers, click <strong>Close Special RTA Hub</strong> above.</span>
              </div>
              <RtaConnectorHub />
            </div>
          ) : (
            /* Standard Workspace WhatsApp Hub (for Zkandavel Infotech, Sai Mangala, Muruga, Smeram, etc.) */
            <div style={{ display: "grid", gap: 24 }}>
              <WhatsAppOnboardingManagementModule />
              <MetaAccountDetails />
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Multi-WABA Routing & VIP Lines */}
      {activeTab === "routing" && (
        <div>
          <MultiWabaRoutingManager />
        </div>
      )}

      {/* TAB 3: Facebook Pages, Instagram & Agency Partner */}
      {activeTab === "pages" && (
        <div style={{ display: "grid", gap: 24 }}>
          <MetaBusinessPortfolioPicker />
          <MetaDefaultAssetsPicker />
          <MetaAssetInventory />
          <BusinessProfilesManager />
          <InstagramConnect />
          <FacebookPageAccessManager />
        </div>
      )}

      {/* TAB 3: Diagnostics, Security & Gateway Settings */}
      {activeTab === "diagnostics" && (
        <div style={{ display: "grid", gap: 24 }}>
          <WhatsAppGatewaySettings />
          <BusinessVerificationManager />
          <MetaAuditHub onConnected={() => setActiveTab("channels")} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 20 }}>
            <MetaAccountDetails />
            <InstagramConnect />
          </div>
        </div>
      )}
    </div>
  )
}
