"use client"
import { useEffect, useState } from "react"
import Link from "next/link"

type PhoneNumber = { id: string; phoneNumberId: string; phoneNumber: string; displayName: string | null }
type QrCampaign = {
  id: string
  name: string
  phoneNumber: string
  phoneNumberId?: string
  prefilledText: string
  utmSource: string
  utmMedium: string
  utmCampaign: string
  utmContent?: string
  brandColor: string
  bgColor: string
  withLogo: boolean
  scansCount: number
  lastScannedAt?: string | null
  createdAt: string
  targetUrl: string
  shortUrl: string
}

const PRESET_COLORS = [
  { name: "WhatsApp Green", color: "#075e54" },
  { name: "Smeram Forest", color: "#183633" },
  { name: "Midnight Slate", color: "#0f172a" },
  { name: "Ayurvedic Amber", color: "#d97706" },
  { name: "Royal Blue", color: "#1d4ed8" },
  { name: "Crimson Red", color: "#b91c1c" },
]

const card: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: 24,
  boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
}
const input: React.CSSProperties = {
  boxSizing: "border-box",
  border: "1px solid #cbd5e1",
  borderRadius: 6,
  padding: "9px 12px",
  fontSize: 13,
  color: "#0f172a",
  background: "#fff",
  width: "100%",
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

export default function QrGeneratorPage() {
  const [phoneNumbers, setPhoneNumbers] = useState<PhoneNumber[]>([])
  const [campaigns, setCampaigns] = useState<QrCampaign[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  // Form State
  const [name, setName] = useState("Smeram Scalp Oil Box Packaging")
  const [phoneNumber, setPhoneNumber] = useState("")
  const [prefilledText, setPrefilledText] = useState("Hi Smeram, I scanned the product packaging QR! I'd like to consult with an Ayurvedic specialist.")
  const [utmSource, setUtmSource] = useState("packaging")
  const [utmMedium, setUtmMedium] = useState("offline_print")
  const [utmCampaign, setUtmCampaign] = useState("scalp_oil_launch")
  const [utmContent, setUtmContent] = useState("box_rear_panel")
  const [brandColor, setBrandColor] = useState("#075e54")
  const [withLogo, setWithLogo] = useState(true)

  // Generated Result
  const [currentPng, setCurrentPng] = useState<string>("")
  const [currentSvg, setCurrentSvg] = useState<string>("")
  const [currentShortUrl, setCurrentShortUrl] = useState<string>("")
  const [currentTargetUrl, setCurrentTargetUrl] = useState<string>("")

  async function load() {
    setLoading(true)
    try {
      const res = await fetch("/api/qr")
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load")
      setPhoneNumbers(data.phoneNumbers || [])
      setCampaigns(data.campaigns || [])
      if (data.phoneNumbers?.length > 0 && !phoneNumber) {
        setPhoneNumber(data.phoneNumbers[0].phoneNumber)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load data.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Auto-generate preview on first load once phone numbers are loaded
  useEffect(() => {
    if (phoneNumbers.length > 0 && !currentPng) {
      handleGenerate()
    }
  }, [phoneNumbers])

  async function handleGenerate(e?: React.FormEvent) {
    if (e) e.preventDefault()
    const targetPhone = phoneNumber || (phoneNumbers[0]?.phoneNumber ?? "919999999999")
    setGenerating(true)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "Branded WhatsApp QR",
          phoneNumber: targetPhone,
          prefilledText,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          brandColor,
          withLogo,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Generation failed.")
      setCurrentPng(data.pngDataUrl)
      setCurrentSvg(data.svgVector)
      setCurrentShortUrl(data.campaign.shortUrl)
      setCurrentTargetUrl(data.campaign.targetUrl)
      setCampaigns(data.campaigns || [])
      setNotice("Branded QR code created and campaign saved!")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate QR.")
    } finally {
      setGenerating(false)
    }
  }

  async function handleDelete(campaignId: string) {
    if (!window.confirm("Are you sure you want to delete this QR campaign?")) return
    try {
      const res = await fetch("/api/qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", campaignId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Delete failed.")
      setCampaigns(data.campaigns || [])
      setNotice("QR Campaign deleted.")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete.")
    }
  }

  function downloadPng() {
    if (!currentPng) return
    const a = document.createElement("a")
    a.href = currentPng
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]/g, "_")}_qr_300dpi.png`
    a.click()
  }

  function downloadSvg() {
    if (!currentSvg) return
    const blob = new Blob([currentSvg], { type: "image/svg+xml" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]/g, "_")}_vector.svg`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto", paddingBottom: 50 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div>
          <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 24, fontWeight: 700, color: "#0f172a", margin: "0 0 6px" }}>
            📱 Branded WhatsApp QR Code Generator
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
            Generate high-resolution PNG &amp; vector SVG QR codes for physical product packaging, retail counter displays, or print flyers with campaign attribution &amp; scan analytics.
          </p>
        </div>
        <Link
          href="/app/campaigns"
          style={{ fontSize: 13, color: "#075e54", fontWeight: 700, textDecoration: "none" }}
        >
          ← Campaigns Hub
        </Link>
      </div>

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

      {/* Main 2-Column Studio */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 380px", gap: 24, alignItems: "start", marginBottom: 32 }}>
        {/* Left: Designer Controls */}
        <section style={card}>
          <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, fontWeight: 700, color: "#0f172a", margin: "0 0 16px" }}>
            🛠️ QR Configuration &amp; Campaign Attribution
          </h2>

          <form onSubmit={handleGenerate}>
            {/* 1. Campaign Name */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                Campaign / Packaging Name
              </label>
              <input
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Scalp Oil Box Packaging Back Panel"
                style={input}
              />
            </div>

            {/* 2. Target WhatsApp Phone */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                Destination WhatsApp Number
              </label>
              {phoneNumbers.length > 0 ? (
                <select
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  style={{ ...input, fontWeight: 600 }}
                >
                  {phoneNumbers.map(p => (
                    <option key={p.id} value={p.phoneNumber}>
                      📱 {p.displayName || p.phoneNumber} (+{p.phoneNumber})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  placeholder="e.g. 919876543210"
                  style={input}
                />
              )}
            </div>

            {/* 3. Pre-filled Message */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                Pre-filled Customer Message (Appears in customer chat on scan)
              </label>
              <textarea
                rows={3}
                value={prefilledText}
                onChange={e => setPrefilledText(e.target.value)}
                placeholder="Hi Smeram, I scanned the QR code on the packaging..."
                style={{ ...input, fontFamily: "inherit", resize: "vertical" }}
              />
            </div>

            {/* 4. UTM Attribution Tags */}
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, marginBottom: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
                🏷️ Offline Attribution Tags (UTM Parameters)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
                    UTM Source
                  </label>
                  <input
                    value={utmSource}
                    onChange={e => setUtmSource(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                    placeholder="e.g. packaging, retail_store"
                    style={{ ...input, padding: "6px 10px", fontSize: 12 }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
                    UTM Medium
                  </label>
                  <input
                    value={utmMedium}
                    onChange={e => setUtmMedium(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                    placeholder="e.g. offline, print, flyer"
                    style={{ ...input, padding: "6px 10px", fontSize: 12 }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
                    UTM Campaign
                  </label>
                  <input
                    value={utmCampaign}
                    onChange={e => setUtmCampaign(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                    placeholder="e.g. scalp_oil_launch"
                    style={{ ...input, padding: "6px 10px", fontSize: 12 }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 3 }}>
                    UTM Content (Location on print)
                  </label>
                  <input
                    value={utmContent}
                    onChange={e => setUtmContent(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))}
                    placeholder="e.g. box_back, counter_stand"
                    style={{ ...input, padding: "6px 10px", fontSize: 12 }}
                  />
                </div>
              </div>
            </div>

            {/* 5. Brand Color & Styling */}
            <div style={{ marginBottom: 18 }}>
              <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                QR Brand Color
              </label>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                {PRESET_COLORS.map(c => (
                  <button
                    key={c.color}
                    type="button"
                    onClick={() => setBrandColor(c.color)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      border: brandColor === c.color ? "2px solid #0f172a" : "1px solid #cbd5e1",
                      borderRadius: 20,
                      padding: "4px 10px",
                      background: "#fff",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    <span style={{ width: 12, height: 12, borderRadius: "50%", background: c.color }} />
                    {c.name}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <input
                  type="color"
                  value={brandColor}
                  onChange={e => setBrandColor(e.target.value)}
                  style={{ width: 36, height: 32, padding: 0, border: "1px solid #cbd5e1", borderRadius: 4, cursor: "pointer" }}
                />
                <input
                  value={brandColor}
                  onChange={e => setBrandColor(e.target.value)}
                  style={{ ...input, width: 120, fontFamily: "monospace", fontSize: 12 }}
                />
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#334155", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={withLogo}
                    onChange={e => setWithLogo(e.target.checked)}
                  />
                  Embed Center WhatsApp Logo
                </label>
              </div>
            </div>

            <button type="submit" disabled={generating} style={{ ...primaryBtn, width: "100%", padding: "12px", fontSize: 14 }}>
              {generating ? "Generating High-Res Vector & PNG…" : "⚡ Generate & Save Branded QR Code"}
            </button>
          </form>
        </section>

        {/* Right: Live Packaging & Vector Preview Card */}
        <section style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 12 }}>
            Print &amp; Packaging Preview
          </div>

          <div
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: 16,
              padding: 18,
              boxShadow: "0 10px 15px -3px rgba(0,0,0,0.08)",
              position: "relative",
              width: 240,
              height: 240,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {currentPng ? (
              <img
                src={currentPng}
                alt="Branded WhatsApp QR Code"
                style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 8 }}
              />
            ) : (
              <div style={{ color: "#94a3b8", fontSize: 13 }}>Click Generate to preview…</div>
            )}

            {/* Embedded Logo in Center */}
            {withLogo && currentPng && (
              <div
                style={{
                  position: "absolute",
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  background: "#fff",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <span style={{ fontSize: 24 }}>💬</span>
              </div>
            )}
          </div>

          <div style={{ marginTop: 14, fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
            {name || "Packaging QR"}
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
            Attribution: <code style={{ color: "#075e54" }}>{utmSource} / {utmMedium}</code>
          </div>

          {/* Action Buttons */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, width: "100%", marginTop: 18 }}>
            <button
              type="button"
              onClick={downloadPng}
              disabled={!currentPng}
              style={{
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                borderRadius: 6,
                padding: "8px 10px",
                fontSize: 12,
                fontWeight: 700,
                color: "#0f172a",
                cursor: "pointer",
              }}
            >
              📥 PNG (300 DPI)
            </button>
            <button
              type="button"
              onClick={downloadSvg}
              disabled={!currentSvg}
              style={{
                border: "1px solid #075e54",
                background: "#f0faf6",
                borderRadius: 6,
                padding: "8px 10px",
                fontSize: 12,
                fontWeight: 700,
                color: "#075e54",
                cursor: "pointer",
              }}
            >
              📐 Vector SVG
            </button>
          </div>

          {currentShortUrl && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(currentShortUrl)
                setNotice("Copied tracked WhatsApp QR redirect link to clipboard!")
              }}
              style={{
                border: 0,
                background: "none",
                color: "#075e54",
                fontSize: 11,
                fontWeight: 700,
                marginTop: 10,
                cursor: "pointer",
                textDecoration: "underline",
              }}
            >
              📋 Copy Direct QR Redirect Link
            </button>
          )}
        </section>
      </div>

      {/* Catalog Table: Saved Physical QR Campaigns */}
      <section style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, fontWeight: 700, color: "#0f172a", margin: 0 }}>
              📦 Registered Packaging &amp; Offline QR Campaigns ({campaigns.length})
            </h2>
            <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
              Every scan from physical product packaging or retail store displays is logged with real-time conversion metrics.
            </p>
          </div>
        </div>

        {campaigns.length === 0 ? (
          <div style={{ padding: 24, textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
            No packaging QR campaigns created yet. Use the designer above to generate your first QR code.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", textAlign: "left", color: "#475569" }}>
                  <th style={{ padding: "10px 12px" }}>Campaign Name</th>
                  <th style={{ padding: "10px 12px" }}>Destination Number</th>
                  <th style={{ padding: "10px 12px" }}>UTM Source / Medium</th>
                  <th style={{ padding: "10px 12px" }}>Scans</th>
                  <th style={{ padding: "10px 12px" }}>Created</th>
                  <th style={{ padding: "10px 12px", textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map(c => (
                  <tr key={c.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                    <td style={{ padding: "10px 12px", fontWeight: 700, color: "#0f172a" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ width: 10, height: 10, borderRadius: "50%", background: c.brandColor || "#075e54" }} />
                        {c.name}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px", color: "#334155" }}>
                      +{c.phoneNumber}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <span style={{ background: "#f1f5f9", padding: "2px 6px", borderRadius: 4, color: "#475569", fontWeight: 600 }}>
                        {c.utmSource}
                      </span>{" "}
                      / <span style={{ color: "#64748b" }}>{c.utmMedium}</span>
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <span
                        style={{
                          background: c.scansCount > 0 ? "#dcfce7" : "#f1f5f9",
                          color: c.scansCount > 0 ? "#166534" : "#64748b",
                          padding: "3px 8px",
                          borderRadius: 12,
                          fontWeight: 700,
                        }}
                      >
                        {c.scansCount || 0} scans
                      </span>
                    </td>
                    <td style={{ padding: "10px 12px", color: "#64748b" }}>
                      {new Date(c.createdAt).toLocaleDateString()}
                    </td>
                    <td style={{ padding: "10px 12px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setName(c.name)
                            setPhoneNumber(c.phoneNumber)
                            setPrefilledText(c.prefilledText)
                            setUtmSource(c.utmSource)
                            setUtmMedium(c.utmMedium)
                            setUtmCampaign(c.utmCampaign)
                            setUtmContent(c.utmContent || "")
                            setBrandColor(c.brandColor || "#075e54")
                            setWithLogo(c.withLogo)
                            window.scrollTo({ top: 0, behavior: "smooth" })
                          }}
                          style={{ border: 0, background: "none", color: "#075e54", fontWeight: 700, cursor: "pointer", fontSize: 11 }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c.id)}
                          style={{ border: 0, background: "none", color: "#b91c1c", fontWeight: 700, cursor: "pointer", fontSize: 11 }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
