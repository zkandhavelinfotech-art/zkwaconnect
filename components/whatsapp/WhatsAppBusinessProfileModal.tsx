"use client"

import { useEffect, useState } from "react"

type ProfileData = {
  about?: string
  address?: string
  description?: string
  email?: string
  profile_picture_url?: string
  websites?: string[]
  vertical?: string
}

const VERTICAL_OPTIONS = [
  { value: "BEAUTY", label: "Beauty, Cosmetics & Personal Care" },
  { value: "RETAIL", label: "Retail & E-Commerce" },
  { value: "HEALTH", label: "Health & Wellness / Medical" },
  { value: "FOOD", label: "Food & Grocery" },
  { value: "EDUCATION", label: "Education & Learning" },
  { value: "PROF_SERVICES", label: "Professional Services" },
  { value: "ENTERTAINMENT", label: "Entertainment & Media" },
  { value: "TRAVEL", label: "Travel & Hospitality" },
  { value: "OTHER", label: "Other" },
]

export function WhatsAppBusinessProfileModal({
  phoneNumberId,
  displayName,
  onClose,
}: {
  phoneNumberId: string
  displayName?: string
  onClose: () => void
}) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  const [about, setAbout] = useState("")
  const [address, setAddress] = useState("")
  const [description, setDescription] = useState("")
  const [email, setEmail] = useState("")
  const [website1, setWebsite1] = useState("")
  const [website2, setWebsite2] = useState("")
  const [vertical, setVertical] = useState("BEAUTY")
  const [picUrl, setPicUrl] = useState("")
  const [profileLoaded, setProfileLoaded] = useState(false)

  useEffect(() => {
    setLoading(true)
    setProfileLoaded(false)
    fetch(`/api/whatsapp/accounts/${phoneNumberId}/profile`)
      .then(r => r.json())
      .then(data => {
        if (data.profile) {
          setProfileLoaded(true)
          const p: ProfileData = data.profile
          setAbout(p.about || "")
          setAddress(p.address || "")
          setDescription(p.description || "")
          setEmail(p.email || "")
          setWebsite1(p.websites?.[0] || "")
          setWebsite2(p.websites?.[1] || "")
          setVertical(p.vertical || "BEAUTY")
          setPicUrl(p.profile_picture_url || "")
        }
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [phoneNumberId])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError("")
    setSuccess("")
    try {
      const websites = [website1.trim(), website2.trim()].filter(Boolean)
      const res = await fetch(`/api/whatsapp/accounts/${phoneNumberId}/profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          about,
          address,
          description,
          email,
          websites,
          vertical,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to update profile.")
      setSuccess("✓ WhatsApp Business Profile saved and synchronized with Meta Cloud API!")
    } catch (e: any) {
      setError(e.message || "Failed to save profile.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: 16,
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 14,
          width: "100%",
          maxWidth: 620,
          maxHeight: "92vh",
          overflowY: "auto",
          boxShadow: "0 20px 40px rgba(0,0,0,0.2)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "18px 22px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "linear-gradient(to right, #f8fafc, #f1f5f9)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 24 }}>🏢</span>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#0f172a" }}>
                WhatsApp Business Profile Editor
              </h2>
              <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
                Direct Meta Cloud API live profile for {displayName || "Business"} ({phoneNumberId})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "none",
              border: 0,
              fontSize: 20,
              color: "#94a3b8",
              cursor: "pointer",
              padding: 4,
            }}
          >
            ✕
          </button>
        </div>

        {/* Content */}
        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: "#64748b", fontSize: 13 }}>
            Loading WhatsApp Business Profile from Meta…
          </div>
        ) : (
          <form onSubmit={handleSave} style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
            {error && (
              <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", borderRadius: 8, padding: "10px 14px", fontSize: 12 }}>
                {error}
              </div>
            )}
            {success && (
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#15803d", borderRadius: 8, padding: "10px 14px", fontSize: 12 }}>
                {success}
              </div>
            )}

            {/* Profile Picture & Name Badge */}
            <div style={{ display: "flex", alignItems: "center", gap: 14, background: "#f8fafc", padding: 12, borderRadius: 10, border: "1px solid #e2e8f0" }}>
              {picUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={picUrl}
                  alt="Profile"
                  style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover", border: "2px solid #059669" }}
                />
              ) : (
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#059669", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 700 }}>
                  {(displayName || "B")[0]}
                </div>
              )}
              <div>
                <strong style={{ fontSize: 14, color: "#0f172a" }}>{displayName || "Business profile"}</strong>
                <div style={{ fontSize: 11.5, color: "#64748b" }}>WhatsApp Business profile</div>
                <div style={{ fontSize: 10.5, color: profileLoaded ? "#059669" : "#64748b", marginTop: 2 }}>{profileLoaded ? "Profile loaded for this number" : "No profile data confirmed"}</div>
              </div>
            </div>

            {/* About (Status text) */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>About / Status Text</label>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>{about.length}/139 chars</span>
              </div>
              <input
                type="text"
                maxLength={139}
                value={about}
                onChange={e => setAbout(e.target.value)}
                placeholder="e.g. Customer support and business updates"
                style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
              />
            </div>

            {/* Business Description */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Business Description</label>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>{description.length}/512 chars</span>
              </div>
              <textarea
                rows={3}
                maxLength={512}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Describe your business and the services customers can get on WhatsApp..."
                style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5, resize: "vertical" }}
              />
            </div>

            {/* Vertical & Email in 2 columns */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 4 }}>
                  Business Category
                </label>
                <select
                  value={vertical}
                  onChange={e => setVertical(e.target.value)}
                  style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5, background: "#fff" }}
                >
                  {VERTICAL_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 4 }}>
                  Support Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="support@example.com"
                  style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                />
              </div>
            </div>

            {/* Physical Address */}
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 4 }}>
                Business Address
              </label>
              <input
                type="text"
                maxLength={256}
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Business name, city, country"
                style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
              />
            </div>

            {/* Websites (up to 2) */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 4 }}>
                  Website 1
                </label>
                <input
                  type="url"
                  value={website1}
                  onChange={e => setWebsite1(e.target.value)}
                  placeholder="https://example.com"
                  style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 4 }}>
                  Website 2 (Store / Catalog)
                </label>
                <input
                  type="url"
                  value={website2}
                  onChange={e => setWebsite2(e.target.value)}
                  placeholder="https://example.com/catalog"
                  style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                />
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, paddingTop: 14, borderTop: "1px solid #e2e8f0" }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: "8px 16px",
                  borderRadius: 6,
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                  color: "#475569",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{
                  padding: "8px 20px",
                  borderRadius: 6,
                  border: 0,
                  background: saving ? "#94a3b8" : "#054640",
                  color: "#fff",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: saving ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {saving ? "Syncing with Meta…" : "💾 Save & Sync Profile to Meta"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
