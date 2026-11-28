"use client"

import React, { useEffect, useState, useCallback } from "react"

type OrderItem = {
  sku: string
  name: string
  quantity: number
  price: number
}

type CodOrder = {
  id: string
  orderNumber: string | null
  source: string
  status: string
  codStatus: "PENDING" | "CONFIRMED" | "CANCELLED" | null
  total: number
  currency: string
  customerName: string | null
  customerPhone: string | null
  conversationId: string | null
  createdAt: string
  items: OrderItem[]
  contact?: {
    id: string
    name: string | null
    phone: string
    tags?: unknown
  } | null
}

type Stats = {
  totalCod: number
  confirmedCod: number
  cancelledCod: number
  pendingCod: number
  confirmationRatePct: number
  confirmedRevenue: number
}

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 10,
  padding: 16,
}

const COD_STATUS_BADGES: Record<string, { bg: string; fg: string; label: string; icon: string }> = {
  PENDING: { bg: "#fef3c7", fg: "#92400e", label: "Pending Verification", icon: "⏳" },
  CONFIRMED: { bg: "#dcfce7", fg: "#166534", label: "Confirmed Verified", icon: "✅" },
  CANCELLED: { bg: "#fee2e2", fg: "#991b1b", label: "Cancelled / Fake", icon: "❌" },
}

