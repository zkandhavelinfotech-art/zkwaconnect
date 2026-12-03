"use client"

import { useEffect, useState } from "react"
import { BrandMark, brandBackground, useBrand } from "@/components/brand/BrandMark"
import { Turnstile } from "@/components/auth/Turnstile"

const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", marginTop: 6, border: "1.5px solid #dbe4ea", borderRadius: 9, padding: "11px 12px", fontSize: 14, background: "#fff" }
const label: React.CSSProperties = { fontSize: 12, fontWeight: 800, color: "#475569" }
const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }

const initialForm = {
  name: "", jobTitle: "", email: "", phone: "", password: "", confirmPassword: "",
  businessName: "", legalName: "", businessType: "", industry: "", businessWebsite: "",
  country: "IN", state: "", gstin: "", expectedVolume: "UNDER_1K", message: "",
  billingAddress: "", billingCity: "", billingPostalCode: "",
  wabaIntent: "CREATE_OR_SELECT", hasMetaPortfolio: "UNSURE", currentProvider: "",
  migrationPhone: "", existingWabaId: "", issueType: "", issueDetails: "",
  companyFax: "", acceptTerms: false,
  turnstileToken: "",
}

export default function RegisterPage() {
  const brand = useBrand()
  const [form, setForm] = useState(initialForm)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const message = params.get("error"); if (message) setError(message)
    // A Google login only proves control of the email. A new customer still
    // must submit business/WABA details before we create their tenant.
    if (params.get("google") === "verified") {
      const email = params.get("email") || ""
      const name = params.get("name") || ""
      setForm(current => ({ ...current, ...(email ? { email } : {}), ...(name ? { name } : {}) }))
      setError(params.get("reason") === "missing_workspace"
        ? "Your Google email exists, but it has no active client workspace. Complete business registration to continue."
        : "Your Google email is verified. Complete business registration, then choose “Verify owner and continue with Google.”")
    }
    const intent = params.get("intent")
    if (intent === "migrate" || intent === "twilio") setForm(current => ({ ...current, wabaIntent: "MIGRATE", currentProvider: intent === "twilio" ? "Twilio" : current.currentProvider }))
    if (intent === "support") setForm(current => ({ ...current, wabaIntent: "ISSUE_HELP" }))
  }, [])
  const set = (key: keyof typeof initialForm, value: string | boolean) => setForm(current => ({ ...current, [key]: value }))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setLoading(true); setError("")
    try {
      if (form.password !== form.confirmPassword) throw new Error("Passwords do not match.")
      const { confirmPassword, ...payload } = form
      const response = await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not create your workspace.")
      window.location.assign(body.devVerificationUrl || body.redirect || "/onboarding")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create your workspace.")
      setLoading(false)
    }
  }

  async function startGoogleSignup() {
    setLoading(true); setError("")
    try {
      if (!form.acceptTerms) throw new Error("Please accept the Terms and Privacy Policy.")
      const { name: _name, email: _email, password: _password, confirmPassword: _confirm, companyFax: _fax, ...draft } = form
      const response = await fetch("/api/auth/google/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Google sign-up could not start.")
      window.location.assign(body.url)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Google sign-up could not start.")
      setLoading(false)
    }
  }

  return <main style={{ minHeight: "100vh", background: brandBackground(brand), padding: "28px 18px", fontFamily: "DM Sans,sans-serif" }}>
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 28 }}>
        <a href="/marketing" style={{ display: "inline-flex", background: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.18)", borderRadius: 14, padding: "10px 16px", textDecoration: "none" }}><BrandMark brand={brand} /></a>
        <a href="/login" style={{ color: "#fff", border: "1px solid rgba(255,255,255,.32)", borderRadius: 9, padding: "9px 14px", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>Existing customer? Sign in →</a>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(260px,360px) minmax(0,1fr)", gap: 24, alignItems: "start" }} className="registration-layout">
        <section style={{ color: "#fff", padding: "24px 10px", position: "sticky", top: 20 }}>
          <div style={{ display: "inline-flex", background: "rgba(37,211,102,.14)", color: "#86efac", border: "1px solid rgba(37,211,102,.24)", borderRadius: 20, padding: "5px 11px", fontSize: 11, fontWeight: 900 }}>OFFICIAL WHATSAPP API ONBOARDING</div>
          <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: "clamp(30px,5vw,44px)", lineHeight: 1.08, margin: "18px 0 12px" }}>Tell us about your business and WABA.</h1>
          <p style={{ color: "rgba(255,255,255,.72)", fontSize: 15, lineHeight: 1.65 }}>Create your owner login, register the business, and choose whether to create, select, migrate or troubleshoot a WhatsApp Business Account.</p>
          <div style={{ display: "grid", gap: 12, marginTop: 26, fontSize: 13 }}>
            {["Owner and business details", "Choose your WABA requirement", "Create credentials or verify with Google", "Connect Meta and complete setup"].map((text, index) => <div key={text} style={{ display: "flex", alignItems: "center", gap: 11 }}><span style={{ width: 26, height: 26, borderRadius: "50%", background: index === 0 ? "#25D366" : "rgba(255,255,255,.1)", color: index === 0 ? "#053d36" : "#fff", display: "grid", placeItems: "center", fontWeight: 900, fontSize: 11 }}>{index + 1}</span>{text}</div>)}
          </div>
        </section>

        <section style={{ background: "#fff", borderRadius: 20, padding: "clamp(22px,4vw,34px)", boxShadow: "0 24px 64px rgba(0,0,0,.25)" }}>
          <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, color: "#0f172a", margin: "0 0 5px" }}>Register your business</h2>
          <p style={{ fontSize: 12, color: "#64748b", lineHeight: 1.5, margin: "0 0 22px" }}>These details create the business owner account and the isolated ZKWAConnect workspace.</p>

          <form onSubmit={submit} style={{ display: "grid", gap: 15 }}>
            <SectionTitle number="1" title="Business owner" />
            <div style={grid}>
              <label style={label}>Owner name<input required minLength={2} autoComplete="name" value={form.name} onChange={e => set("name", e.target.value)} style={input} /></label>
              <label style={label}>Role / designation<input value={form.jobTitle} onChange={e => set("jobTitle", e.target.value)} placeholder="Founder, Director…" style={input} /></label>
            </div>
            <div style={grid}>
              <label style={label}>Work email<input required type="email" autoComplete="email" value={form.email} onChange={e => set("email", e.target.value)} style={input} />{typeof window !== "undefined" && new URLSearchParams(window.location.search).get("google") === "verified" && <span style={{ display: "block", marginTop: 5, color: "#15803d", fontSize: 10 }}>Google verified this email. Use the Google button below after completing the business details.</span>}</label>
              <label style={label}>Owner phone<input required type="tel" autoComplete="tel" value={form.phone} onChange={e => set("phone", e.target.value)} placeholder="+91…" style={input} /></label>
            </div>

            <SectionTitle number="2" title="Business details" />
            <div style={grid}>
              <label style={label}>Brand / trading name<input required minLength={2} value={form.businessName} onChange={e => set("businessName", e.target.value)} style={input} /></label>
              <label style={label}>Legal business name<input required minLength={2} value={form.legalName} onChange={e => set("legalName", e.target.value)} style={input} /></label>
            </div>
            <div style={grid}>
              <label style={label}>Business type<select required value={form.businessType} onChange={e => set("businessType", e.target.value)} style={input}><option value="">Select type</option>{["Proprietorship", "Partnership", "LLP", "Private Limited", "Public Limited", "Trust / NGO", "Other"].map(value => <option key={value}>{value}</option>)}</select></label>
              <label style={label}>Industry<input required value={form.industry} onChange={e => set("industry", e.target.value)} placeholder="Retail, healthcare…" style={input} /></label>
            </div>
            <div style={grid}>
              <label style={label}>Business website <span style={{ fontWeight: 500 }}>(optional)</span><input type="url" value={form.businessWebsite} onChange={e => set("businessWebsite", e.target.value)} placeholder="https://example.com" style={input} /></label>
              <label style={label}>GSTIN / tax ID <span style={{ fontWeight: 500 }}>(optional)</span><input value={form.gstin} onChange={e => set("gstin", e.target.value)} style={input} /></label>
            </div>
            <div style={grid}>
              <label style={label}>Country<select value={form.country} onChange={e => set("country", e.target.value)} style={input}><option value="IN">India</option><option value="AE">United Arab Emirates</option><option value="US">United States</option><option value="GB">United Kingdom</option><option value="SG">Singapore</option></select></label>
              <label style={label}>State / region<input required value={form.state} onChange={e => set("state", e.target.value)} style={input} /></label>
            </div>
            <label style={label}>Registered business address<input required minLength={5} value={form.billingAddress} onChange={e => set("billingAddress", e.target.value)} style={input} /></label>
            <div style={grid}>
              <label style={label}>City<input required value={form.billingCity} onChange={e => set("billingCity", e.target.value)} style={input} /></label>
              <label style={label}>Postal code<input required value={form.billingPostalCode} onChange={e => set("billingPostalCode", e.target.value)} style={input} /></label>
            </div>

            <SectionTitle number="3" title="What do you need for your WABA?" />
            <div style={{ display: "grid", gap: 9 }}>
              <Choice checked={form.wabaIntent === "CREATE_OR_SELECT"} title="Create a new or select an existing WABA" body="Use Meta Embedded Signup to create or connect your WhatsApp Business Account." onClick={() => set("wabaIntent", "CREATE_OR_SELECT")} />
              <Choice checked={form.wabaIntent === "MIGRATE"} title="Migrate WABA to ZKWAConnect" body="Move an existing WhatsApp number from another provider without losing the number." onClick={() => set("wabaIntent", "MIGRATE")} />
              <Choice checked={form.wabaIntent === "ISSUE_HELP"} title="I have a WABA issue" body="Request help with access, restrictions, number conflicts, verification or provider locks." onClick={() => set("wabaIntent", "ISSUE_HELP")} />
            </div>
            <label style={label}>Do you already have a Meta Business Portfolio?<select value={form.hasMetaPortfolio} onChange={e => set("hasMetaPortfolio", e.target.value)} style={input}><option value="UNSURE">Not sure</option><option value="YES">Yes</option><option value="NO">No, I need to create one</option></select></label>

            {form.wabaIntent === "MIGRATE" && <div style={{ ...grid, background: "#f0fdf4", padding: 14, borderRadius: 10, border: "1px solid #bbf7d0" }}>
              <label style={label}>Current WABA provider<select required value={form.currentProvider} onChange={e => set("currentProvider", e.target.value)} style={input}><option value="">Select provider</option>{["AiSensy", "Interakt", "WATI", "Twilio", "Gupshup", "360dialog", "Meta Direct", "Other"].map(value => <option key={value}>{value}</option>)}</select></label>
              <label style={label}>WhatsApp number to migrate<input required type="tel" value={form.migrationPhone} onChange={e => set("migrationPhone", e.target.value)} placeholder="+91…" style={input} /></label>
              <label style={label}>Existing WABA ID <span style={{ fontWeight: 500 }}>(optional)</span><input value={form.existingWabaId} onChange={e => set("existingWabaId", e.target.value)} style={input} /></label>
            </div>}

            {form.wabaIntent === "ISSUE_HELP" && <div style={{ display: "grid", gap: 12, background: "#fff7ed", padding: 14, borderRadius: 10, border: "1px solid #fed7aa" }}>
              <label style={label}>Issue type<select required value={form.issueType} onChange={e => set("issueType", e.target.value)} style={input}><option value="">Select issue</option><option>Access or permissions</option><option>Number already registered</option><option>Previous provider lock</option><option>WABA disabled or restricted</option><option>Business verification</option><option>Payment or quality issue</option><option>Other</option></select></label>
              <label style={label}>Describe the issue<textarea required minLength={10} rows={3} value={form.issueDetails} onChange={e => set("issueDetails", e.target.value)} style={{ ...input, resize: "vertical" }} /></label>
            </div>}

            <SectionTitle number="4" title="Owner login" />
            <button type="button" disabled={loading} onClick={startGoogleSignup} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, border: "1.5px solid #cbd5e1", borderRadius: 10, padding: 11, background: "#fff", color: "#1e293b", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>
              <GoogleIcon /> Verify owner and continue with Google
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 10, fontWeight: 800, color: "#94a3b8" }}><span style={{ height: 1, background: "#e2e8f0", flex: 1 }} />OR CREATE LOGIN CREDENTIALS<span style={{ height: 1, background: "#e2e8f0", flex: 1 }} /></div>
            <div style={grid}>
              <label style={label}>Password<input required minLength={8} type="password" autoComplete="new-password" value={form.password} onChange={e => set("password", e.target.value)} style={input} /></label>
              <label style={label}>Confirm password<input required minLength={8} type="password" autoComplete="new-password" value={form.confirmPassword} onChange={e => set("confirmPassword", e.target.value)} style={input} /></label>
            </div>
            <div style={grid}>
              <label style={label}>Expected monthly messages<select value={form.expectedVolume} onChange={e => set("expectedVolume", e.target.value)} style={input}><option value="UNDER_1K">Under 1,000</option><option value="1K_10K">1,000–10,000</option><option value="10K_100K">10,000–100,000</option><option value="OVER_100K">More than 100,000</option></select></label>
              <label style={label}>Automation goal <span style={{ fontWeight: 500 }}>(optional)</span><input maxLength={600} value={form.message} onChange={e => set("message", e.target.value)} style={input} /></label>
            </div>
            <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.companyFax} onChange={e => set("companyFax", e.target.value)} style={{ display: "none" }} />
            <Turnstile onToken={token => set("turnstileToken", token)} />
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 11, color: "#64748b", lineHeight: 1.45 }}><input required type="checkbox" checked={form.acceptTerms} onChange={e => set("acceptTerms", e.target.checked)} /><span>I agree to the <a href="/terms-of-service" target="_blank" style={{ color: "#075e54", fontWeight: 700 }}>Terms</a> and <a href="/privacy-policy" target="_blank" style={{ color: "#075e54", fontWeight: 700 }}>Privacy Policy</a>.</span></label>
            {error && <div role="alert" style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "9px 11px", fontSize: 12, color: "#991b1b" }}>{error}</div>}
            <button disabled={loading} style={{ border: 0, borderRadius: 10, padding: 13, background: "#075e54", color: "#fff", fontFamily: "Sora,sans-serif", fontSize: 14, fontWeight: 800, cursor: "pointer", opacity: loading ? .7 : 1 }}>{loading ? "Creating workspace…" : "Create login and continue to WABA setup →"}</button>
          </form>
        </section>
      </div>
      <style jsx>{`@media(max-width:760px){.registration-layout{grid-template-columns:1fr!important}.registration-layout>section:first-child{position:static!important}}`}</style>
    </div>
  </main>
}

