"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { BrandMark, brandBackground, useBrand } from "@/components/brand/BrandMark"

const EMAIL_KEY = "zk-login-email"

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
      const saved = localStorage.getItem(EMAIL_KEY)
      if (saved) {
        setForm(current => ({ ...current, email: saved }))
      }
    } catch {}
  }, [])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true)
    setError("")
    try {
      const payload: Record<string, string> = {
        email: form.email.trim(),
        password: form.password,
      }
      if (needTotp && totp) payload.totpCode = totp
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await response.json()
      if (response.status === 403 && body.require2FA) {
        setNeedTotp(true)
        setError(body.error || "Enter your authenticator code.")
        setLoading(false)
        return
      }
      if (!response.ok) throw new Error(body.error || "Invalid email or password.")
      try {
        if (remember) localStorage.setItem(EMAIL_KEY, form.email.trim())
        else localStorage.removeItem(EMAIL_KEY)
      } catch {}
      const from = new URLSearchParams(window.location.search).get("from")
      router.push(from && from.startsWith("/") && !from.startsWith("//") ? from : body.redirect || "/app/dashboard")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Network error. Please try again.")
      setLoading(false)
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: brandBackground(brand),
        display: "grid",
        placeItems: "center",
        padding: 20,
        fontFamily: "DM Sans, sans-serif",
      }}
    >
      <div style={{ width: "100%", maxWidth: 420 }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div
            style={{
              display: "inline-flex",
              background: "rgba(255,255,255,.12)",
              border: "1px solid rgba(255,255,255,.2)",
              borderRadius: 16,
              padding: "12px 20px",
            }}
          >
            <BrandMark brand={brand} />
          </div>
          <p style={{ color: "rgba(255,255,255,.75)", fontSize: 13, marginTop: 8 }}>
            WhatsApp Business API Client Portal
          </p>
        </div>

        <section
          style={{
            background: "#fff",
            borderRadius: 20,
            padding: 32,
            boxShadow: "0 24px 64px rgba(0,0,0,.25)",
          }}
        >
          <h1 style={{ fontFamily: "Sora, sans-serif", fontSize: 22, color: "#0f172a", margin: "0 0 5px" }}>
            Client Portal sign in
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 18px", lineHeight: 1.5 }}>
            Sign in with Google or enter your workspace credentials.
          </p>

          {/* Google OAuth Sign-in Button */}
          <div style={{ marginBottom: 16 }}>
            <a
              href="/api/auth/google/start"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 12,
                width: "100%",
                boxSizing: "border-box",
                padding: "11px 16px",
                background: "#ffffff",
                border: "1.5px solid #cbd5e1",
                borderRadius: 10,
                color: "#1e293b",
                fontFamily: "DM Sans, sans-serif",
                fontSize: 14,
                fontWeight: 700,
                textDecoration: "none",
                boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                transition: "all 0.15s ease",
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
              </svg>
              Sign in with Google
            </a>

            <div style={{ display: "flex", alignItems: "center", margin: "16px 0", gap: 12 }}>
              <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
              <span style={{ fontSize: 11, color: "#94a3b8", fontWeight: 700, textTransform: "uppercase" }}>
                Or continue with email
              </span>
              <div style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
            </div>
          </div>

          <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
            <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
              Email address
              <input
                autoFocus
                autoComplete="email"
                type="email"
                required
                value={form.email}
                onChange={event => setForm(current => ({ ...current, email: event.target.value }))}
                placeholder="name@company.com"
                style={{
                  display: "block",
                  width: "100%",
                  boxSizing: "border-box",
                  marginTop: 6,
                  border: "1.5px solid #cbd5e1",
                  borderRadius: 9,
                  padding: "11px 12px",
                  fontSize: 14,
                  outline: "none",
                }}
              />
            </label>

            <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
              Password
              <div style={{ position: "relative", marginTop: 6 }}>
                <input
                  autoComplete="current-password"
                  type={show ? "text" : "password"}
                  required
                  value={form.password}
                  onChange={event => setForm(current => ({ ...current, password: event.target.value }))}
                  placeholder="Enter your password"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 9,
                    padding: "11px 58px 11px 12px",
                    fontSize: 14,
                    outline: "none",
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShow(value => !value)}
                  style={{
                    position: "absolute",
                    right: 8,
                    top: 9,
                    border: 0,
                    background: "transparent",
                    color: "#075e54",
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  {show ? "Hide" : "Show"}
                </button>
              </div>
            </label>

            {needTotp && (
              <label style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
                Authenticator code
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={totp}
                  onChange={event => setTotp(event.target.value.replace(/\D/g, "").slice(0, 8))}
                  style={{
                    display: "block",
                    width: "100%",
                    boxSizing: "border-box",
                    marginTop: 6,
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 9,
                    padding: 11,
                    fontSize: 18,
                    letterSpacing: 4,
                  }}
                />
              </label>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <label style={{ color: "#64748b", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={event => setRemember(event.target.checked)}
                />{" "}
                Remember email
              </label>
              <a href="/forgot-password" style={{ color: "#075e54", fontWeight: 700, textDecoration: "none" }}>
                Forgot password?
              </a>
            </div>

            {error && (
              <div
                role="alert"
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 8,
                  padding: "9px 11px",
                  fontSize: 12,
                  color: "#991b1b",
                }}
              >
                {error}
              </div>
            )}

            <button
              disabled={loading}
              style={{
                border: 0,
                borderRadius: 10,
                padding: 12,
                background: "#075e54",
                color: "#fff",
                fontFamily: "Sora, sans-serif",
                fontSize: 14,
                fontWeight: 800,
                cursor: loading ? "wait" : "pointer",
                opacity: loading ? 0.7 : 1,
                boxShadow: "0 2px 8px rgba(7,94,84,.25)",
              }}
            >
              {loading ? "Signing in…" : "Sign in →"}
            </button>
          </form>

          <div
            style={{
              marginTop: 18,
              paddingTop: 14,
              borderTop: "1px solid #f1f5f9",
              fontSize: 12,
              color: "#64748b",
              textAlign: "center",
            }}
          >
            Don&apos;t have a workspace yet?{" "}
            <a href="/register?intent=trial" style={{ color: "#075e54", fontWeight: 800, textDecoration: "none" }}>
              Request access →
            </a>
          </div>
        </section>

        {/* Super Admin / SaaS Product Owner Portal Link */}
        <div style={{ textAlign: "center", marginTop: 16 }}>
          <a
            href="/admin/login"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              color: "rgba(255,255,255,.85)",
              textDecoration: "none",
              fontWeight: 600,
              background: "rgba(0,0,0,0.25)",
              border: "1px solid rgba(255,255,255,0.2)",
              borderRadius: 20,
              padding: "6px 14px",
            }}
          >
            <span>👑</span> SaaS Product Owner / Admin Sign in →
          </a>
        </div>

        <footer
          style={{
            textAlign: "center",
            marginTop: 22,
            fontSize: 12,
            display: "flex",
            justifyContent: "center",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <a href="/privacy-policy" style={{ color: "rgba(255,255,255,.85)", textDecoration: "none", fontWeight: 600 }}>
            Privacy Policy
          </a>
          <span style={{ color: "rgba(255,255,255,.4)" }}>&bull;</span>
          <a href="/terms-of-service" style={{ color: "rgba(255,255,255,.85)", textDecoration: "none", fontWeight: 600 }}>
            Terms of Service
          </a>
          <span style={{ color: "rgba(255,255,255,.4)" }}>&bull;</span>
          <a href="/refund-policy" style={{ color: "rgba(255,255,255,.65)", textDecoration: "none" }}>
            Refund Policy
          </a>
          <span style={{ color: "rgba(255,255,255,.4)" }}>&bull;</span>
          <a href="/data-deletion" style={{ color: "rgba(255,255,255,.65)", textDecoration: "none" }}>
            Data Deletion
          </a>
        </footer>
      </div>
    </main>
  )
}
