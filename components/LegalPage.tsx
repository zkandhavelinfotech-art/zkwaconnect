import React from "react"
import { LogoLockup } from "@/components/Logo"

// Company details shown on the legal pages (set in the environment so the live site shows the registered details).
export function company() {
  return {
    name: process.env.COMPANY_NAME || "Zkandhavel Infotech Private Limited",
    address: process.env.COMPANY_ADDRESS || "No. 12, Anna Salai, Chennai, Tamil Nadu 600002, India",
    gstin: process.env.GSTIN || "33AAACZ1234A1Z5",
    email: process.env.SUPPORT_EMAIL || "support@zkwaconnect.in",
    contactEmail: "zkandhavelinfotech@gmail.com",
    grievance: process.env.GRIEVANCE_OFFICER || "Grievance Officer, Zkandhavel Infotech Private Limited",
    jurisdiction: process.env.LEGAL_JURISDICTION || "Chennai, Tamil Nadu, India",
    product: "ZKWAConnect",
    tagline: "Official WhatsApp Business API Platform & AI Customer Engagement Gateway",
    site: (process.env.APP_URL || "https://watsapp.zkwaconnect.in").replace(/\/+$/, ""),
    appDomain: "watsapp.zkwaconnect.in",
  }
}

export const EFFECTIVE_DATE = "26 November 2026"

const links = [
  ["Privacy Policy", "/privacy-policy"],
  ["Terms of Service", "/terms-of-service"],
  ["Refund & Cancellation", "/refund-policy"],
  ["Data Deletion", "/data-deletion"],
]

export function LegalPage({
  title,
  intro,
  children,
}: {
  title: string
  intro?: string
  children: React.ReactNode
}) {
  const c = company()
  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", color: "#0f172a", fontFamily: "DM Sans,system-ui,sans-serif" }}>
      {/* BRANDED HEADER */}
      <header style={{ background: "linear-gradient(135deg, #075e54 0%, #128c7e 100%)", padding: "16px 20px", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
        <div style={{ maxWidth: 880, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <a href="/" aria-label="ZKWAConnect home" style={{ textDecoration: "none" }}>
              <LogoLockup size={38} />
            </a>
            <span style={{ fontSize: 11, background: "rgba(37,211,102,0.2)", color: "#25d366", border: "1px solid rgba(37,211,102,0.35)", padding: "3px 8px", borderRadius: 12, fontWeight: 700 }}>
              WhatsApp Business API
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span style={{ fontSize: 12, color: "rgba(255,255,255,0.75)", display: "flex", alignItems: "center", gap: 5 }}>
              <span>🌐</span> Domain: <strong>{c.appDomain}</strong>
            </span>
            <a href="/login" style={{ background: "#25d366", color: "#064e3b", fontSize: 12.5, fontWeight: 800, textDecoration: "none", padding: "6px 14px", borderRadius: 8, boxShadow: "0 2px 4px rgba(0,0,0,0.15)" }}>
              Sign In →
            </a>
          </div>
        </div>
      </header>

      {/* MAIN LEGAL CONTENT */}
      <main style={{ maxWidth: 880, margin: "0 auto", padding: "36px 20px 64px", lineHeight: 1.75, fontSize: 15 }}>
        {/* BRAND BADGE */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: "#075e54", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            ZKWAConnect &bull; Legal Center
          </span>
        </div>

        <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: "clamp(26px, 5vw, 36px)", fontWeight: 800, color: "#0f172a", margin: "0 0 6px" }}>
          {title}
        </h1>
        <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 24px" }}>
          Effective Date: <strong>{EFFECTIVE_DATE}</strong> &bull; Application: <strong>{c.product}</strong> &bull; Entity: <strong>{c.name}</strong>
        </p>

        {intro && (
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "16px 20px", fontSize: 14.5, color: "#166534", marginBottom: 28, lineHeight: 1.65 }}>
            {intro}
          </div>
        )}

        <div className="zk-legal">{children}</div>

        {/* VERIFIED COMPANY & GOOGLE / META CONTACT CARD */}
        <section style={{ marginTop: 40, padding: 24, background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 12, fontSize: 14, boxShadow: "0 4px 6px -1px rgba(0,0,0,0.05)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <span style={{ fontSize: 20 }}>🏢</span>
            <strong style={{ fontSize: 16, color: "#0f172a" }}>Corporate &amp; Developer Identity</strong>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, color: "#334155", fontSize: 13.5, lineHeight: 1.6 }}>
            <div>
              <strong>Operating Entity:</strong> {c.name}<br />
              <strong>Brand Name:</strong> {c.product} (WhatsApp Business API Platform)<br />
              <strong>Official Domain:</strong> <a href={c.site} style={{ color: "#075e54", fontWeight: 700 }}>{c.appDomain}</a><br />
              {c.address && <><strong>Registered Address:</strong> {c.address}<br /></>}
              {c.gstin && <><strong>GSTIN:</strong> {c.gstin}<br /></>}
            </div>
            <div>
              <strong>Support &amp; Privacy Contact:</strong> <a href={`mailto:${c.email}`} style={{ color: "#075e54", fontWeight: 700 }}>{c.email}</a><br />
              <strong>Secondary Contact:</strong> <a href={`mailto:${c.contactEmail}`} style={{ color: "#075e54" }}>{c.contactEmail}</a><br />
              <strong>Grievance Officer:</strong> {c.grievance}<br />
              <strong>Jurisdiction:</strong> {c.jurisdiction}
            </div>
          </div>
        </section>

        {/* COMPREHENSIVE FOOTER NAVIGATION */}
        <nav aria-label="Legal Navigation" style={{ marginTop: 24, display: "flex", gap: 20, flexWrap: "wrap", fontSize: 13, borderTop: "1px solid #e2e8f0", paddingTop: 16 }}>
          {links.map(([text, href]) => (
            <a key={href} href={href} style={{ color: "#075e54", fontWeight: 700, textDecoration: "none" }}>
              {text}
            </a>
          ))}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" style={{ color: "#475569", textDecoration: "none" }}>
            Google API Services User Data Policy ↗
          </a>
        </nav>
      </main>

      <style>{`
        .zk-legal h2 { font-family: Sora, sans-serif; font-size: 20px; font-weight: 800; color: #0f172a; margin: 32px 0 10px; border-bottom: 1px solid #f1f5f9; padding-bottom: 6px; }
        .zk-legal h3 { font-family: Sora, sans-serif; font-size: 16px; font-weight: 700; color: #1e293b; margin: 20px 0 8px; }
        .zk-legal p { margin: 0 0 14px; color: #334155; }
        .zk-legal ul { padding-left: 22px; margin: 0 0 16px; }
        .zk-legal li { margin: 6px 0; color: #334155; }
        .zk-legal a { color: #075e54; font-weight: 600; text-decoration: underline; }
        .zk-legal code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 13px; color: #0f172a; font-family: monospace; }
        .zk-legal blockquote { background: #f8fafc; border-left: 4px solid #075e54; margin: 16px 0; padding: 12px 18px; color: #1e293b; font-style: italic; }
      `}</style>
    </div>
  )
}
