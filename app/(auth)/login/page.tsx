"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { BrandMark, brandBackground, useBrand } from "@/components/brand/BrandMark"

const EMAIL_KEY = "zk-login-email"
const SHOW_DEMO_LOGIN = process.env.NEXT_PUBLIC_DEMO_LOGIN === "on"
const field: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", marginTop: 6, border: "1.5px solid #e2e8f0", borderRadius: 9, padding: "11px 12px", fontSize: 14 }

export default function LoginPage() {
  const router = useRouter()
  const brand = useBrand()
  const [form, setForm] = useState({ email: "", password: "" })
  const [totp, setTotp] = useState("")
  const [needTotp, setNeedTotp] = useState(false)
  const [remember, setRemember] = useState(true)
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem(EMAIL_KEY) || ""
      if (savedEmail) setForm(current => ({ ...current, email: savedEmail }))
      const queryError = new URLSearchParams(window.location.search).get("error")
      if (queryError) setError(queryError)
    } catch {}
  }, [])

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError("")
    try {
      const payload: Record<string, string> = { email: form.email.trim(), password: form.password }
      if (needTotp && totp) payload.totpCode = totp
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      const body = await response.json()
      if (response.status === 403 && body.require2FA) { setNeedTotp(true); setError(body.error); setLoading(false); return }
      if (!response.ok) throw new Error(body.error || "Login failed.")
      try { if (remember) localStorage.setItem(EMAIL_KEY, form.email.trim()); else localStorage.removeItem(EMAIL_KEY) } catch {}
      const from = new URLSearchParams(window.location.search).get("from")
      router.push(from?.startsWith("/") && !from.startsWith("//") ? from : body.redirect || "/app/dashboard")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Network error. Please try again."); setLoading(false) }
  }

  return <main style={{ minHeight: "100vh", background: brandBackground(brand), display: "grid", placeItems: "center", padding: 20, fontFamily: "DM Sans,sans-serif" }}>
    <div style={{ width: "100%", maxWidth: 420 }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}><div style={{ display: "inline-flex", background: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.2)", borderRadius: 16, padding: "12px 20px" }}><BrandMark brand={brand} /></div><p style={{ color: "rgba(255,255,255,.72)", fontSize: 13 }}>Secure customer workspace</p></div>
      <section style={{ background: "#fff", borderRadius: 20, padding: 32, boxShadow: "0 24px 64px rgba(0,0,0,.25)" }}>
        <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, color: "#0f172a", margin: "0 0 5px" }}>Client Portal sign in</h1>
        <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px" }}>Sign in with your verified owner account.</p>
        <a href="/api/auth/google/start?returnTo=/app/dashboard" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, border: "1.5px solid #cbd5e1", borderRadius: 10, padding: 11, color: "#1e293b", fontSize: 13, fontWeight: 800, textDecoration: "none" }}><GoogleIcon /> Sign in with Google</a>
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0", fontSize: 10, fontWeight: 800, color: "#94a3b8" }}><span style={{ height: 1, background: "#e2e8f0", flex: 1 }} />OR EMAIL<span style={{ height: 1, background: "#e2e8f0", flex: 1 }} /></div>
        {SHOW_DEMO_LOGIN && <button type="button" onClick={() => { setForm({ email: "demo@zkwaconnect.in", password: "demo1234" }); setError("") }}
          style={{ width: "100%", marginBottom: 14, border: "1px solid #bbf7d0", borderRadius: 9, padding: 10, background: "#f0fdf4", color: "#166534", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
          Fill demo credentials
        </button>}
        <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>Email<input autoFocus autoComplete="email" type="email" required value={form.email} onChange={e => setForm(current => ({ ...current, email: e.target.value }))} style={field} /></label>
          <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>Password<div style={{ position: "relative" }}><input autoComplete="current-password" type={show ? "text" : "password"} required value={form.password} onChange={e => setForm(current => ({ ...current, password: e.target.value }))} style={{ ...field, paddingRight: 58 }} /><button type="button" onClick={() => setShow(value => !value)} style={{ position: "absolute", right: 8, top: 15, border: 0, background: "transparent", color: "#075e54", fontSize: 11, fontWeight: 800 }}>{show ? "Hide" : "Show"}</button></div></label>
          {needTotp && <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" required value={totp} onChange={e => setTotp(e.target.value.replace(/\D/g, "").slice(0, 8))} style={{ ...field, fontSize: 18, letterSpacing: 4 }} /></label>}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><label style={{ color: "#64748b" }}><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember email</label><a href="/forgot-password" style={{ color: "#075e54", fontWeight: 700 }}>Forgot password?</a></div>
          {error && <div role="alert" style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "9px 11px", fontSize: 12, color: "#991b1b" }}>{error}</div>}
          <button disabled={loading} style={{ border: 0, borderRadius: 10, padding: 12, background: "#075e54", color: "#fff", fontFamily: "Sora,sans-serif", fontSize: 14, fontWeight: 800, opacity: loading ? .7 : 1 }}>{loading ? "Signing in…" : "Sign in →"}</button>
        </form>
        <div style={{ marginTop: 17, paddingTop: 14, borderTop: "1px solid #f1f5f9", fontSize: 11, color: "#64748b", textAlign: "center" }}>New business? <a href="/register?intent=trial" style={{ color: "#075e54", fontWeight: 800 }}>Create your workspace →</a></div>
      </section>
      <footer style={{ textAlign: "center", marginTop: 18, fontSize: 12 }}><a href="/privacy-policy" style={{ color: "#fff" }}>Privacy</a><span style={{ color: "rgba(255,255,255,.4)", margin: "0 10px" }}>•</span><a href="/terms-of-service" style={{ color: "#fff" }}>Terms</a></footer>
    </div>
  </main>
}

function GoogleIcon() { return <svg width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09A6.7 6.7 0 0 1 5.49 12c0-.73.13-1.43.35-2.09L2.18 7.06A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg> }
