"use client"

import React, { useState } from "react"

type Order = {
  id: string
  orderNumber: string | null
  total: number
  customerName: string | null
  customerPhone: string | null
  trackingNumber: string | null
  trackingUrl: string | null
}

export function ShippingAlertModal({
  order,
  onClose,
  onSuccess,
}: {
  order: Order
  onClose: () => void
  onSuccess?: () => void
}) {
  const [stage, setStage] = useState<"DISPATCHED" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED">("DISPATCHED")
  const [courierName, setCourierName] = useState("Delhivery")
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber || "")
  const [trackingUrl, setTrackingUrl] = useState(order.trackingUrl || "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setBusy(true)
      setError(null)
      setNotice(null)

      const res = await fetch("/api/commerce/shipping/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          stage,
          courierName,
          trackingNumber: trackingNumber.trim() || undefined,
          trackingUrl: trackingUrl.trim() || undefined,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Failed to dispatch shipping alert.")
      }

      setNotice(data.message)
      if (onSuccess) {
        onSuccess()
      }
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred.")
    } finally {
      setBusy(false)
    }
  }

  const STAGE_LABELS: Record<string, { title: string; desc: string; icon: string }> = {
    DISPATCHED: { title: "Dispatched / Shipped", desc: "Order packed and handed over to courier", icon: "🚀" },
    IN_TRANSIT: { title: "In Transit", desc: "Moving between hubs towards customer city", icon: "🚚" },
    OUT_FOR_DELIVERY: { title: "Out for Delivery Today", desc: "Out with local delivery agent for delivery today", icon: "🏃" },
    DELIVERED: { title: "Delivered", desc: "Package marked delivered by courier", icon: "📦" },
  }

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(15,23,42,0.65)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 100,
        padding: 20,
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: 14,
          maxWidth: 480,
          width: "100%",
          padding: 24,
          boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 24 }}>🚚</span>
            <div>
              <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 16, fontWeight: 800, margin: 0, color: "#0f172a" }}>
                Send Live Shipping Alert
              </h3>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                Order: <strong>#{order.orderNumber || order.id.slice(-6)}</strong> &bull; Customer: <strong>{order.customerName || "Customer"}</strong>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: "transparent", border: 0, color: "#64748b", fontSize: 20, cursor: "pointer" }}
          >
            ✕
          </button>
        </div>

        {error && (
          <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 10, fontSize: 12, color: "#991b1b", marginBottom: 14 }}>
            ⚠️ {error}
          </div>
        )}

        {notice ? (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 10, padding: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 18 }}>✅</span>
                <strong style={{ fontSize: 13, color: "#166534" }}>{notice}</strong>
              </div>
              <p style={{ fontSize: 12, color: "#15803d", margin: "4px 0 0" }}>
                WhatsApp tracking message dispatched successfully with live tracking links.
              </p>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={onClose}
                style={{ background: "#0f172a", color: "#fff", border: 0, borderRadius: 8, padding: "8px 18px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "grid", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 6 }}>
                SHIPPING MILESTONE
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {(["DISPATCHED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"] as const).map(s => {
                  const info = STAGE_LABELS[s]
                  const active = stage === s
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStage(s)}
                      style={{
                        padding: "8px 10px",
                        borderRadius: 8,
                        border: active ? "2px solid #0284c7" : "1px solid #cbd5e1",
                        background: active ? "#f0f9ff" : "#ffffff",
                        color: active ? "#0369a1" : "#475569",
                        fontWeight: 700,
                        fontSize: 11,
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span>{info.icon}</span>
                        <span>{info.title}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 4 }}>
                  COURIER PARTNER
                </label>
                <select
                  value={courierName}
                  onChange={e => setCourierName(e.target.value)}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 8,
                    padding: "8px 10px",
                    fontSize: 12,
                    background: "#fff",
                  }}
                >
                  <option value="Delhivery">Delhivery</option>
                  <option value="Bluedart">Bluedart</option>
                  <option value="DTDC">DTDC</option>
                  <option value="Xpressbees">Xpressbees</option>
                  <option value="Shadowfax">Shadowfax</option>
                  <option value="India Post">India Post</option>
                  <option value="Ekart">Ekart</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 4 }}>
                  TRACKING NUMBER (AWB)
                </label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={e => setTrackingNumber(e.target.value)}
                  placeholder="e.g. 1432190827"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 8,
                    padding: "8px 10px",
                    fontSize: 12,
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 4 }}>
                LIVE TRACKING LINK (URL)
              </label>
              <input
                type="url"
                value={trackingUrl}
                onChange={e => setTrackingUrl(e.target.value)}
                placeholder="https://track.delhivery.com/..."
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  border: "1.5px solid #cbd5e1",
                  borderRadius: 8,
                  padding: "8px 10px",
                  fontSize: 12,
                }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                style={{ background: "#f1f5f9", color: "#475569", border: 0, borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                style={{
                  background: "#0284c7",
                  color: "#fff",
                  border: 0,
                  borderRadius: 8,
                  padding: "8px 18px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: busy ? "not-allowed" : "pointer",
                }}
              >
                {busy ? "Dispatching…" : "📱 Dispatch WhatsApp Alert"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
