"use client"

import { useEffect, useState } from "react"

type Product = { id: string; retailer_id: string; name: string; price?: string; image_url?: string; description?: string }

// Inbox: pick catalog products (or the whole catalog) and send them as interactive WhatsApp product cards.
export function ProductPicker({
  conversationId,
  onSent,
  onClose,
}: {
  conversationId: string
  onSent: () => void
  onClose: () => void
}) {
  const [q, setQ] = useState("")
  const [products, setProducts] = useState<Product[] | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [header, setHeader] = useState("Recommended Products")
  const [body, setBody] = useState("Tap to view product details, select quantity, and add to your cart 🛒")
  const [footer, setFooter] = useState("ZKCommerce Official")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [showPreview, setShowPreview] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      fetch(`/api/commerce/products?q=${encodeURIComponent(q)}`)
        .then(response => response.json())
        .then(result => {
          if (result.error) {
            setError(result.error)
            setProducts([])
          } else {
            setError("")
            setProducts(result.products)
          }
        })
        .catch(() => {
          setError("Failed to load catalog products.")
          setProducts([])
        })
    }, 300)
    return () => clearTimeout(timer)
  }, [q])

  async function send(kind: "products" | "catalog") {
    setBusy(true)
    setError("")
    try {
      const response = await fetch("/api/commerce/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          kind,
          retailerIds: kind === "products" ? selected : selected.slice(0, 1),
          header: selected.length > 1 ? header : undefined,
          body,
          footer,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Could not send.")
      onSent()
    } catch (reason: any) {
      setError(reason instanceof Error ? reason.message : "Could not send.")
    } finally {
      setBusy(false)
    }
  }

  const selectedProducts = (products || []).filter(p => selected.includes(p.retailer_id))
  const isSpm = selected.length === 1
  const isMpm = selected.length > 1

  const field: React.CSSProperties = {
    border: "1px solid #cbd5e1",
    borderRadius: 6,
    padding: "7px 10px",
    fontSize: 12,
    boxSizing: "border-box",
    width: "100%",
  }

  return (
    <div style={{ border: "1.5px solid #bbf7d0", borderRadius: 12, padding: 14, marginBottom: 10, background: "#ffffff", boxShadow: "0 4px 16px rgba(0,0,0,0.06)" }}>
      {/* HEADER & CONTROLS */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 16 }}>🛍️</span>
          <strong style={{ fontSize: 13, color: "#0f172a" }}>WhatsApp Interactive Product Cards (ZKCommerce)</strong>
          {isSpm && (
            <span style={{ fontSize: 10, fontWeight: 800, background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: 10 }}>
              Single-Product Message (SPM)
            </span>
          )}
          {isMpm && (
            <span style={{ fontSize: 10, fontWeight: 800, background: "#eff6ff", color: "#1d4ed8", padding: "2px 8px", borderRadius: 10 }}>
              Multi-Product List (MPM · {selected.length} items)
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={() => setShowPreview(prev => !prev)}
            style={{ border: "1px solid #cbd5e1", borderRadius: 6, background: showPreview ? "#f1f5f9" : "#fff", padding: "4px 10px", fontSize: 11, cursor: "pointer", fontWeight: 700, color: "#334155" }}
          >
            {showPreview ? "Hide Preview" : "👁️ Live Card Preview"}
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{ border: "1px solid #e2e8f0", borderRadius: 6, background: "#fff", padding: "4px 8px", fontSize: 11, cursor: "pointer", color: "#64748b" }}
          >
            ✕
          </button>
        </div>
      </div>

      {/* SEARCH INPUT */}
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        <input
          autoFocus
          value={q}
          onChange={event => setQ(event.target.value)}
          placeholder="🔍 Search products by name, SKU, or category…"
          style={field}
        />
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => setSelected([])}
            style={{ border: "1px solid #cbd5e1", borderRadius: 6, background: "#f8fafc", padding: "6px 10px", fontSize: 11, cursor: "pointer", whiteSpace: "nowrap" }}
          >
            Clear ({selected.length})
          </button>
        )}
      </div>

      {error && (
        <div role="alert" style={{ fontSize: 12, color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", padding: "8px 10px", borderRadius: 6, marginBottom: 8 }}>
          ⚠️ {error}
        </div>
      )}

      {/* PRODUCT GRID */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8, maxHeight: 190, overflowY: "auto", padding: "2px 0" }}>
        {(products || []).map(product => {
          const on = selected.includes(product.retailer_id)
          return (
            <button
              key={product.id}
              type="button"
              onClick={() =>
                setSelected(current =>
                  on
                    ? current.filter(id => id !== product.retailer_id)
                    : current.length >= 30
                    ? current
                    : [...current, product.retailer_id]
                )
              }
              aria-pressed={on}
              style={{
                border: `2px solid ${on ? "#16a34a" : "#e2e8f0"}`,
                borderRadius: 8,
                padding: 0,
                background: on ? "#f0fdf4" : "#ffffff",
                cursor: "pointer",
                textAlign: "left",
                overflow: "hidden",
                boxShadow: on ? "0 2px 8px rgba(22,163,74,0.15)" : "none",
                transition: "all 0.15s ease",
              }}
            >
              {product.image_url ? (
                <img src={product.image_url} alt="" style={{ width: "100%", height: 75, objectFit: "cover", display: "block" }} />
              ) : (
                <div style={{ height: 75, background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>
                  📦
                </div>
              )}
              <div style={{ padding: "6px 8px", fontSize: 11 }}>
                <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: on ? "#166534" : "#0f172a" }}>
                  {on ? "✓ " : ""}
                  {product.name}
                </div>
                <div style={{ color: "#075e54", fontWeight: 700, marginTop: 2 }}>{product.price || "₹0.00"}</div>
                <div style={{ fontSize: 9, color: "#64748b" }}>SKU: {product.retailer_id}</div>
              </div>
            </button>
          )
        })}
        {products && !products.length && !error && (
          <div style={{ gridColumn: "1 / -1", padding: "20px 0", textAlign: "center", fontSize: 12, color: "#94a3b8" }}>
            No products found matching your search. Add products in Commerce &rarr; Catalog.
          </div>
        )}
        {!products && !error && (
          <div style={{ gridColumn: "1 / -1", padding: "20px 0", textAlign: "center", fontSize: 12, color: "#94a3b8" }}>
            Loading products from Meta Commerce Manager…
          </div>
        )}
      </div>

      {/* SPM & MPM LIVE CARD PREVIEW */}
      {showPreview && selected.length > 0 && (
        <div style={{ marginTop: 12, background: "#f8fafc", border: "1px dashed #cbd5e1", borderRadius: 10, padding: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#475569", marginBottom: 6, textTransform: "uppercase" }}>
            Interactive Message Mockup (Customer View)
          </div>

          {/* SINGLE PRODUCT CARD MOCKUP */}
          {isSpm && selectedProducts[0] && (
            <div style={{ maxWidth: 280, background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden", boxShadow: "0 2px 10px rgba(0,0,0,0.06)" }}>
              {selectedProducts[0].image_url ? (
                <img src={selectedProducts[0].image_url} alt="" style={{ width: "100%", height: 140, objectFit: "cover" }} />
              ) : (
                <div style={{ height: 120, background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32 }}>🛍️</div>
              )}
              <div style={{ padding: 12 }}>
                <strong style={{ fontSize: 13, color: "#0f172a", display: "block" }}>{selectedProducts[0].name}</strong>
                <div style={{ fontSize: 13, color: "#16a34a", fontWeight: 800, marginTop: 2 }}>{selectedProducts[0].price || "₹0.00"}</div>
                <p style={{ fontSize: 11, color: "#64748b", margin: "6px 0 10px", lineHeight: 1.4 }}>{body}</p>
                <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 6, padding: "7px 0", textAlign: "center", fontSize: 11, fontWeight: 800, color: "#166534" }}>
                  View item 🛒
                </div>
              </div>
            </div>
          )}

          {/* MULTI PRODUCT LIST MOCKUP */}
          {isMpm && (
            <div style={{ maxWidth: 300, background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14, boxShadow: "0 2px 10px rgba(0,0,0,0.06)" }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>{header}</div>
              <p style={{ fontSize: 11, color: "#64748b", margin: "4px 0 10px", lineHeight: 1.4 }}>{body}</p>
              <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
                {selectedProducts.slice(0, 3).map(p => (
                  <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, background: "#f8fafc", padding: "4px 8px", borderRadius: 6 }}>
                    <span>📦</span>
                    <span style={{ flex: 1, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
                    <span style={{ fontWeight: 700, color: "#16a34a" }}>{p.price}</span>
                  </div>
                ))}
                {selectedProducts.length > 3 && (
                  <div style={{ fontSize: 10, color: "#94a3b8", textAlign: "center" }}>
                    +{selectedProducts.length - 3} more product items
                  </div>
                )}
              </div>
              <div style={{ background: "#075e54", borderRadius: 6, padding: "7px 0", textAlign: "center", fontSize: 11, fontWeight: 800, color: "#ffffff" }}>
                View items ({selected.length}) 🛍️
              </div>
            </div>
          )}
        </div>
      )}

      {/* CUSTOMIZATION FIELDS */}
      {selected.length > 1 && (
        <input
          value={header}
          maxLength={60}
          onChange={event => setHeader(event.target.value)}
          placeholder="List Header (e.g. Featured Collection, New Arrivals)"
          style={{ ...field, marginTop: 8 }}
        />
      )}
      <input
        value={body}
        maxLength={1024}
        onChange={event => setBody(event.target.value)}
        placeholder="Body Message (e.g. Tap to view item details and order directly)"
        style={{ ...field, marginTop: 6 }}
      />
      <input
        value={footer}
        maxLength={60}
        onChange={event => setFooter(event.target.value)}
        placeholder="Footer Text (optional)"
        style={{ ...field, marginTop: 6 }}
      />

      {/* DISPATCH ACTIONS */}
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={busy || !selected.length}
            onClick={() => send("products")}
            style={{
              border: 0,
              borderRadius: 8,
              padding: "8px 16px",
              background: "#16a34a",
              color: "#fff",
              fontSize: 12,
              fontWeight: 800,
              cursor: selected.length ? "pointer" : "not-allowed",
              opacity: selected.length ? 1 : 0.5,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {busy
              ? "Sending…"
              : isSpm
              ? "🚀 Send Single Product Card (SPM)"
              : `🚀 Send Multi-Product Card (${selected.length} Items)`}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => send("catalog")}
            style={{
              border: "1.5px solid #075e54",
              borderRadius: 8,
              padding: "8px 14px",
              background: "#fff",
              color: "#075e54",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            🛍️ Send Full Catalog Card
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{ border: 0, background: "transparent", color: "#64748b", fontSize: 12, cursor: "pointer", padding: "6px 10px" }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