export function AntiRtoCodManager() {
  const [orders, setOrders] = useState<CodOrder[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [filter, setFilter] = useState<string>("ALL")
  const [loading, setLoading] = useState(true)
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/commerce/cod/verify?filter=${filter}`)
      const data = await res.json()
      if (res.ok) {
        setOrders(data.orders || [])
        setStats(data.stats || null)
      } else {
        setError(data.error || "Failed to load COD orders.")
      }
    } catch (e: any) {
      setError(e.message || "Failed to load.")
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    loadData()
  }, [loadData])

  const handleAction = async (action: "send_verification" | "confirm" | "cancel" | "convert_prepay", orderId: string) => {
    try {
      setBusyOrderId(orderId)
      setNotice(null)
      setError(null)

      const res = await fetch("/api/commerce/cod/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, orderId }),
      })
      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || "Action failed.")
      }

      setNotice(data.message)
      await loadData()
    } catch (err: any) {
      setError(err.message || "Operation failed.")
    } finally {
      setBusyOrderId(null)
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Top Banner & Explanation */}
      <div
        style={{
          background: "linear-gradient(135deg, #064e3b 0%, #065f46 100%)",
          color: "#ffffff",
          borderRadius: 12,
          padding: 20,
          boxShadow: "0 4px 12px rgba(6, 78, 59, 0.15)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 24 }}>🛡️</span>
              <h2 style={{ fontFamily: "Sora, sans-serif", fontSize: 18, fontWeight: 800, margin: 0 }}>
                Anti-RTO &amp; 1-Click WhatsApp COD Verification
              </h2>
            </div>
            <p style={{ fontSize: 13, color: "#d1fae5", margin: "6px 0 0", maxWidth: 780, lineHeight: 1.5 }}>
              Prevent Return-to-Origin (RTO) courier losses before shipping. Send automated WhatsApp buttons (
              <strong>Confirm Order ✅</strong> and <strong>Cancel Order ❌</strong>) directly to COD shoppers. Confirmed orders automatically sync to your store and fire Meta CAPI <code>Purchase</code> events for closed-loop ROAS attribution.
            </p>
          </div>
          <div style={{ background: "rgba(255,255,255,0.12)", backdropFilter: "blur(4px)", padding: "10px 14px", borderRadius: 8, textAlign: "right" }}>
            <div style={{ fontSize: 11, color: "#a7f3d0", fontWeight: 700 }}>Meta CAPI ROAS Sync</div>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#ffffff", marginTop: 2 }}>⚡ 100% Automated</div>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      {stats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
          <div style={card}>
            <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>TOTAL COD ORDERS</div>
            <div style={{ fontFamily: "Sora, sans-serif", fontSize: 24, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>
              {stats.totalCod}
            </div>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>All recorded COD orders</div>
          </div>

          <div style={card}>
            <div style={{ fontSize: 11, color: "#166534", fontWeight: 700 }}>CONFIRMATION RATE</div>
            <div style={{ fontFamily: "Sora, sans-serif", fontSize: 24, fontWeight: 800, color: "#166534", marginTop: 4 }}>
              {stats.confirmationRatePct}%
            </div>
            <div style={{ width: "100%", background: "#e2e8f0", height: 6, borderRadius: 3, marginTop: 6, overflow: "hidden" }}>
              <div style={{ width: `${stats.confirmationRatePct}%`, background: "#16a34a", height: "100%" }} />
            </div>
          </div>

          <div style={card}>
            <div style={{ fontSize: 11, color: "#047857", fontWeight: 700 }}>VERIFIED COD REVENUE</div>
            <div style={{ fontFamily: "Sora, sans-serif", fontSize: 24, fontWeight: 800, color: "#047857", marginTop: 4 }}>
              ₹{stats.confirmedRevenue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
            </div>
            <div style={{ fontSize: 11, color: "#059669", marginTop: 2 }}>{stats.confirmedCod} verified buyers</div>
          </div>

          <div style={card}>
            <div style={{ fontSize: 11, color: "#b45309", fontWeight: 700 }}>PENDING VERIFICATION</div>
            <div style={{ fontFamily: "Sora, sans-serif", fontSize: 24, fontWeight: 800, color: "#b45309", marginTop: 4 }}>
              {stats.pendingCod}
            </div>
            <div style={{ fontSize: 11, color: "#d97706", marginTop: 2 }}>Awaiting customer reply</div>
          </div>

          <div style={card}>
            <div style={{ fontSize: 11, color: "#b91c1c", fontWeight: 700 }}>CANCELLED / FAKE</div>
            <div style={{ fontFamily: "Sora, sans-serif", fontSize: 24, fontWeight: 800, color: "#b91c1c", marginTop: 4 }}>
              {stats.cancelledCod}
            </div>
            <div style={{ fontSize: 11, color: "#dc2626", marginTop: 2 }}>RTO Courier fee saved!</div>
          </div>
        </div>
      )}

      {/* Alerts */}
      {notice && (
        <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 8, padding: "10px 14px", color: "#166534", fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}>
          <span>✅</span>
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", color: "#991b1b", fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}>
          <span>⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {/* Filters and List Table */}
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              ["ALL", "All COD Orders"],
              ["PENDING", "⏳ Pending Verification"],
              ["CONFIRMED", "✅ Confirmed"],
              ["CANCELLED", "❌ Cancelled"],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                style={{
                  border: 0,
                  borderRadius: 16,
                  padding: "5px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: filter === val ? "#065f46" : "#f1f5f9",
                  color: filter === val ? "#ffffff" : "#475569",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            style={{
              background: "transparent",
              border: "1px solid #cbd5e1",
              borderRadius: 6,
              padding: "4px 10px",
              fontSize: 11,
              color: "#475569",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            {loading ? "Refreshing…" : "🔄 Refresh"}
          </button>
        </div>

        {loading && !orders.length ? (
          <div style={{ padding: 24, textAlign: "center", color: "#64748b", fontSize: 13 }}>Loading COD orders…</div>
        ) : !orders.length ? (
          <div style={{ padding: 32, textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
            No Cash on Delivery (COD) orders found in this view.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
              <thead style={{ background: "#f8fafc", color: "#64748b" }}>
                <tr>
                  {["Order #", "Customer", "Items", "Total", "Verification Status", "Actions"].map(h => (
                    <th key={h} style={{ padding: "10px 14px", fontWeight: 700 }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orders.map(order => {
                  const badge = COD_STATUS_BADGES[order.codStatus || "PENDING"] || COD_STATUS_BADGES.PENDING
                  const isBusy = busyOrderId === order.id

                  return (
                    <tr key={order.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontWeight: 700, color: "#0f172a" }}>
                          {order.orderNumber || order.id.slice(-6)}
                        </div>
                        <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 2 }}>
                          {order.source} &bull; {new Date(order.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontWeight: 600, color: "#1e293b" }}>{order.customerName || "Customer"}</div>
                        <div style={{ fontSize: 11, color: "#64748b" }}>
                          {order.customerPhone ? `+${order.customerPhone}` : "—"}
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px", maxWidth: 220 }}>
                        {order.items.slice(0, 2).map((item, idx) => (
                          <div key={idx} style={{ color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.quantity}x {item.name}
                          </div>
                        ))}
                        {order.items.length > 2 && (
                          <div style={{ fontSize: 10, color: "#94a3b8" }}>+{order.items.length - 2} more items</div>
                        )}
                      </td>

                      <td style={{ padding: "12px 14px" }}>
                        <strong style={{ color: "#0f172a", fontSize: 13 }}>
                          ₹{Number(order.total).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </strong>
                      </td>

                      <td style={{ padding: "12px 14px" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            background: badge.bg,
                            color: badge.fg,
                            borderRadius: 16,
                            padding: "3px 9px",
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          <span>{badge.icon}</span>
                          <span>{badge.label}</span>
                        </span>
                      </td>

                      <td style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          {order.codStatus !== "CONFIRMED" && (
                            <button
                              type="button"
                              onClick={() => handleAction("send_verification", order.id)}
                              disabled={isBusy}
                              style={{
                                border: "1px solid #10b981",
                                background: "#ecfdf5",
                                color: "#047857",
                                borderRadius: 6,
                                padding: "4px 8px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: isBusy ? "not-allowed" : "pointer",
                              }}
                              title="Send 1-Click WhatsApp buttons (Confirm, Pay Online ₹50 Off, or Cancel)"
                            >
                              📱 Send Verification
                            </button>
                          )}

                          {order.codStatus !== "CONFIRMED" && (
                            <button
                              type="button"
                              onClick={() => handleAction("convert_prepay", order.id)}
                              disabled={isBusy}
                              style={{
                                border: "1px solid #93c5fd",
                                background: "#eff6ff",
                                color: "#1d4ed8",
                                borderRadius: 6,
                                padding: "4px 8px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: isBusy ? "not-allowed" : "pointer",
                              }}
                              title="Send WhatsApp payment link with instant Flat ₹50 OFF"
                            >
                              💳 ₹50 Off Prepay
                            </button>
                          )}

                          {order.codStatus !== "CONFIRMED" && (
                            <button
                              type="button"
                              onClick={() => handleAction("confirm", order.id)}
                              disabled={isBusy}
                              style={{
                                border: 0,
                                background: "#16a34a",
                                color: "#ffffff",
                                borderRadius: 6,
                                padding: "5px 8px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: isBusy ? "not-allowed" : "pointer",
                              }}
                              title="Manually verify and mark confirmed"
                            >
                              ✅ Confirm
                            </button>
                          )}

                          {order.codStatus !== "CANCELLED" && (
                            <button
                              type="button"
                              onClick={() => handleAction("cancel", order.id)}
                              disabled={isBusy}
                              style={{
                                border: "1px solid #fecaca",
                                background: "#fff",
                                color: "#dc2626",
                                borderRadius: 6,
                                padding: "4px 8px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: isBusy ? "not-allowed" : "pointer",
                              }}
                              title="Cancel COD order to prevent RTO courier cost"
                            >
                              ❌ Cancel
                            </button>
                          )}

                          {order.conversationId && (
                            <a
                              href={`/app/inbox?c=${order.conversationId}`}
                              style={{
                                color: "#075e54",
                                fontWeight: 700,
                                textDecoration: "none",
                                fontSize: 11,
                                padding: "4px 6px",
                              }}
                            >
                              Chat →
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