function SectionTitle({ number, title }: { number: string; title: string }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 4, borderBottom: "1px solid #eef2f7", paddingBottom: 8 }}><span style={{ width: 24, height: 24, borderRadius: "50%", background: "#075e54", color: "#fff", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 900 }}>{number}</span><strong style={{ fontFamily: "Sora,sans-serif", color: "#0f172a", fontSize: 14 }}>{title}</strong></div>
}

function Choice({ checked, title, body, onClick }: { checked: boolean; title: string; body: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} style={{ display: "flex", textAlign: "left", gap: 11, padding: 13, borderRadius: 10, border: `1.5px solid ${checked ? "#25D366" : "#dbe4ea"}`, background: checked ? "#f0fdf4" : "#fff", cursor: "pointer" }}><span style={{ width: 18, height: 18, marginTop: 1, borderRadius: "50%", border: `5px solid ${checked ? "#075e54" : "#cbd5e1"}`, boxSizing: "border-box", flexShrink: 0 }} /><span><strong style={{ display: "block", fontSize: 13, color: "#0f172a" }}>{title}</strong><span style={{ display: "block", fontSize: 11, color: "#64748b", lineHeight: 1.45, marginTop: 2 }}>{body}</span></span></button>
}

function GoogleIcon() { return <svg width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.85z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg> }
