"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

const EMAIL_KEY = "zk-admin-email"
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1.5px solid #e2e8f0", borderRadius: 9, padding: "11px 12px", fontSize: 14, marginTop: 6 }

export default function AdminLoginPage() {
  const router = useRouter()
  const [form, setForm] = useState({ email: "", password: "" })
  const [totp, setTotp] = useState("")
  const [needTotp, setNeedTotp] = useState(false)
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    try { setForm(current => ({ ...current, email: localStorage.getItem(EMAIL_KEY) || "" })) } catch {}
    fetch("/api/dev/admin-login").then(response => response.ok ? response.json() : null).then(data => {
      if (data?.email) setForm(current => current.email ? current : { ...current, email: data.email })
    }).catch(() => null)
  }, [])

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError("")
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        email: form.email.trim().toLowerCase(), password: form.password, adminLogin: true, ...(needTotp && totp ? { totpCode: totp } : {}),
      }) })
      const body = await response.json()
      if (response.status === 403 && body.require2FA) { setNeedTotp(true); setError(body.error); setLoading(false); return }
      if (!response.ok) throw new Error(body.error || "Login failed.")
      try { if (remember) localStorage.setItem(EMAIL_KEY, form.email.trim()); else localStorage.removeItem(EMAIL_KEY) } catch {}
      router.push("/admin/dashboard")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Network error."); setLoading(false) }
  }

  return <main style={{ minHeight: "100vh", background: "linear-gradient(145deg,#081c32,#075e54)", display: "grid", placeItems: "center", padding: 20, fontFamily: "DM Sans,sans-serif" }}>
    <section style={{ width: "100%", maxWidth: 420, background: "#fff", borderRadius: 18, padding: 32, boxShadow: "0 24px 64px rgba(0,0,0,.3)" }}>
      <div style={{ fontSize: 11, fontWeight: 900, color: "#075e54", letterSpacing: ".08em" }}>ZKWACONNECT OWNER PORTAL</div>
      <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 23, color: "#0f172a", margin: "8px 0" }}>Administrator sign in</h1>
      <p style={{ color: "#64748b", fontSize: 12, marginBottom: 20 }}>Use your individual administrator credentials. The local development admin email is filled automatically when available; two-factor authentication is recommended.</p>
      <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>Admin email<input required type="email" autoComplete="username" value={form.email} onChange={e => setForm(current => ({ ...current, email: e.target.value }))} style={input} /></label>
        <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>Password<div style={{ position: "relative" }}><input required type={show ? "text" : "password"} autoComplete="current-password" value={form.password} onChange={e => setForm(current => ({ ...current, password: e.target.value }))} style={{ ...input, paddingRight: 60 }} /><button type="button" onClick={() => setShow(value => !value)} style={{ position: "absolute", top: 15, right: 8, border: 0, background: "transparent", color: "#075e54", fontWeight: 800 }}>{show ? "Hide" : "Show"}</button></div></label>
        {needTotp && <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>Authenticator code<input required inputMode="numeric" autoComplete="one-time-code" value={totp} onChange={e => setTotp(e.target.value.replace(/\D/g, "").slice(0, 8))} style={{ ...input, fontSize: 18, letterSpacing: 4 }} /></label>}
        <label style={{ fontSize: 12, color: "#64748b" }}><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember email</label>
        {error && <div role="alert" style={{ background: "#fef2f2", color: "#991b1b", border: "1px solid #fecaca", borderRadius: 8, padding: 10, fontSize: 12 }}>{error}</div>}
        <button disabled={loading} style={{ border: 0, borderRadius: 9, background: "#075e54", color: "#fff", padding: 12, fontWeight: 900, opacity: loading ? .7 : 1 }}>{loading ? "Signing in…" : "Open owner dashboard →"}</button>
      </form>
      <div style={{ marginTop: 18, textAlign: "center", fontSize: 12 }}><a href="/forgot-password" style={{ color: "#075e54", fontWeight: 700 }}>Forgot password?</a><span style={{ margin: "0 8px", color: "#cbd5e1" }}>•</span><a href="/login" style={{ color: "#475569" }}>Client login</a></div>
    </section>
  </main>
}
