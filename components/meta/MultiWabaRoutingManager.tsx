"use client"
import { useEffect, useState } from "react"

type PhoneLineHealth = {
  id: string
  phoneNumberId: string
  phoneNumber: string
  displayName: string | null
  wabaId: string
  status: string
  qualityRating: string
  messagingLimit: string
  isVipDedicated: boolean
  isInPool: boolean
  activeConversations24h: number
  outboundMessages24h: number
}

type RoutingConfig = {
  loadBalancingEnabled: boolean
  strategy: "LEAST_LOADED" | "ROUND_ROBIN" | "TIER_WEIGHTED"
  vipRoutingEnabled: boolean
  vipPhoneNumberId: string | null
  vipTags: string[]
  vipMinOrderSpend: number
  activePoolPhoneIds: string[]
}

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: 24,
  marginBottom: 20,
  boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
}
const inputStyle: React.CSSProperties = {
  boxSizing: "border-box",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  padding: "8px 12px",
  fontSize: 13,
  color: "#0f172a",
  background: "#fff",
}
const primaryBtn: React.CSSProperties = {
  border: 0,
  borderRadius: 6,
  padding: "10px 18px",
  background: "#075e54",
  color: "#fff",
  fontSize: 13,
  fontWeight: 700,
  cursor: "pointer",
}

