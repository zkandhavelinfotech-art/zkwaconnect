"use client"

import { useEffect, useState } from "react"
import { BrandMark, brandBackground, useBrand } from "@/components/brand/BrandMark"
import { Turnstile } from "@/components/auth/Turnstile"
import {
  REGISTER_FIELD_LABELS,
  validateRegistrationForm,
  type RegisterFormValues,
} from "@/lib/auth/register-validation"
import { BUSINESS_LOCATIONS, findLocationOption, OTHER_LOCATION } from "@/lib/auth/business-locations"

type FieldStatus = "neutral" | "error" | "valid"

const baseInput: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  marginTop: 6,
  borderRadius: 9,
  padding: "11px 12px",
  fontSize: 14,
  outline: "none",
  transition: "border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease",
}

function fieldBoxStyle(status: FieldStatus): React.CSSProperties {
  if (status === "error") {
    return {
      ...baseInput,
      border: "1.5px solid #dc2626",
      background: "#fef2f2",
      color: "#7f1d1d",
      boxShadow: "0 0 0 3px rgba(220, 38, 38, 0.12)",
    }
  }
  if (status === "valid") {
    return {
      ...baseInput,
      border: "1.5px solid #16a34a",
      background: "#f0fdf4",
      color: "#14532d",
      boxShadow: "0 0 0 3px rgba(22, 163, 74, 0.10)",
    }
  }
  return {
    ...baseInput,
    border: "1.5px solid #dbe4ea",
    background: "#fff",
    color: "#0f172a",
  }
}

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 800,
  color: "#475569",
}
const grid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))",
  gap: 12,
}

const INDUSTRIES = [
  "Agriculture & Farming", "Automotive", "Beauty & Personal Care", "Construction & Trades", "Consulting & Professional Services",
  "Education & Training", "E-commerce & Retail", "Financial Services", "Food & Beverage", "Healthcare & Clinics",
  "Homecare & Nursing", "Hospitality & Hotels", "IT, Software & SaaS", "Logistics & Transportation", "Manufacturing",
  "Media & Entertainment", "Non-profit & NGO", "Real Estate & Property", "Restaurants & Catering", "Travel & Tourism",
  "Wholesale & Distribution", "Other",
]

const initialForm: RegisterFormValues & { companyFax: string; turnstileToken: string } = {
  name: "",
  jobTitle: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
  businessName: "",
  legalName: "",
  businessType: "",
  industry: "",
  businessWebsite: "",
  country: "IN",
  state: "",
  gstin: "",
  expectedVolume: "UNDER_1K",
  message: "",
  billingAddress: "",
  billingCity: "",
  billingPostalCode: "",
  wabaIntent: "CREATE_OR_SELECT",
  hasMetaPortfolio: "UNSURE",
  currentProvider: "",
  migrationPhone: "",
  existingWabaId: "",
  issueType: "",
  issueDetails: "",
  companyFax: "",
  acceptTerms: false,
  turnstileToken: "",
}

