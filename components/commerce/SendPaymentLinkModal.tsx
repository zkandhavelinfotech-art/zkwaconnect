"use client"

import React, { useState } from "react"

type Order = {
  id: string
  orderNumber: string | null
  total: number
  currency: string
  customerName: string | null
  customerPhone: string | null
  conversationId: string | null
}

export function SendPaymentLinkModal({
  order,
  onClose,
  onSuccess,
}: {
  order: Order
  onClose: () => void
  onSuccess?: (paymentUrl: string) => void
}) {
  const [method, setMethod] = useState<"UPI" | "RAZORPAY">("UPI")
  const [amount, setAmount] = useState<number>(order.total ? Number(order.total) : 0)
  const [upiVpa, setUpiVpa] = useState("7824055634@okbizaxis")
  const [payeeName, setPayeeName] = useState("ZKCommerce")
  const [customNote, setCustomNote] = useState("Please complete payment to start processing your order.")
  const [dispatchWhatsApp, setDispatchWhatsApp] = useState(Boolean(order.conversationId))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<any>(null)

  const handleGenerateAndSend = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setBusy(true)
      setError(null)
      setResult(null)

      const res = await fetch("/api/commerce/payment-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          amount: amount > 0 ? amount : undefined,
          method,
          upiVpa,
          payeeName,
          customNote,
          dispatchWhatsApp,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate payment link.")
      }

      setResult(data)
      if (onSuccess && data.paymentUrl) {
        onSuccess(data.paymentUrl)
      }
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred.")
    } finally {
      setBusy(false)
    }
  }

  const formattedTotal = Number(order.total).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 22 }}>💳</span>
            <div>
              <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 16, fontWeight: 800, margin: 0, color: "#0f172a" }}>
                Send In-Chat Payment Link
              </h3>
              <div style={{ fontSize: 11, color: "#64748b" }}>
                Order: <strong>{order.orderNumber || order.id}</strong> &bull; Amount: <strong>₹{formattedTotal}</strong>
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

        {result ? (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 10, padding: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 18 }}>✅</span>
                <strong style={{ fontSize: 13, color: "#166534" }}>{result.message}</strong>
              </div>
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 11, color: "#475569", marginBottom: 4 }}>Payment URL:</div>
                <input
                  readOnly
                  value={result.paymentUrl}
                  onClick={e => (e.target as HTMLInputElement).select()}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    border: "1px solid #cbd5e1",
                    borderRadius: 6,
                    padding: "7px 10px",
                    fontSize: 11,
                    fontFamily: "monospace",
                    background: "#fff",
                    color: "#0f172a",
                  }}
                />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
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
          <form onSubmit={handleGenerateAndSend} style={{ display: "grid", gap: 12 }}>
            {/* PAYMENT AMOUNT */}
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 4 }}>
                PAYMENT AMOUNT (₹ INR)
              </label>
              <div style={{ position: "relative" }}>
                <span style={{ position: "absolute", left: 10, top: 9, fontSize: 13, fontWeight: 700, color: "#64748b" }}>₹</span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={amount || ""}
                  onChange={e => setAmount(parseFloat(e.target.value) || 0)}
                  placeholder="e.g. 499.00"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 8,
                    padding: "8px 10px 8px 24px",
                    fontSize: 14,
                    fontWeight: 700,
                    color: "#0f172a",
                  }}
                />
              </div>
            </div>

            {/* PAYMENT METHOD SELECTOR */}
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 6 }}>
                PAYMENT GATEWAY / METHOD
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setMethod("UPI")}
                  style={{
                    padding: "10px",
                    borderRadius: 8,
                    border: method === "UPI" ? "2px solid #16a34a" : "1px solid #cbd5e1",
                    background: method === "UPI" ? "#f0fdf4" : "#ffffff",
                    color: method === "UPI" ? "#166534" : "#475569",
                    fontWeight: 800,
                    fontSize: 12,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div>⚡ Native UPI Link</div>
                  <div style={{ fontSize: 10, fontWeight: 400, color: "#64748b", marginTop: 2 }}>
                    Instant GPay / PhonePe / Paytm
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setMethod("RAZORPAY")}
                  style={{
                    padding: "10px",
                    borderRadius: 8,
                    border: method === "RAZORPAY" ? "2px solid #2563eb" : "1px solid #cbd5e1",
                    background: method === "RAZORPAY" ? "#eff6ff" : "#ffffff",
                    color: method === "RAZORPAY" ? "#1e40af" : "#475569",
                    fontWeight: 800,
                    fontSize: 12,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div>💳 Razorpay Standard</div>
                  <div style={{ fontSize: 10, fontWeight: 400, color: "#64748b", marginTop: 2 }}>
                    Cards, NetBanking, UPI
                  </div>
                </button>
              </div>
            </div>

            {method === "UPI" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 4 }}>
                    MERCHANT UPI VPA
                  </label>
                  <input
                    type="text"
                    required
                    value={upiVpa}
                    onChange={e => setUpiVpa(e.target.value)}
                    placeholder="e.g. 7824055634@okbizaxis"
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
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 4 }}>
                    PAYEE NAME
                  </label>
                  <input
                    type="text"
                    required
                    value={payeeName}
                    onChange={e => setPayeeName(e.target.value)}
                    placeholder="ZKCommerce"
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
            )}

            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 4 }}>
                CUSTOMER NOTE / INSTRUCTIONS
              </label>
              <textarea
                value={customNote}
                onChange={e => setCustomNote(e.target.value)}
                rows={2}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  border: "1.5px solid #cbd5e1",
                  borderRadius: 8,
                  padding: "8px 10px",
                  fontSize: 12,
                  fontFamily: "inherit",
                }}
              />
            </div>

            {order.conversationId ? (
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: "#334155", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={dispatchWhatsApp}
                  onChange={e => setDispatchWhatsApp(e.target.checked)}
                />
                <strong>Send directly into customer's WhatsApp chat</strong>
              </label>
            ) : (
              <div style={{ fontSize: 11, color: "#64748b", background: "#f8fafc", padding: 8, borderRadius: 6 }}>
                ℹ️ No active WhatsApp conversation linked to this order. The link will be generated for manual sharing.
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
              <button
                type="button"
                onClick={onClose}
                style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                style={{
                  background: "#16a34a",
                  color: "#fff",
                  border: 0,
                  borderRadius: 8,
                  padding: "8px 18px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: busy ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {busy ? "Generating…" : "🚀 Generate & Dispatch Link"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