export function MultiWabaRoutingManager() {
  const [lines, setLines] = useState<PhoneLineHealth[]>([])
  const [config, setConfig] = useState<RoutingConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  // Simulation State
  const [simPhone, setSimPhone] = useState("919876543210")
  const [simTag, setSimTag] = useState("VIP")
  const [simSpend, setSimSpend] = useState("6500")
  const [simulating, setSimulating] = useState(false)
  const [simResult, setSimResult] = useState<{
    phoneNumber: string
    displayName: string | null
    isVip: boolean
    strategy: string
    reason: string
  } | null>(null)

  async function load() {
    setLoading(true)
    try {
      const res = await fetch("/api/whatsapp/routing")
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load routing data")
      setLines(data.lines || [])
      setConfig(data.config)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const update = (patch: Partial<RoutingConfig>) => setConfig(curr => curr && { ...curr, ...patch })

  async function handleSave() {
    if (!config) return
    setSaving(true)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/whatsapp/routing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save")
      setNotice(data.message || "Policies saved successfully.")
      setLines(data.lines || lines)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.")
    } finally {
      setSaving(false)
    }
  }

  async function handleSimulate(e: React.FormEvent) {
    e.preventDefault()
    setSimulating(true)
    setSimResult(null)
    setError("")
    try {
      const tags = simTag.trim() ? [simTag.trim()] : []
      const res = await fetch("/api/whatsapp/routing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "simulate",
          contact: {
            phone: simPhone,
            tags,
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Simulation failed")
      setSimResult(data.decision)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation error")
    } finally {
      setSimulating(false)
    }
  }

  if (loading || !config) {
    return <div style={{ padding: 24, color: "#64748b" }}>Loading Multi-WABA routing status…</div>
  }

  const connectedLines = lines.filter(l => l.status === "CONNECTED")

  return (
    <div>
      {/* Alert Notices */}
      {error && (
        <div style={{ padding: 12, background: "#fee2e2", color: "#991b1b", borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
          ⚠️ {error}
        </div>
      )}
      {notice && (
        <div style={{ padding: 12, background: "#dcfce7", color: "#166534", borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
          ✅ {notice}
        </div>
      )}

      {/* 1. Multi-Number Fleet Health Overview */}
      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 17, fontWeight: 700, color: "#0f172a", margin: 0 }}>
              📡 Multi-Number Fleet Health &amp; Tier Allocation ({lines.length} Line{lines.length === 1 ? "" : "s"})
            </h2>
            <p style={{ fontSize: 12, color: "#64748b", margin: "3px 0 0" }}>
              Enterprise organizations can bind 2+ phone numbers across Meta Business Accounts to prevent tier exhaustion and protect quality ratings.
            </p>
          </div>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#065f46", background: "#ecfdf5", border: "1px solid #a7f3d0", padding: "4px 10px", borderRadius: 20 }}>
            {connectedLines.length} Connected · Ready to Serve
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
          {lines.map(line => {
            const isVip = config.vipRoutingEnabled && config.vipPhoneNumberId === line.id
            return (
              <div
                key={line.id}
                style={{
                  border: isVip ? "2px solid #f59e0b" : "1px solid #e2e8f0",
                  borderRadius: 10,
                  padding: 16,
                  background: isVip ? "#fffbeb" : "#fff",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
                  position: "relative",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>
                      📱 {line.displayName || line.phoneNumber}
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>+{line.phoneNumber}</div>
                  </div>
                  {isVip ? (
                    <span style={{ fontSize: 10, fontWeight: 800, background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a", borderRadius: 12, padding: "2px 8px" }}>
                      ⭐ VIP DEDICATED
                    </span>
                  ) : (
                    <span style={{ fontSize: 10, fontWeight: 700, background: "#f1f5f9", color: "#475569", borderRadius: 12, padding: "2px 8px" }}>
                      ⚖️ POOL ACTIVE
                    </span>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12, paddingTop: 10, borderTop: "1px solid #f1f5f9", fontSize: 11 }}>
                  <div>
                    <span style={{ color: "#64748b" }}>Quality:</span>{" "}
                    <strong style={{ color: line.qualityRating === "GREEN" ? "#16a34a" : "#d97706" }}>
                      ● {line.qualityRating}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Tier:</span>{" "}
                    <strong style={{ color: "#0f172a" }}>{line.messagingLimit}</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Active 24h:</span>{" "}
                    <strong>{line.activeConversations24h} chats</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b" }}>Sent 24h:</span>{" "}
                    <strong>{line.outboundMessages24h} msgs</strong>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* 2. VIP Priority Dedicated Line Configuration */}
      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, fontWeight: 700, color: "#0f172a", margin: 0 }}>
              ⭐ VIP Priority Dedicated Line Routing
            </h2>
            <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
              Route high-value customers, wholesale buyers, or specific tagged VIPs to a dedicated priority phone line with direct senior agent attention.
            </p>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#0f172a", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.vipRoutingEnabled}
              onChange={e => update({ vipRoutingEnabled: e.target.checked })}
            />
            Enable VIP Priority Line
          </label>
        </div>

        {config.vipRoutingEnabled && (
          <div style={{ background: "#fefce8", border: "1px solid #fef08a", borderRadius: 8, padding: 16, marginTop: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#713f12", marginBottom: 4 }}>
                  Select Dedicated VIP Priority Number:
                </label>
                <select
                  value={config.vipPhoneNumberId || ""}
                  onChange={e => update({ vipPhoneNumberId: e.target.value || null })}
                  style={{ ...inputStyle, width: "100%", fontWeight: 700 }}
                >
                  <option value="">-- Select Dedicated VIP Line --</option>
                  {lines.map(line => (
                    <option key={line.id} value={line.id}>
                      ⭐ {line.displayName || line.phoneNumber} (+{line.phoneNumber}) · {line.messagingLimit}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#713f12", marginBottom: 4 }}>
                  Minimum Customer Lifetime Spend (₹ INR):
                </label>
                <input
                  type="number"
                  value={config.vipMinOrderSpend}
                  onChange={e => update({ vipMinOrderSpend: Number(e.target.value) || 0 })}
                  placeholder="e.g. 5000"
                  style={{ ...inputStyle, width: "100%" }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#713f12", marginBottom: 4 }}>
                VIP Trigger Tags (comma-separated):
              </label>
              <input
                value={config.vipTags.join(", ")}
                onChange={e =>
                  update({
                    vipTags: e.target.value
                      .split(",")
                      .map(t => t.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="VIP, High Value, Wholesale, Celebrity"
                style={{ ...inputStyle, width: "100%" }}
              />
              <span style={{ fontSize: 11, color: "#854d0e", marginTop: 4, display: "block" }}>
                Any inbound customer or order tagged with these tags automatically routes to your dedicated VIP line.
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 3. Outbound Load Balancing Policy */}
      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, fontWeight: 700, color: "#0f172a", margin: 0 }}>
              ⚖️ Outbound Load Balancing Pool
            </h2>
            <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
              Distribute regular broadcast messages and customer conversations across multiple lines to prevent hitting Meta daily messaging limits.
            </p>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#0f172a", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.loadBalancingEnabled}
              onChange={e => update({ loadBalancingEnabled: e.target.checked })}
            />
            Enable Load Balancing
          </label>
        </div>

        {config.loadBalancingEnabled && (
          <div style={{ marginTop: 14 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 8 }}>
              Load Balancing Algorithm:
            </label>
            <div style={{ display: "grid", gap: 8 }}>
              {[
                [
                  "LEAST_LOADED",
                  "⚖️ Least Loaded (Recommended)",
                  "Dynamically routes each new conversation to the line with the lowest active chat volume in the last 24h. Protects quality ratings.",
                ],
                [
                  "ROUND_ROBIN",
                  "🔄 Round Robin",
                  "Rotates chats evenly 1-by-1 across all available pool lines.",
                ],
                [
                  "TIER_WEIGHTED",
                  "📊 Tier Capacity Weighted",
                  "Sends more volume to Tier 100K / Unlimited numbers, reserving lower Tier 1K numbers from hitting caps.",
                ],
              ].map(([val, label, desc]) => (
                <label
                  key={val}
                  style={{
                    display: "flex",
                    gap: 10,
                    alignItems: "flex-start",
                    border: `1px solid ${config.strategy === val ? "#075e54" : "#e2e8f0"}`,
                    borderRadius: 8,
                    padding: "10px 14px",
                    cursor: "pointer",
                    background: config.strategy === val ? "#f0faf6" : "#fff",
                  }}
                >
                  <input
                    type="radio"
                    name="strategy"
                    checked={config.strategy === val}
                    onChange={() => update({ strategy: val as any })}
                    style={{ marginTop: 3 }}
                  />
                  <div>
                    <strong style={{ fontSize: 13, color: "#0f172a" }}>{label}</strong>
                    <div style={{ fontSize: 12, color: "#64748b" }}>{desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: 18, display: "flex", justifyContent: "flex-end" }}>
          <button onClick={handleSave} disabled={saving} style={primaryBtn}>
            {saving ? "Saving Policies…" : "Save Multi-WABA Routing Policies"}
          </button>
        </div>
      </section>

      {/* 4. Live Routing Simulator */}
      <section style={{ ...card, background: "#f8fafc", border: "1px dashed #cbd5e1" }}>
        <h3 style={{ fontFamily: "Sora,sans-serif", fontSize: 15, fontWeight: 700, color: "#0f172a", margin: "0 0 4px" }}>
          🧪 Live Routing Policy Simulator
        </h3>
        <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px" }}>
          Test how incoming contacts and customer tags are routed through your multi-number fleet.
        </p>

        <form onSubmit={handleSimulate} style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px auto", gap: 10, alignItems: "end" }}>
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 3 }}>
              Customer Phone Number:
            </label>
            <input
              value={simPhone}
              onChange={e => setSimPhone(e.target.value)}
              placeholder="e.g. 919876543210"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 3 }}>
              Customer Tag:
            </label>
            <input
              value={simTag}
              onChange={e => setSimTag(e.target.value)}
              placeholder="e.g. VIP"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 3 }}>
              Lifetime Spend (₹):
            </label>
            <input
              value={simSpend}
              onChange={e => setSimSpend(e.target.value)}
              placeholder="6500"
              style={inputStyle}
            />
          </div>
          <button type="submit" disabled={simulating} style={{ ...primaryBtn, background: "#0f172a" }}>
            {simulating ? "Simulating…" : "Run Simulation"}
          </button>
        </form>

        {simResult && (
          <div
            style={{
              marginTop: 14,
              padding: 14,
              background: simResult.isVip ? "#fef3c7" : "#dcfce7",
              border: `1px solid ${simResult.isVip ? "#fde68a" : "#bbf7d0"}`,
              borderRadius: 8,
              fontSize: 13,
            }}
          >
            <div style={{ fontWeight: 800, color: simResult.isVip ? "#92400e" : "#166534", marginBottom: 4 }}>
              {simResult.isVip ? "⭐ VIP PRIORITY LINE SELECTED" : "⚖️ LOAD BALANCED POOL LINE SELECTED"}
            </div>
            <div style={{ color: "#334155" }}>
              Target Line: <strong>📱 {simResult.displayName || simResult.phoneNumber} (+{simResult.phoneNumber})</strong>
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
              Routing Logic: {simResult.reason}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