export default function RegisterPage() {
  const brand = useBrand()
  const [form, setForm] = useState(initialForm)
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submittedMode, setSubmittedMode] = useState<"password" | "google" | null>(null)
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [draftReady, setDraftReady] = useState(false)
  const [trialInfo, setTrialInfo] = useState<{ days: number; plan: string } | null>(null)
  const [step, setStep] = useState(0)
  const registrationSteps = [
    { title: "Your details", description: "Who will own this workspace?", fields: ["name", "email", "phone"] },
    { title: "Business profile", description: "Tell us what your business does.", fields: ["businessName", "legalName", "businessType", "industry"] },
    { title: "Business location", description: "Add your billing and regional details.", fields: ["country", "state", "billingAddress", "billingCity", "billingPostalCode"] },
    { title: "WhatsApp setup", description: "Choose how you want to connect WhatsApp.", fields: ["hasMetaPortfolio", "currentProvider", "migrationPhone", "issueType", "issueDetails"] },
    { title: "Secure your account", description: "Choose Google sign-in or create a password.", fields: ["password", "confirmPassword", "expectedVolume", "message", "acceptTerms"] },
  ]

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem("zk_registration_draft_v1")
      if (saved) {
        const draft = JSON.parse(saved) as { form?: Partial<typeof initialForm>; step?: number }
        if (draft.form && typeof draft.form === "object") setForm(current => ({ ...current, ...draft.form, password: "", confirmPassword: "", turnstileToken: "", companyFax: "" }))
        if (Number.isInteger(draft.step)) setStep(Math.max(0, Math.min(Number(draft.step), 4)))
      }
    } catch { /* ignore an unavailable or malformed tab-local draft */ }
    setDraftReady(true)
    fetch("/api/public/plans", { cache: "no-store" }).then(response => response.ok ? response.json() : null).then(body => {
      const plan = body?.trialPlan
      if (Number.isFinite(body?.trialDays)) setTrialInfo({ days: body.trialDays, plan: plan?.name || "WhatsApp workspace" })
    }).catch(() => null)

    const params = new URLSearchParams(window.location.search)
    const selectedIndustry = params.get("industry")
    if (selectedIndustry && INDUSTRIES.includes(selectedIndustry)) {
      setForm(current => ({ ...current, industry: selectedIndustry }))
      setTouched(current => ({ ...current, industry: true }))
    }
    const message = params.get("error")
    if (message) setError(message)
    // A Google login only proves control of the email. A new customer still
    // must submit business/WABA details before we create their tenant.
    if (params.get("google") === "verified") {
      const email = params.get("email") || ""
      const name = params.get("name") || ""
      setForm(current => ({ ...current, ...(email ? { email } : {}), ...(name ? { name } : {}) }))
      setTouched(current => ({ ...current, ...(email ? { email: true } : {}), ...(name ? { name: true } : {}) }))
      setError(
        params.get("reason") === "missing_workspace"
          ? "Your Google email exists, but it has no active client workspace. Complete business registration to continue."
          : "Your Google email is verified. Complete the red highlighted fields, then choose “Verify owner and continue with Google.”",
      )
    }
    const intent = params.get("intent")
    if (intent === "migrate" || intent === "twilio") {
      setForm(current => ({
        ...current,
        wabaIntent: "MIGRATE",
        currentProvider: intent === "twilio" ? "Twilio" : current.currentProvider,
      }))
    }
    if (intent === "support") setForm(current => ({ ...current, wabaIntent: "ISSUE_HELP" }))
  }, [])

  useEffect(() => {
    if (!draftReady) return
    const { password: _password, confirmPassword: _confirm, turnstileToken: _turnstile, companyFax: _fax, acceptTerms: _terms, ...safeForm } = form
    try { window.sessionStorage.setItem("zk_registration_draft_v1", JSON.stringify({ form: safeForm, step })) } catch { /* storage is optional */ }
  }, [form, step, draftReady])

  const validation = validateRegistrationForm(form, submittedMode || "password")
  const countryLocation = BUSINESS_LOCATIONS.find(country => country.code === form.country) ?? BUSINESS_LOCATIONS[0]
  const subdivisionNames = Object.keys(countryLocation.subdivisions)
  const selectedSubdivision = findLocationOption(subdivisionNames, form.state)
  const subdivisionSelection = selectedSubdivision ?? (form.state ? OTHER_LOCATION : "")
  const cityNames = selectedSubdivision ? countryLocation.subdivisions[selectedSubdivision] ?? [] : []
  const selectedCity = findLocationOption(cityNames, form.billingCity)
  const citySelection = selectedCity ?? (form.billingCity ? OTHER_LOCATION : "")

  function fieldState(key: keyof RegisterFormValues): { status: FieldStatus; error: string } {
    if (serverErrors[key]) {
      return { status: "error", error: serverErrors[key] }
    }
    const isPasswordOnly = key === "password" || key === "confirmPassword" || key === "name" || key === "email"
    const shouldShowError = Boolean(
      touched[key] ||
        submittedMode === "password" ||
        (submittedMode === "google" && !isPasswordOnly),
    )
    if (shouldShowError && validation.errors[key]) {
      return { status: "error", error: validation.errors[key] }
    }
    if (validation.valid[key]) {
      return { status: "valid", error: "" }
    }
    return { status: "neutral", error: "" }
  }

  const set = (key: keyof typeof initialForm, value: string | boolean) => {
    setForm(current => ({ ...current, [key]: value }))
    setTouched(current => (current[key] ? current : { ...current, [key]: true }))
    setServerErrors(current => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  const blur = (key: keyof typeof initialForm) =>
    setTouched(current => (current[key] ? current : { ...current, [key]: true }))

  function focusFirstInvalid(errorsMap: Record<string, string>) {
    const firstKey = Object.keys(errorsMap)[0]
    if (!firstKey || typeof document === "undefined") return
    const target = document.querySelector<HTMLElement>(
      `[data-field="${firstKey}"] input, [data-field="${firstKey}"] select, [data-field="${firstKey}"] textarea, [data-field="${firstKey}"]`,
    )
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" })
      if (typeof target.focus === "function") target.focus({ preventScroll: true })
    }
  }

  function applyValidationFailure(errorsMap: Record<string, string>, fallbackMessage?: string) {
    const names = Object.keys(errorsMap).map(key => REGISTER_FIELD_LABELS[key] || key)
    if (names.length > 0) {
      setError(`Please fix ${names.length === 1 ? "this field" : `these ${names.length} fields`}: ${names.join(", ")}.`)
      focusFirstInvalid(errorsMap)
    } else if (fallbackMessage) {
      setError(fallbackMessage)
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSubmittedMode("password")
    setServerErrors({})
    const { errors } = validateRegistrationForm(form, "password")
    if (Object.keys(errors).length > 0) {
      applyValidationFailure(errors)
      return
    }
    setLoading(true)
    setError("")
    try {
      const { confirmPassword, ...payload } = form
      void confirmPassword
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const body = await response.json()
      if (!response.ok) {
        if (body.fieldErrors && typeof body.fieldErrors === "object") {
          setServerErrors(body.fieldErrors)
          applyValidationFailure(body.fieldErrors, body.error)
          setLoading(false)
          return
        }
        throw new Error(body.error || "Could not create your workspace.")
      }
      window.sessionStorage.removeItem("zk_registration_draft_v1")
      window.location.assign(body.devVerificationUrl || body.redirect || "/onboarding")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create your workspace.")
      setLoading(false)
    }
  }

  async function startGoogleSignup() {
    setSubmittedMode("google")
    setServerErrors({})
    const { errors } = validateRegistrationForm(form, "google")
    if (Object.keys(errors).length > 0) {
      applyValidationFailure(errors)
      return
    }
    setLoading(true)
    setError("")
    try {
      const {
        name: _name,
        email: _email,
        password: _password,
        confirmPassword: _confirm,
        companyFax: _fax,
        ...draft
      } = form
      const response = await fetch("/api/auth/google/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      })
      const body = await response.json()
      if (!response.ok) {
        if (body.fieldErrors && typeof body.fieldErrors === "object") {
          setServerErrors(body.fieldErrors)
          applyValidationFailure(body.fieldErrors, body.error)
          setLoading(false)
          return
        }
        throw new Error(body.error || "Google sign-up could not start.")
      }
      window.location.assign(body.url)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Google sign-up could not start.")
      setLoading(false)
    }
  }

  const termsState = fieldState("acceptTerms")

  function continueToNextStep() {
    const stepFields = registrationSteps[step].fields
    const { errors } = validateRegistrationForm(form, "password")
    const stepErrors = Object.fromEntries(Object.entries(errors).filter(([key]) => stepFields.includes(key)))
    setTouched(current => ({ ...current, ...Object.fromEntries(stepFields.map(key => [key, true])) }))
    if (Object.keys(stepErrors).length) {
      applyValidationFailure(stepErrors)
      return
    }
    setError("")
    setStep(current => Math.min(current + 1, registrationSteps.length - 1))
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  return (
    <main style={{ minHeight: "100vh", background: brandBackground(brand), padding: "28px 18px", fontFamily: "DM Sans,sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 28 }}>
          <a href="/marketing" style={{ display: "inline-flex", background: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.18)", borderRadius: 14, padding: "10px 16px", textDecoration: "none" }}>
            <BrandMark brand={brand} />
          </a>
          <a href="/login" style={{ color: "#fff", border: "1px solid rgba(255,255,255,.32)", borderRadius: 9, padding: "9px 14px", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>
            Existing customer? Sign in →
          </a>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px,360px) minmax(0,1fr)", gap: 24, alignItems: "start" }} className="registration-layout">
          <section style={{ color: "#fff", padding: "24px 10px", position: "sticky", top: 20 }}>
            <div style={{ display: "inline-flex", background: "rgba(37,211,102,.14)", color: "#86efac", border: "1px solid rgba(37,211,102,.24)", borderRadius: 20, padding: "5px 11px", fontSize: 11, fontWeight: 900 }}>
              OFFICIAL WHATSAPP API ONBOARDING
            </div>
            <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: "clamp(30px,5vw,44px)", lineHeight: 1.08, margin: "18px 0 12px" }}>
              Tell us about your business and WABA.
            </h1>
            <p style={{ color: "rgba(255,255,255,.72)", fontSize: 15, lineHeight: 1.65 }}>
              Create your owner login, register the business, and choose whether to create, select, migrate or troubleshoot a WhatsApp Business Account.
            </p>
            <div style={{ display: "grid", gap: 12, marginTop: 26, fontSize: 13 }}>
              {registrationSteps.map((item, index) => (
                <div key={item.title} style={{ display: "flex", alignItems: "center", gap: 11 }}>
                  <span style={{ width: 26, height: 26, borderRadius: "50%", background: index <= step ? "#25D366" : "rgba(255,255,255,.1)", color: index <= step ? "#053d36" : "#fff", display: "grid", placeItems: "center", fontWeight: 900, fontSize: 11, transition: "background .2s ease" }}>
                    {index < step ? "✓" : index + 1}
                  </span>
                  {item.title}
                </div>
              ))}
            </div>
            {trialInfo && <div style={{ marginTop: 20, padding: "12px 14px", borderRadius: 12, background: "rgba(37,211,102,.12)", border: "1px solid rgba(134,239,172,.28)", color: "#dcfce7", fontSize: 12, lineHeight: 1.5 }}>
              <strong>{trialInfo.days}-day {trialInfo.plan} trial</strong><br />No plan charge during your trial. Meta message charges may still apply.
            </div>}
          </section>

          <section style={{ background: "#fff", borderRadius: 20, padding: "clamp(22px,4vw,34px)", boxShadow: "0 24px 64px rgba(0,0,0,.25)" }}>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 22, color: "#0f172a", margin: "0 0 5px" }}>Register your business</h2>
            <p style={{ fontSize: 12, color: "#64748b", lineHeight: 1.5, margin: "0 0 18px" }}>
              These details create the business owner account and the isolated ZKWAConnect workspace.{" "}
              <span style={{ color: "#15803d", fontWeight: 700 }}>Green</span> = validated,{" "}
              <span style={{ color: "#dc2626", fontWeight: 700 }}>Red</span> = needs correction.
            </p>

            {error && (
              <div role="alert" style={{ background: "#fef2f2", border: "1.5px solid #dc2626", borderRadius: 10, padding: "11px 13px", fontSize: 12.5, fontWeight: 600, color: "#991b1b", marginBottom: 16 }}>
                {error}
              </div>
            )}

            <div className="registration-progress" aria-label={`Step ${step + 1} of ${registrationSteps.length}`}>
              {registrationSteps.map((item, index) => (
                <div key={item.title} className={`registration-progress-step ${index <= step ? "is-active" : ""}`}>
                  <span>{index < step ? "✓" : index + 1}</span><small>{item.title}</small>
                </div>
              ))}
            </div>
            <div key={step} className="registration-step-panel">
              <div className="registration-step-heading">
                <div><span>STEP {step + 1} OF {registrationSteps.length}</span><h3>{registrationSteps[step].title}</h3><p>{registrationSteps[step].description}</p></div>
                <span className="registration-step-count">{Math.round(((step + 1) / registrationSteps.length) * 100)}%</span>
              </div>
            <form onSubmit={submit} noValidate style={{ display: "grid", gap: 15 }}>
              {step === 0 && <>
              <SectionTitle number="1" title="Business owner" />
              <div style={grid}>
                <Field label="Owner name" name="name" state={fieldState("name")}>
                  <input
                    autoComplete="name"
                    value={form.name}
                    onChange={e => set("name", e.target.value)}
                    onBlur={() => blur("name")}
                    style={fieldBoxStyle(fieldState("name").status)}
                  />
                </Field>
                <Field label="Role / designation" optional name="jobTitle" state={fieldState("jobTitle")}>
                  <input
                    value={form.jobTitle}
                    onChange={e => set("jobTitle", e.target.value)}
                    onBlur={() => blur("jobTitle")}
                    placeholder="Founder, Director…"
                    style={fieldBoxStyle(fieldState("jobTitle").status)}
                  />
                </Field>
              </div>
              <div style={grid}>
                <Field label="Work email" name="email" state={fieldState("email")}>
                  <input
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={e => set("email", e.target.value)}
                    onBlur={() => blur("email")}
                    style={fieldBoxStyle(fieldState("email").status)}
                  />
                  {typeof window !== "undefined" && new URLSearchParams(window.location.search).get("google") === "verified" && (
                    <span style={{ display: "block", marginTop: 5, color: "#15803d", fontSize: 11, fontWeight: 600 }}>
                      Google verified this email. Use the Google button below after completing the business details.
                    </span>
                  )}
                </Field>
                <Field label="Owner phone" name="phone" state={fieldState("phone")}>
                  <input
                    type="tel"
                    autoComplete="tel"
                    value={form.phone}
                    onChange={e => set("phone", e.target.value)}
                    onBlur={() => blur("phone")}
                    placeholder="+91…"
                    style={fieldBoxStyle(fieldState("phone").status)}
                  />
                </Field>
              </div>

              </>}

              {step === 1 && <>
              <SectionTitle number="2" title="Business details" />
              <div style={grid}>
                <Field label="Brand / trading name" name="businessName" state={fieldState("businessName")}>
                  <input
                    value={form.businessName}
                    onChange={e => set("businessName", e.target.value)}
                    onBlur={() => blur("businessName")}
                    style={fieldBoxStyle(fieldState("businessName").status)}
                  />
                </Field>
                <Field label="Legal business name" name="legalName" state={fieldState("legalName")}>
                  <input
                    value={form.legalName}
                    onChange={e => set("legalName", e.target.value)}
                    onBlur={() => blur("legalName")}
                    style={fieldBoxStyle(fieldState("legalName").status)}
                  />
                </Field>
              </div>
              <div style={grid}>
                <Field label="Business type" name="businessType" state={fieldState("businessType")}>
                  <select
                    value={form.businessType}
                    onChange={e => set("businessType", e.target.value)}
                    onBlur={() => blur("businessType")}
                    style={fieldBoxStyle(fieldState("businessType").status)}
                  >
                    <option value="">Select type</option>
                    {["Proprietorship", "Partnership", "LLP", "Private Limited", "Public Limited", "Trust / NGO", "Other"].map(value => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Industry" name="industry" state={fieldState("industry")}>
                    <select
                      value={INDUSTRIES.includes(form.industry) ? form.industry : form.industry ? "Other" : ""}
                      onChange={e => set("industry", e.target.value)}
                      onBlur={() => blur("industry")}
                      style={fieldBoxStyle(fieldState("industry").status)}
                    >
                      <option value="">Select your industry</option>
                      {INDUSTRIES.map(value => <option key={value} value={value}>{value}</option>)}
                    </select>
                </Field>
              </div>
              <div style={grid}>
                <Field label="Business website" optional name="businessWebsite" state={fieldState("businessWebsite")}>
                  <input
                    type="url"
                    value={form.businessWebsite}
                    onChange={e => set("businessWebsite", e.target.value)}
                    onBlur={() => blur("businessWebsite")}
                    placeholder="https://example.com"
                    style={fieldBoxStyle(fieldState("businessWebsite").status)}
                  />
                </Field>
                <Field label="GSTIN / tax ID" optional name="gstin" state={fieldState("gstin")}>
                  <input
                    value={form.gstin}
                    onChange={e => set("gstin", e.target.value)}
                    onBlur={() => blur("gstin")}
                    style={fieldBoxStyle(fieldState("gstin").status)}
                  />
                </Field>
              </div>
              </>}

              {step === 2 && <>
              <SectionTitle number="3" title="Business location" />
              <div style={grid}>
                <Field label="Country" name="country" state={fieldState("country")}>
                  <select
                    value={form.country}
                    onChange={e => setForm(current => ({ ...current, country: e.target.value, state: "", billingCity: "" }))}
                    onBlur={() => blur("country")}
                    style={fieldBoxStyle(fieldState("country").status)}
                  >
                    {BUSINESS_LOCATIONS.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}
                  </select>
                </Field>
                <Field label="State / region" name="state" state={fieldState("state")}>
                  <select
                    value={subdivisionSelection}
                    onChange={e => {
                      const value = e.target.value
                      setForm(current => ({
                        ...current,
                        state: value === OTHER_LOCATION ? (selectedSubdivision ? "" : current.state) : value,
                        billingCity: "",
                      }))
                      setTouched(current => ({ ...current, state: true, billingCity: false }))
                    }}
                    onBlur={() => blur("state")}
                    style={fieldBoxStyle(fieldState("state").status)}
                  >
                    <option value="">Select a state or region</option>
                    {subdivisionNames.map(name => <option key={name} value={name}>{name}</option>)}
                    <option value={OTHER_LOCATION}>Other / not listed</option>
                  </select>
                </Field>
              </div>
              {subdivisionSelection === OTHER_LOCATION && (
                <Field label="Enter state / region" name="state" state={fieldState("state")}>
                  <input
                    value={form.state}
                    onChange={e => set("state", e.target.value)}
                    onBlur={() => blur("state")}
                    style={fieldBoxStyle(fieldState("state").status)}
                  />
                </Field>
              )}
              <Field label="Registered business address" name="billingAddress" state={fieldState("billingAddress")}>
                <input
                  value={form.billingAddress}
                  onChange={e => set("billingAddress", e.target.value)}
                  onBlur={() => blur("billingAddress")}
                  style={fieldBoxStyle(fieldState("billingAddress").status)}
                />
              </Field>
              <div style={grid}>
                <Field label="City" name="billingCity" state={fieldState("billingCity")}>
                  <select
                    value={citySelection}
                    disabled={subdivisionSelection !== OTHER_LOCATION && !selectedSubdivision}
                    onChange={e => {
                      const value = e.target.value
                      set("billingCity", value === OTHER_LOCATION ? (selectedCity ? "" : form.billingCity) : value)
                    }}
                    onBlur={() => blur("billingCity")}
                    style={fieldBoxStyle(fieldState("billingCity").status)}
                  >
                    <option value="">{selectedSubdivision ? "Select a city" : "Select a state first"}</option>
                    {cityNames.map(name => <option key={name} value={name}>{name}</option>)}
                    <option value={OTHER_LOCATION}>Other / not listed</option>
                  </select>
                </Field>
                {citySelection === OTHER_LOCATION && (
                  <Field label="Enter city" name="billingCity" state={fieldState("billingCity")}>
                    <input
                      value={form.billingCity}
                      onChange={e => set("billingCity", e.target.value)}
                      onBlur={() => blur("billingCity")}
                      style={fieldBoxStyle(fieldState("billingCity").status)}
                    />
                  </Field>
                )}
                <Field label="Postal code" name="billingPostalCode" state={fieldState("billingPostalCode")}>
                  <input
                    value={form.billingPostalCode}
                    onChange={e => set("billingPostalCode", e.target.value)}
                    onBlur={() => blur("billingPostalCode")}
                    style={fieldBoxStyle(fieldState("billingPostalCode").status)}
                  />
                </Field>
              </div>

              </>}

              {step === 3 && <>
              <SectionTitle number="4" title="What do you need for your WABA?" />
              <div style={{ display: "grid", gap: 9 }}>
                <Choice
                  checked={form.wabaIntent === "CREATE_OR_SELECT"}
                  title="Create a new or select an existing WABA"
                  body="Use Meta Embedded Signup to create or connect your WhatsApp Business Account."
                  onClick={() => set("wabaIntent", "CREATE_OR_SELECT")}
                />
                <Choice
                  checked={form.wabaIntent === "MIGRATE"}
                  title="Migrate WABA to ZKWAConnect"
                  body="Move an existing WhatsApp number from another provider without losing the number."
                  onClick={() => set("wabaIntent", "MIGRATE")}
                />
                <Choice
                  checked={form.wabaIntent === "ISSUE_HELP"}
                  title="I have a WABA issue"
                  body="Request help with access, restrictions, number conflicts, verification or provider locks."
                  onClick={() => set("wabaIntent", "ISSUE_HELP")}
                />
              </div>
              <Field label="Do you already have a Meta Business Portfolio?" name="hasMetaPortfolio" state={fieldState("hasMetaPortfolio")}>
                <select
                  value={form.hasMetaPortfolio}
                  onChange={e => set("hasMetaPortfolio", e.target.value)}
                  style={fieldBoxStyle(fieldState("hasMetaPortfolio").status)}
                >
                  <option value="UNSURE">Not sure</option>
                  <option value="YES">Yes</option>
                  <option value="NO">No, I need to create one</option>
                </select>
              </Field>

              {form.wabaIntent === "MIGRATE" && (
                <div style={{ ...grid, background: "#f0fdf4", padding: 14, borderRadius: 10, border: "1px solid #bbf7d0" }}>
                  <Field label="Current WABA provider" name="currentProvider" state={fieldState("currentProvider")}>
                    <select
                      value={form.currentProvider}
                      onChange={e => set("currentProvider", e.target.value)}
                      onBlur={() => blur("currentProvider")}
                      style={fieldBoxStyle(fieldState("currentProvider").status)}
                    >
                      <option value="">Select provider</option>
                      {["AiSensy", "Interakt", "WATI", "Twilio", "Gupshup", "360dialog", "Meta Direct", "Other"].map(value => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="WhatsApp number to migrate" name="migrationPhone" state={fieldState("migrationPhone")}>
                    <input
                      type="tel"
                      value={form.migrationPhone}
                      onChange={e => set("migrationPhone", e.target.value)}
                      onBlur={() => blur("migrationPhone")}
                      placeholder="+91…"
                      style={fieldBoxStyle(fieldState("migrationPhone").status)}
                    />
                  </Field>
                  <Field label="Existing WABA ID" optional name="existingWabaId" state={fieldState("existingWabaId")}>
                    <input
                      value={form.existingWabaId}
                      onChange={e => set("existingWabaId", e.target.value)}
                      onBlur={() => blur("existingWabaId")}
                      style={fieldBoxStyle(fieldState("existingWabaId").status)}
                    />
                  </Field>
                </div>
              )}

              {form.wabaIntent === "ISSUE_HELP" && (
                <div style={{ display: "grid", gap: 12, background: "#fff7ed", padding: 14, borderRadius: 10, border: "1px solid #fed7aa" }}>
                  <Field label="Issue type" name="issueType" state={fieldState("issueType")}>
                    <select
                      value={form.issueType}
                      onChange={e => set("issueType", e.target.value)}
                      onBlur={() => blur("issueType")}
                      style={fieldBoxStyle(fieldState("issueType").status)}
                    >
                      <option value="">Select issue</option>
                      <option>Access or permissions</option>
                      <option>Number already registered</option>
                      <option>Previous provider lock</option>
                      <option>WABA disabled or restricted</option>
                      <option>Business verification</option>
                      <option>Payment or quality issue</option>
                      <option>Other</option>
                    </select>
                  </Field>
                  <Field label="Describe the issue" name="issueDetails" state={fieldState("issueDetails")}>
                    <textarea
                      rows={3}
                      value={form.issueDetails}
                      onChange={e => set("issueDetails", e.target.value)}
                      onBlur={() => blur("issueDetails")}
                      style={{ ...fieldBoxStyle(fieldState("issueDetails").status), resize: "vertical" }}
                    />
                  </Field>
                </div>
              )}

              </>}

              {step === 4 && <>
              <SectionTitle number="5" title="Owner login" />
              <button
                type="button"
                disabled={loading}
                onClick={startGoogleSignup}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, border: "1.5px solid #cbd5e1", borderRadius: 10, padding: 11, background: "#fff", color: "#1e293b", fontSize: 13, fontWeight: 800, cursor: "pointer" }}
              >
                <GoogleIcon /> Verify owner and continue with Google
              </button>
              <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 10, fontWeight: 800, color: "#94a3b8" }}>
                <span style={{ height: 1, background: "#e2e8f0", flex: 1 }} />OR CREATE LOGIN CREDENTIALS
                <span style={{ height: 1, background: "#e2e8f0", flex: 1 }} />
              </div>
              <div style={grid}>
                <Field label="Password" name="password" state={fieldState("password")}>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={e => set("password", e.target.value)}
                    onBlur={() => blur("password")}
                    style={fieldBoxStyle(fieldState("password").status)}
                  />
                </Field>
                <Field label="Confirm password" name="confirmPassword" state={fieldState("confirmPassword")}>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={e => set("confirmPassword", e.target.value)}
                    onBlur={() => blur("confirmPassword")}
                    style={fieldBoxStyle(fieldState("confirmPassword").status)}
                  />
                </Field>
              </div>
              <div style={grid}>
                <Field label="Expected monthly messages" name="expectedVolume" state={fieldState("expectedVolume")}>
                  <select
                    value={form.expectedVolume}
                    onChange={e => set("expectedVolume", e.target.value)}
                    style={fieldBoxStyle(fieldState("expectedVolume").status)}
                  >
                    <option value="UNDER_1K">Under 1,000</option>
                    <option value="1K_10K">1,000–10,000</option>
                    <option value="10K_100K">10,000–100,000</option>
                    <option value="OVER_100K">More than 100,000</option>
                  </select>
                </Field>
                <Field label="Automation goal" optional name="message" state={fieldState("message")}>
                  <input
                    maxLength={600}
                    value={form.message}
                    onChange={e => set("message", e.target.value)}
                    onBlur={() => blur("message")}
                    style={fieldBoxStyle(fieldState("message").status)}
                  />
                </Field>
              </div>
              <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.companyFax} onChange={e => set("companyFax", e.target.value)} style={{ display: "none" }} />
              <Turnstile onToken={token => set("turnstileToken", token)} />

              <div data-field="acceptTerms">
                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    fontSize: 12,
                    color: termsState.status === "error" ? "#991b1b" : termsState.status === "valid" ? "#14532d" : "#64748b",
                    lineHeight: 1.45,
                    padding: "10px 12px",
                    borderRadius: 9,
                    border: termsState.status === "error"
                      ? "1.5px solid #dc2626"
                      : termsState.status === "valid"
                      ? "1.5px solid #16a34a"
                      : "1.5px solid #dbe4ea",
                    background: termsState.status === "error"
                      ? "#fef2f2"
                      : termsState.status === "valid"
                      ? "#f0fdf4"
                      : "#f8fafc",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.acceptTerms}
                    onChange={e => set("acceptTerms", e.target.checked)}
                    style={{ marginTop: 2 }}
                  />
                  <span>
                    I agree to the{" "}
                    <a href="/terms-of-service" target="_blank" style={{ color: "#075e54", fontWeight: 700 }}>
                      Terms
                    </a>{" "}
                    and{" "}
                    <a href="/privacy-policy" target="_blank" style={{ color: "#075e54", fontWeight: 700 }}>
                      Privacy Policy
                    </a>
                    . <span aria-hidden="true" style={{ color: "#dc2626", fontWeight: 800 }}>*</span>
                  </span>
                </label>
                {termsState.error && (
                  <span role="alert" style={{ display: "block", marginTop: 5, fontSize: 11.5, fontWeight: 600, color: "#b91c1c" }}>
                    {termsState.error}
                  </span>
                )}
              </div>

              {error && (
                <div role="alert" style={{ background: "#fef2f2", border: "1.5px solid #dc2626", borderRadius: 10, padding: "11px 13px", fontSize: 12.5, fontWeight: 600, color: "#991b1b" }}>
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                style={{ border: 0, borderRadius: 10, padding: 13, background: "#075e54", color: "#fff", fontFamily: "Sora,sans-serif", fontSize: 14, fontWeight: 800, cursor: "pointer", opacity: loading ? .7 : 1 }}
              >
                {loading ? "Creating workspace…" : "Create login and continue to WABA setup →"}
              </button>
              </>}
              <div className="registration-step-actions">
                {step > 0 && <button type="button" className="registration-back" onClick={() => { setError(""); setStep(current => Math.max(0, current - 1)); window.scrollTo({ top: 0, behavior: "smooth" }) }}>← Back</button>}
                {step < registrationSteps.length - 1 && <button type="button" className="registration-next" onClick={continueToNextStep}>Continue <span aria-hidden="true">→</span></button>}
              </div>
            </form>
            </div>
          </section>
        </div>
        <style jsx>{`
          @keyframes registrationEnter{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
          .registration-step-panel{animation:registrationEnter .32s ease both}
          .registration-progress{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:0 0 22px}
          .registration-progress-step{position:relative;display:flex;align-items:center;gap:8px;color:#94a3b8;font-size:11px;font-weight:800}
          .registration-progress-step:before{content:"";position:absolute;top:13px;left:30px;right:-5px;height:2px;background:#e2e8f0;z-index:0}
          .registration-progress-step:last-child:before{display:none}
          .registration-progress-step span{z-index:1;display:grid;place-items:center;width:27px;height:27px;border:2px solid #cbd5e1;border-radius:50%;background:#fff;font-size:11px}
          .registration-progress-step.is-active{color:#075e54}.registration-progress-step.is-active span{border-color:#25D366;background:#25D366;color:#064e3b}
          .registration-progress-step small{line-height:1.2}
          .registration-step-heading{display:flex;justify-content:space-between;align-items:center;margin:0 0 18px;padding:15px 16px;border:1px solid #d9eee5;border-radius:13px;background:linear-gradient(120deg,#f0fdf4,#f8fffb)}
          .registration-step-heading span:first-child{font-size:9px;font-weight:900;letter-spacing:.12em;color:#15803d}
          .registration-step-heading h3{margin:4px 0 2px;font:700 18px Sora,sans-serif;color:#0f172a}.registration-step-heading p{margin:0;font-size:12px;color:#64748b}
          .registration-step-count{font-size:12px;font-weight:900;color:#075e54}
          .registration-step-actions{display:flex;justify-content:space-between;gap:10px;margin-top:6px}
          .registration-back,.registration-next{border-radius:10px;padding:12px 17px;font-size:13px;font-weight:800;cursor:pointer}
          .registration-back{border:1px solid #cbd5e1;background:#fff;color:#334155}.registration-next{margin-left:auto;border:0;background:#075e54;color:#fff;box-shadow:0 7px 16px #075e5426;transition:transform .18s,box-shadow .18s}.registration-next:hover{transform:translateY(-1px);box-shadow:0 10px 20px #075e5435}
          @media(max-width:760px){.registration-layout{grid-template-columns:1fr!important}.registration-layout>section:first-child{position:static!important}.registration-progress-step{justify-content:center}.registration-progress-step small{display:none}.registration-progress-step:before{left:calc(50% + 17px);right:calc(-50% + 17px)}}
          @media(prefers-reduced-motion:reduce){.registration-step-panel{animation:none}.registration-next{transition:none}}
        `}</style>
      </div>
    </main>
  )
}

function Field({
  label,
  name,
  optional = false,
  state,
  children,
}: {
  label: string
  name: string
  optional?: boolean
  state: { status: FieldStatus; error: string }
  children: React.ReactNode
}) {
  return (
    <label style={labelStyle} data-field={name}>
      <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span>
          {label}
          {!optional ? (
            <span aria-hidden="true" style={{ color: "#dc2626", marginLeft: 3 }}>*</span>
          ) : (
            <span style={{ fontWeight: 500, color: "#94a3b8" }}> (optional)</span>
          )}
        </span>
        {state.status === "valid" && (
          <span style={{ fontSize: 10.5, fontWeight: 800, color: "#15803d" }}>✓ Valid</span>
        )}
        {state.status === "error" && (
          <span style={{ fontSize: 10.5, fontWeight: 800, color: "#dc2626" }}>✕ Fix</span>
        )}
      </span>
      {children}
      {state.error && (
        <span role="alert" style={{ display: "block", marginTop: 5, fontSize: 11.5, fontWeight: 600, color: "#b91c1c" }}>
          {state.error}
        </span>
      )}
    </label>
  )
}

function SectionTitle({ number, title }: { number: string; title: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 4, borderBottom: "1px solid #eef2f7", paddingBottom: 8 }}>
      <span style={{ width: 24, height: 24, borderRadius: "50%", background: "#075e54", color: "#fff", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 900 }}>
        {number}
      </span>
      <strong style={{ fontFamily: "Sora,sans-serif", color: "#0f172a", fontSize: 14 }}>{title}</strong>
    </div>
  )
}

function Choice({ checked, title, body, onClick }: { checked: boolean; title: string; body: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ display: "flex", textAlign: "left", gap: 11, padding: 13, borderRadius: 10, border: `1.5px solid ${checked ? "#16a34a" : "#dbe4ea"}`, background: checked ? "#f0fdf4" : "#fff", cursor: "pointer" }}
    >
      <span style={{ width: 18, height: 18, marginTop: 1, borderRadius: "50%", border: `5px solid ${checked ? "#075e54" : "#cbd5e1"}`, boxSizing: "border-box", flexShrink: 0 }} />
      <span>
        <strong style={{ display: "block", fontSize: 13, color: "#0f172a" }}>{title}</strong>
        <span style={{ display: "block", fontSize: 11, color: "#64748b", lineHeight: 1.45, marginTop: 2 }}>{body}</span>
      </span>
    </button>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09A6.7 6.7 0 0 1 5.49 12c0-.73.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.85z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  )
}
