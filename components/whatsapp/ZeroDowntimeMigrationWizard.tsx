"use client"

import React, { useState, useEffect } from "react"

type PresetClient = {
  id: string
  name: string
  email: string
  phone: string
  cleanPhone: string
  currentBsp: string
  sourcePortfolioId: string
  notes: string
}

export default function ZeroDowntimeMigrationWizard({
  organizationId,
  onMigrationSuccess,
  initialClientName = "",
  initialPhone = "",
  initialProvider = "",
  initialWabaId = "",
  initialCountryCode = "91",
}: {
  organizationId?: string
  onMigrationSuccess?: () => void
  initialClientName?: string
  initialPhone?: string
  initialProvider?: string
  initialWabaId?: string
  initialCountryCode?: string
}) {
  const [presets, setPresets] = useState<PresetClient[]>([])
  const hasRegistrationDraft = Boolean(initialClientName || initialPhone || initialProvider || initialWabaId)
  const [selectedPresetId, setSelectedPresetId] = useState<string>("custom")
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Form State
  const [clientName, setClientName] = useState(initialClientName)
  const [phoneNumber, setPhoneNumber] = useState(initialPhone)
  const [wabaId, setWabaId] = useState(initialWabaId)
  const [businessId, setBusinessId] = useState("")
  const [currentBsp, setCurrentBsp] = useState(initialProvider || "OTHER")
  const [codeMethod, setCodeMethod] = useState<"SMS" | "VOICE">("SMS")

  // Diagnostics & Execution State
  const [diagnostics, setDiagnostics] = useState<any>(null)
  const [otpSent, setOtpSent] = useState(false)
  const [otpCode, setOtpCode] = useState("")
  const [pinInput, setPinInput] = useState("")
  const [countryCode, setCountryCode] = useState(initialCountryCode)
  const [migrationAuthorized, setMigrationAuthorized] = useState(false)
  const [transferPhoneId, setTransferPhoneId] = useState("")
  const [migrationResult, setMigrationResult] = useState<any>(null)
  const [creatingWaba, setCreatingWaba] = useState(false)
  const [coexistenceResult, setCoexistenceResult] = useState<any>(null)

  const handleCreateNewWaba = async () => {
    setCreatingWaba(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch("/api/whatsapp/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_waba_and_phone",
          businessName: clientName || "New WhatsApp Business Account",
          phoneNumber: phoneNumber,
          displayName: clientName || "WhatsApp Business",
          pin: pinInput,
          countryCode,
          businessId: businessId || undefined,
          confirmProvisioning: migrationAuthorized,
        }),
      })
      const data = await res.json()
      if (res.ok) {
        setWabaId(data.wabaId)
        if (data.phoneNumberId) {
          setTransferPhoneId(data.phoneNumberId)
        }
        setNotice(data.message)
        setMigrationResult({
          message: data.message,
          wabaId: data.wabaId,
          phoneNumberId: data.phoneNumberId,
        })
        setStep(4)
        onMigrationSuccess?.()
      } else {
        setError(data.error || "Failed to create WABA in Meta. Please check your Meta connection.")
      }
    } catch (err: any) {
      setError(err.message || "Failed to create WABA.")
    } finally {
      setCreatingWaba(false)
    }
  }

  useEffect(() => {
    fetch("/api/whatsapp/migration")
      .then(res => res.json())
      .then(data => {
        if (data.presets) {
          setPresets(data.presets)
          const def = data.presets[0]
          if (def && !hasRegistrationDraft) {
            setSelectedPresetId(def.id)
            setClientName(def.name)
            setPhoneNumber(def.phone)
            setBusinessId(def.sourcePortfolioId)
            setCurrentBsp(def.currentBsp)
          }
        }
      })
      .catch(() => {})
  }, [hasRegistrationDraft])

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId)
    setError(null)
    setNotice(null)
    setDiagnostics(null)
    if (presetId === "custom") {
      setClientName("")
      setPhoneNumber("")
      setWabaId("")
      setBusinessId("")
      setCurrentBsp("OTHER")
      return
    }
    const found = presets.find(p => p.id === presetId)
    if (found) {
      setClientName(found.name)
      setPhoneNumber(found.phone)
      setBusinessId(found.sourcePortfolioId)
      setCurrentBsp(found.currentBsp)
    }
  }

  // 1. Run Pre-Check Diagnostics
  const handleRunPrecheck = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch("/api/whatsapp/migration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "precheck",
          phone: phoneNumber,
          wabaId: wabaId.trim() || undefined,
          businessId: businessId.trim() || undefined,
          currentBsp,
          countryCode,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setDiagnostics(json)
        setStep(2)
      } else {
        setError(json.error || "Pre-check diagnostic failed.")
      }
    } catch (err: any) {
      setError(err.message || "Failed to reach migration API.")
    } finally {
      setLoading(false)
    }
  }

  const handleCoexistenceCheck = async () => {
    if (!phoneNumber.trim()) return setError("Enter the WhatsApp Business App number first.")
    setLoading(true); setError(null); setNotice(null)
    try {
      const res = await fetch("/api/whatsapp/migration", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "coexistence_check", phone: phoneNumber, ownerAuthorized: true, businessAppStillActive: true }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || "Could not check coexistence readiness.")
      setCoexistenceResult(body)
      setNotice(body.message)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check coexistence readiness.")
    } finally { setLoading(false) }
  }

  // 2. Execute Zero-Downtime Partner Coexistence Link
  const handlePartnerLink = async () => {
    const targetWaba = wabaId || diagnostics?.metaWaba?.id
    const targetPhone = diagnostics?.metaPhone?.id
    if (!targetWaba || !targetPhone) {
      setError("Target WABA ID or Phone Number ID not resolved from Meta.")
      return
    }
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch("/api/whatsapp/migration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "partner_link",
          targetWabaId: targetWaba,
          targetPhoneId: targetPhone,
          phoneNumber,
          displayName: clientName,
          pin: pinInput,
          confirmPartnerLink: migrationAuthorized,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setMigrationResult(json)
        setNotice(json.message)
        setStep(4)
        onMigrationSuccess?.()
      } else {
        setError(json.error || "Failed to link partner WABA.")
      }
    } catch (err: any) {
      setError(err.message || "Partner linking failed.")
    } finally {
      setLoading(false)
    }
  }

  // 3. Request OTP for Cross-WABA Transfer
  const handleRequestOtp = async () => {
    const targetWaba = wabaId || diagnostics?.metaWaba?.id
    if (!targetWaba) {
      setError("Please specify the target WABA ID for the number transfer.")
      return
    }
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch("/api/whatsapp/migration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_otp",
          targetWabaId: targetWaba,
          phoneNumber,
          countryCode,
          displayName: clientName || "WhatsApp Business",
          codeMethod,
          confirmTransfer: migrationAuthorized,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setTransferPhoneId(json.phoneNumberId)
        setOtpSent(true)
        setNotice(json.message)
        setStep(3)
      } else {
        setError(json.error || "Failed to request migration OTP from Meta.")
      }
    } catch (err: any) {
      setError(err.message || "Failed to request OTP.")
    } finally {
      setLoading(false)
    }
  }

  // 4. Verify OTP & Finalize
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch("/api/whatsapp/migration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_otp",
          phoneNumberId: transferPhoneId,
          code: otpCode.trim(),
          pin: pinInput.trim(),
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setMigrationResult(json)
        setNotice(json.message)
        setStep(4)
        onMigrationSuccess?.()
      } else {
        setError(json.error || "Failed to verify migration OTP on Meta.")
      }
    } catch (err: any) {
      setError(err.message || "OTP verification failed.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: 12, padding: 20, color: "#e2e8f0" }}>
      {/* HEADER */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, borderBottom: "1px solid #1e293b", paddingBottom: 16, marginBottom: 20 }}>
        <div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(16,185,129,.15)", border: "1px solid rgba(16,185,129,.3)", padding: "3px 8px", borderRadius: 6, color: "#6ee7b7", fontSize: 11, fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>
            <span>🔄 Official Meta Tech Provider Migration Engine</span>
          </div>
          <h2 style={{ fontFamily: "Sora, sans-serif", fontSize: 18, fontWeight: 800, margin: 0, color: "#fff" }}>
            WABA Migration & Partner-Link Wizard
          </h2>
          <p style={{ fontSize: 12, color: "#94a3b8", margin: "4px 0 0" }}>
            Link an existing WABA as a partner or transfer an eligible phone number from another provider. Meta eligibility checks determine what can be preserved and whether a brief interruption is required.
          </p>
        </div>

        {/* STEPPER BADGES */}
        <div style={{ display: "flex", gap: 6 }}>
          {[
            { n: 1, label: "Client Info" },
            { n: 2, label: "Pre-Check" },
            { n: 3, label: "Transfer" },
            { n: 4, label: "Active" },
          ].map(s => (
            <div
              key={s.n}
              style={{
                padding: "4px 10px",
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                background: step === s.n ? "#2563eb" : step > s.n ? "#065f46" : "rgba(255,255,255,.05)",
                color: step === s.n ? "#fff" : step > s.n ? "#34d399" : "#64748b",
                border: "1px solid rgba(255,255,255,.1)",
              }}
            >
              {step > s.n ? "✓" : s.n}. {s.label}
            </div>
          ))}
        </div>
      </div>

      {/* ALERT NOTICES */}
      {error && (
        <div role="alert" style={{ background: "rgba(239,68,68,.15)", border: "1px solid rgba(239,68,68,.3)", color: "#fca5a5", borderRadius: 8, padding: "10px 14px", fontSize: 12, marginBottom: 16 }}>
          <strong>⚠️ Error:</strong> {error}
        </div>
      )}
      {notice && (
        <div role="status" style={{ background: "rgba(16,185,129,.15)", border: "1px solid rgba(16,185,129,.3)", color: "#6ee7b7", borderRadius: 8, padding: "10px 14px", fontSize: 12, marginBottom: 16 }}>
          {notice}
        </div>
      )}

      {/* STEP 1: CLIENT SELECTION & PROFILE FORM */}
      {step === 1 && (
        <form onSubmit={handleRunPrecheck} style={{ display: "grid", gap: 16 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#94a3b8", marginBottom: 6 }}>
              Quick-Select Incoming Client Preset (or Custom)
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
              {presets.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  style={{
                    textAlign: "left",
                    padding: 12,
                    borderRadius: 8,
                    border: selectedPresetId === p.id ? "2px solid #10b981" : "1px solid #334155",
                    background: selectedPresetId === p.id ? "rgba(16,185,129,.1)" : "#1e293b",
                    color: selectedPresetId === p.id ? "#fff" : "#cbd5e1",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13, color: selectedPresetId === p.id ? "#34d399" : "#fff" }}>
                    {p.name}
                  </div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{p.phone}</div>
                  <div style={{ fontSize: 10, color: "#fbbf24", marginTop: 4 }}>Current: {p.currentBsp}</div>
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleSelectPreset("custom")}
                style={{
                  textAlign: "left",
                  padding: 12,
                  borderRadius: 8,
                  border: selectedPresetId === "custom" ? "2px solid #2563eb" : "1px solid #334155",
                  background: selectedPresetId === "custom" ? "rgba(37,99,235,.1)" : "#1e293b",
                  color: selectedPresetId === "custom" ? "#fff" : "#cbd5e1",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 13 }}>➕ Custom Incoming Client</div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>Enter any number &amp; portfolio</div>
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 4 }}>
                Business / Client Name
              </label>
              <input
                type="text"
                required
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                placeholder="e.g. Sai Mangala Homecare Service"
                style={{ width: "100%", boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "8px 12px", color: "#fff", fontSize: 13 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 4 }}>
                WhatsApp Phone Number (with Country Code)
              </label>
              <input
                type="text"
                required
                value={phoneNumber}
                onChange={e => setPhoneNumber(e.target.value)}
                placeholder="e.g. +91 73580 12119"
                style={{ width: "100%", boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "8px 12px", color: "#fff", fontSize: 13 }}
              />
              <label style={{ display: "block", fontSize: 10, color: "#94a3b8", marginTop: 7 }}>Country calling code</label>
              <input value={countryCode} onChange={e => setCountryCode(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="91"
                style={{ width: 90, boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "7px 10px", color: "#fff", fontSize: 12 }} />
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 4 }}>
                Source Business Portfolio ID (Optional)
              </label>
              <input
                type="text"
                value={businessId}
                onChange={e => setBusinessId(e.target.value)}
                placeholder="e.g. 106443145765734"
                style={{ width: "100%", boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "8px 12px", color: "#fff", fontSize: 13 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 4 }}>
                Current Service Provider (BSP)
              </label>
              <select
                value={currentBsp}
                onChange={e => setCurrentBsp(e.target.value)}
                style={{ width: "100%", boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "8px 12px", color: "#fff", fontSize: 13 }}
              >
                <option value="Interakt">Interakt</option>
                <option value="AiSensy">AiSensy</option>
                <option value="Wati">Wati</option>
                <option value="Twilio">Twilio</option>
                <option value="Gupshup">Gupshup</option>
                <option value="Freelancer BM">Freelancer / Agency Business Portfolio</option>
                <option value="OTHER">Other / Self-Hosted Meta Cloud API</option>
              </select>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <button
              type="submit"
              disabled={loading || !phoneNumber}
              style={{ background: "#2563eb", color: "#fff", border: 0, borderRadius: 8, padding: "10px 20px", fontSize: 13, fontWeight: 800, cursor: loading ? "not-allowed" : "pointer" }}
            >
              {loading ? "Inspecting Meta Assets…" : "🔍 Run Pre-Check & Conflict Diagnostics →"}
            </button>
          </div>
        </form>
      )}

      {/* STEP 2: PRE-CHECK DIAGNOSTICS & PATH SELECTION */}
      {step === 2 && diagnostics && (
        <div style={{ display: "grid", gap: 16 }}>
          <div style={{ background: "#ecfdf5", border: "1px solid #86efac", borderRadius: 8, padding: 14, color: "#14532d", display: "grid", gap: 8 }}>
            <strong style={{ fontSize: 13 }}>Using WhatsApp Business App on this same number?</strong>
            <span style={{ fontSize: 12, lineHeight: 1.5 }}>Use official Meta Business App Coexistence first. It keeps the app active and does not transfer or deregister the number. Meta decides eligibility and sync behavior during Embedded Signup.</span>
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 11 }}><input type="checkbox" checked={migrationAuthorized} onChange={e => setMigrationAuthorized(e.target.checked)} />I am the owner or authorized administrator, and the WhatsApp Business App will remain active.</label>
            <button type="button" onClick={handleCoexistenceCheck} disabled={loading || !migrationAuthorized} style={{ width: "fit-content", background: "#047857", color: "#fff", border: 0, borderRadius: 6, padding: "8px 12px", fontWeight: 800, cursor: loading ? "not-allowed" : "pointer" }}>Check coexistence and continue to Meta</button>
            {coexistenceResult && <div style={{ fontSize: 11, background: "#fff", borderRadius: 6, padding: 8 }}>{coexistenceResult.message}{coexistenceResult.embeddedSignupReady && <> <a href={coexistenceResult.nextStep} style={{ fontWeight: 800, color: "#047857" }}>Open Meta connection →</a></>}</div>}
          </div>
          <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: 8, padding: 14 }}>
            <h4 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 800, color: "#fff" }}>
              Diagnostic Results for {diagnostics.formattedPhone}
            </h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
              <div style={{ background: "#0f172a", padding: 10, borderRadius: 6 }}>
                <span style={{ fontSize: 11, color: "#94a3b8", display: "block" }}>Local Database Status</span>
                <strong style={{ fontSize: 12, color: diagnostics.existingInDb ? "#fbbf24" : "#34d399" }}>
                  {diagnostics.existingInDb ? `Bound to: ${diagnostics.existingInDb.organization}` : "Ready for fresh binding"}
                </strong>
              </div>
              <div style={{ background: "#0f172a", padding: 10, borderRadius: 6 }}>
                <span style={{ fontSize: 11, color: "#94a3b8", display: "block" }}>Zkandhavel Partner Sharing</span>
                <strong style={{ fontSize: 12, color: diagnostics.isPartnerLinked ? "#34d399" : "#fbbf24" }}>
                  {diagnostics.isPartnerLinked ? "✓ Partner Asset Shared" : "Pending Approval"}
                </strong>
              </div>
              <div style={{ background: "#0f172a", padding: 10, borderRadius: 6 }}>
                <span style={{ fontSize: 11, color: "#94a3b8", display: "block" }}>Target Tech Provider</span>
                <strong style={{ fontSize: 12, color: "#60a5fa" }}>
                  ID: {diagnostics.techProviderId || "Not configured"}
                </strong>
              </div>
            </div>
          </div>

          <div style={{ background: "#fff7ed", color: "#7c2d12", border: "1px solid #fdba74", borderRadius: 8, padding: 12, display: "grid", gap: 10 }}>
            <strong style={{ fontSize: 12 }}>Migration authorization and security PIN</strong>
            <input value={pinInput} onChange={e => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" maxLength={6}
              placeholder="Choose a non-repeating 6-digit PIN" style={{ maxWidth: 280, border: "1px solid #fdba74", borderRadius: 6, padding: "9px 10px", fontSize: 13 }} />
            <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 11, lineHeight: 1.5 }}><input type="checkbox" checked={migrationAuthorized} onChange={e => setMigrationAuthorized(e.target.checked)} />
              I am authorized by the business owner to link or transfer this number. I understand the previous provider may need a separate, manual access-removal step after successful cutover.</label>
          </div>

          {/* TWO MIGRATION PATH CARDS */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {/* PATH A */}
            <div
              style={{
                background: "rgba(16,185,129,.06)",
                border: "2px solid #10b981",
                borderRadius: 10,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 11, background: "rgba(16,185,129,.2)", color: "#6ee7b7", padding: "3px 8px", borderRadius: 4, fontWeight: 800 }}>
                    RECOMMENDED WHEN ELIGIBLE
                  </span>
                </div>
                <h4 style={{ margin: "0 0 6px", fontSize: 14, fontWeight: 800, color: "#fff" }}>
                  Path A: Existing WABA Partner Access
                </h4>
                <p style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.5, margin: 0 }}>
                  Share an existing Cloud API WABA with the configured Tech Provider without moving the phone number.
                  This is different from WhatsApp Business App Coexistence above. No previous-provider access is removed automatically.
                </p>
                {wabaId ? (
                  <div style={{ marginTop: 12, fontSize: 11, color: "#94a3b8", background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.3)", borderRadius: 6, padding: "8px 10px" }}>
                    <span style={{ color: "#34d399", fontWeight: 700 }}>✓ Target WABA:</span> <code>{wabaId}</code>
                  </div>
                ) : (
                  <div style={{ marginTop: 12 }}>
                    <label style={{ fontSize: 11, color: "#94a3b8", display: "block", marginBottom: 4 }}>Enter Existing WABA ID:</label>
                    <input
                      type="text"
                      placeholder="e.g. 106443145765734"
                      value={wabaId}
                      onChange={e => setWabaId(e.target.value)}
                      style={{ width: "100%", boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "6px 10px", color: "#fff", fontSize: 12 }}
                    />

                    {/* HELPER FOR USERS WITHOUT AN EXISTING WABA */}
                    <div style={{ marginTop: 10, background: "rgba(59,130,246,0.1)", border: "1px solid rgba(59,130,246,0.3)", borderRadius: 8, padding: 10 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", marginBottom: 4 }}>
                        💡 Don&apos;t have a WABA ID from Meta yet?
                      </div>
                      <p style={{ fontSize: 10.5, color: "#94a3b8", lineHeight: 1.4, margin: "0 0 8px" }}>
                        No existing Meta IDs required. This creates a brand new WABA and provisions your phone number directly through Meta Graph API without leaving this application:
                      </p>
                      <button
                        type="button"
                        onClick={handleCreateNewWaba}
                        disabled={creatingWaba || pinInput.length !== 6 || !migrationAuthorized}
                        style={{
                          width: "100%",
                          background: "#2563eb",
                          color: "#fff",
                          border: 0,
                          borderRadius: 6,
                          padding: "9px 12px",
                          fontSize: 11.5,
                          fontWeight: 800,
                          cursor: creatingWaba ? "not-allowed" : "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          boxShadow: "0 2px 4px rgba(37,99,235,0.3)",
                        }}
                      >
                        <span>{creatingWaba ? "⏳" : "⚡"}</span>
                        <span>{creatingWaba ? "Creating WABA & Phone in Meta…" : "Create & Provision WABA + Phone in Meta (100% In-App)"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ marginTop: 16 }}>
                <button
                  type="button"
                  onClick={handlePartnerLink}
                  disabled={loading || !wabaId || pinInput.length !== 6 || !migrationAuthorized}
                  style={{ width: "100%", background: "#10b981", color: "#064e3b", border: 0, borderRadius: 8, padding: "10px 16px", fontWeight: 800, fontSize: 12, cursor: loading ? "not-allowed" : "pointer" }}
                >
                  {loading ? "Activating Partner Link…" : "Activate Existing WABA Partner Access"}
                </button>
              </div>
            </div>

            {/* PATH B */}
            <div
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: 10,
                padding: 16,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 11, background: "rgba(59,130,246,.2)", color: "#93c5fd", padding: "3px 8px", borderRadius: 4, fontWeight: 800 }}>
                    CROSS-BSP TRANSFER
                  </span>
                </div>
                <h4 style={{ margin: "0 0 6px", fontSize: 14, fontWeight: 800, color: "#fff" }}>
                  Path B: Official Number Transfer
                </h4>
                <p style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.5, margin: 0 }}>
                  Moves an eligible phone number to the selected WABA through Meta. This requires owner authorization and SMS or voice verification and may involve a brief cutover window.
                </p>
                <div style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ fontSize: 11, color: "#94a3b8" }}>Verification Method:</span>
                  <label style={{ fontSize: 12, color: "#fff", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <input type="radio" checked={codeMethod === "SMS"} onChange={() => setCodeMethod("SMS")} /> SMS
                  </label>
                  <label style={{ fontSize: 12, color: "#fff", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <input type="radio" checked={codeMethod === "VOICE"} onChange={() => setCodeMethod("VOICE")} /> Voice Call
                  </label>
                </div>
              </div>

              <div style={{ marginTop: 16 }}>
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={loading || !wabaId || pinInput.length !== 6 || !migrationAuthorized}
                  style={{ width: "100%", background: "#2563eb", color: "#fff", border: 0, borderRadius: 8, padding: "10px 16px", fontWeight: 800, fontSize: 12, cursor: loading ? "not-allowed" : "pointer" }}
                >
                  {loading ? "Requesting Meta Code…" : "📲 Request Migration OTP Code"}
                </button>
              </div>
            </div>
          </div>

          {/* META BUSINESS SUITE DEEP LINKS */}
          <div style={{ background: "rgba(0,0,0,.25)", border: "1px solid rgba(255,255,255,.08)", borderRadius: 8, padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#94a3b8", marginBottom: 6 }}>
              Direct Meta Business Suite Deep Links:
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <a
                href={diagnostics.deepLinks.partnerAssign}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#34d399", fontSize: 12, textDecoration: "none", fontWeight: 700, background: "rgba(16,185,129,.1)", padding: "4px 8px", borderRadius: 4 }}
              >
                1. Approve Zkandhavel Infotech Partner Invite ({diagnostics.techProviderId}) ↗
              </a>
              <a
                href={diagnostics.deepLinks.wabaSettings}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#60a5fa", fontSize: 12, textDecoration: "none", fontWeight: 700, background: "rgba(37,99,235,.1)", padding: "4px 8px", borderRadius: 4 }}
              >
                2. Open WhatsApp Manager Phone Numbers ↗
              </a>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-start" }}>
            <button
              type="button"
              onClick={() => setStep(1)}
              style={{ background: "transparent", color: "#94a3b8", border: "1px solid #334155", borderRadius: 6, padding: "6px 14px", fontSize: 12, cursor: "pointer" }}
            >
              ← Back to Client Info
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: OTP VERIFICATION (PATH B) */}
      {step === 3 && (
        <form onSubmit={handleVerifyOtp} style={{ display: "grid", gap: 16 }}>
          <div style={{ background: "rgba(37,99,235,.1)", border: "1px solid rgba(37,99,235,.3)", borderRadius: 8, padding: 14 }}>
            <h4 style={{ margin: "0 0 6px", fontSize: 14, fontWeight: 800, color: "#fff" }}>
              Enter Meta Verification Code
            </h4>
            <p style={{ margin: 0, fontSize: 12, color: "#cbd5e1" }}>
              Meta has sent a 6-digit code via {codeMethod} to <b>{phoneNumber}</b>. Enter it below along with your 6-digit Two-Step Verification PIN.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 4 }}>
                6-Digit Meta Verification Code
              </label>
              <input
                type="text"
                required
                maxLength={8}
                value={otpCode}
                onChange={e => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="6-digit code"
                style={{ width: "100%", boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "10px", color: "#fff", fontSize: 16, textAlign: "center", letterSpacing: "0.2em", fontWeight: 800 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#94a3b8", marginBottom: 4 }}>
                6-Digit Two-Step PIN for Cloud API
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={pinInput}
                onChange={e => setPinInput(e.target.value.replace(/\D/g, ""))}
                placeholder="Your 6-digit PIN"
                style={{ width: "100%", boxSizing: "border-box", background: "#1e293b", border: "1px solid #334155", borderRadius: 6, padding: "10px", color: "#fff", fontSize: 16, textAlign: "center", letterSpacing: "0.2em", fontWeight: 800 }}
              />
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => setStep(2)}
              style={{ background: "transparent", color: "#94a3b8", border: "1px solid #334155", borderRadius: 6, padding: "8px 14px", fontSize: 12, cursor: "pointer" }}
            >
              ← Back
            </button>
            <button
              type="submit"
              disabled={loading || otpCode.length < 6 || pinInput.length !== 6}
              style={{ background: "#10b981", color: "#064e3b", border: 0, borderRadius: 8, padding: "10px 20px", fontSize: 13, fontWeight: 800, cursor: loading ? "not-allowed" : "pointer" }}
            >
              {loading ? "Verifying & Transferring…" : "✓ Confirm Code & Complete Migration"}
            </button>
          </div>
        </form>
      )}

      {/* STEP 4: MIGRATION COMPLETE */}
      {step === 4 && migrationResult && (
        <div style={{ display: "grid", gap: 16, textAlign: "center", padding: "20px 0" }}>
          <div style={{ fontSize: 48 }}>🎉</div>
          <div>
            <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 18, fontWeight: 800, color: "#34d399", margin: "0 0 4px" }}>
              Migration Completed Successfully!
            </h3>
            <p style={{ fontSize: 13, color: "#cbd5e1", maxWidth: 500, margin: "0 auto" }}>
              {clientName} ({phoneNumber}) is now officially connected to Zkandhavel Infotech Private Limited.
            </p>
          </div>

          <div style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: 8, padding: 14, maxWidth: 500, margin: "0 auto", textAlign: "left" }}>
            <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4 }}>Active Connection Details:</div>
            <div style={{ fontSize: 12 }}>• WABA ID: <code>{migrationResult.wabaId}</code></div>
            <div style={{ fontSize: 12 }}>• Phone ID: <code>{migrationResult.phoneNumberId}</code></div>
            <div style={{ fontSize: 12 }}>• Status: <strong style={{ color: "#34d399" }}>{migrationResult.status}</strong></div>
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 10 }}>
            <button
              type="button"
              onClick={() => { setStep(1); setDiagnostics(null); setMigrationResult(null); }}
              style={{ background: "#1e293b", color: "#fff", border: "1px solid #334155", borderRadius: 8, padding: "10px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
            >
              Migrate Another Client
            </button>
            <a
              href="/app/inbox"
              style={{ background: "#25D366", color: "#052e2b", border: 0, borderRadius: 8, padding: "10px 18px", fontSize: 13, fontWeight: 800, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              Open Live Inbox →
            </a>
          </div>
        </div>
      )}
    </div>
  )
}
