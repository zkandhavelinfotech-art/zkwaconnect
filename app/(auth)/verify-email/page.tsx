"use client"

import { useSearchParams } from "next/navigation"
import { Suspense, useState } from "react"

export default function VerifyEmailPage() {
  return <Suspense fallback={<main style={{ minHeight: "100vh", background: "#063c36" }} />}><VerifyEmailContent /></Suspense>
}

function VerifyEmailContent() {
  const params = useSearchParams()
  const error = params.get("error")
  const email = params.get("email")
  const [notice, setNotice] = useState("")
  const [loading, setLoading] = useState(false)
  async function resend() {
    if (!email) return
    setLoading(true); setNotice("")
    const response = await fetch("/api/auth/resend-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) })
    const body = await response.json(); setNotice(body.message || body.error || "Request completed."); setLoading(false)
  }
  return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20, background: "#063c36", fontFamily: "DM Sans,sans-serif" }}>
    <section style={{ width: "100%", maxWidth: 480, background: "#fff", borderRadius: 18, padding: 32, textAlign: "center" }}>
      <div style={{ fontSize: 42 }}>{error ? "⚠️" : "✉️"}</div>
      <h1 style={{ fontFamily: "Sora,sans-serif", color: "#0f172a" }}>{error ? "Verification link unavailable" : "Verify the owner email"}</h1>
      <p style={{ color: "#64748b", lineHeight: 1.6 }}>{error === "expired" ? "This verification link expired. Contact support to issue a new link." : error ? "This verification link is invalid." : <>We sent a 24-hour verification link to <strong>{email || "your email address"}</strong>. Open it to activate the owner login and continue WABA onboarding.</>}</p>
      {email && <button onClick={resend} disabled={loading} style={{ border: 0, borderRadius: 8, background: "#075e54", color: "#fff", padding: "10px 16px", fontWeight: 800 }}>{loading ? "Sending…" : "Resend verification email"}</button>}
      {notice && <p style={{ fontSize: 12, color: "#475569" }}>{notice}</p>}
      <a href="/login" style={{ display: "inline-block", marginTop: 12, color: "#075e54", fontWeight: 800 }}>Return to sign in →</a>
    </section>
  </main>
}
