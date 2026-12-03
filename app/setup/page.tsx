"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"

const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 8, padding: "11px 12px", fontSize: 14, marginTop: 5 }
type SetupStatus = { setupRequired: boolean; databaseReady: boolean; schemaReady: boolean; setupKeyConfigured: boolean; databaseStatus: string; databaseMessage: string; ownerDefaults?: { name?: string; email?: string }; superAdminPasswordConfigured?: boolean }

export default function InitialSetupPage() {
  const router = useRouter()
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [form, setForm] = useState({ installationKey: "", name: "", email: "", password: "" })
  const [dbForm, setDbForm] = useState({ host: "", port: "3306", database: "", user: "", password: "" })
  const [dbSettingsLoaded, setDbSettingsLoaded] = useState(false)
  const [serverPasswordConfigured, setServerPasswordConfigured] = useState(false)
  const [dbTest, setDbTest] = useState({ busy: false, message: "", ok: false })
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  const checkStatus = useCallback(async () => {
    setStatus(null)
    setError("")
    try {
      const response = await fetch("/api/setup", { cache: "no-store" })
      const body = await response.json()
      setStatus(body)
      setForm(current => ({ ...current, name: current.name || body.ownerDefaults?.name || "", email: current.email || body.ownerDefaults?.email || "" }))
    } catch { setError("Could not check installation or database status.") }
  }, [])
  useEffect(() => { void checkStatus() }, [checkStatus])

  async function loadDatabaseSettings() {
    setDbTest({ busy: true, message: "Loading server database settings…", ok: false })
    try {
      const response = await fetch("/api/setup/connection-settings", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ installationKey: form.installationKey }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load server database settings.")
      setDbForm(current => ({ ...current, host: body.settings.host || "", port: String(body.settings.port || 3306), database: body.settings.database || "", user: body.settings.user || "", password: "" }))
      setServerPasswordConfigured(Boolean(body.settings.passwordConfigured))
      setDbSettingsLoaded(true)
      setDbTest({ busy: false, message: "Server database settings loaded. Review or edit them, then run the direct connection test.", ok: true })
    } catch (reason) {
      setDbSettingsLoaded(false)
      setDbTest({ busy: false, message: reason instanceof Error ? reason.message : "Could not load server database settings.", ok: false })
    }
  }

  async function testDatabase(event: React.FormEvent) {
    event.preventDefault()
    setDbTest({ busy: true, message: "Testing MySQL connection…", ok: false })
    try {
      const response = await fetch("/api/setup/test-connection", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ installationKey: form.installationKey, host: dbForm.host, port: Number(dbForm.port), database: dbForm.database, user: dbForm.user, password: dbForm.password }) })
      const body = await response.json()
      setDbTest({ busy: false, message: body.message || body.error || "MySQL connection test failed.", ok: response.ok && Boolean(body.ok) })
      setDbForm(current => ({ ...current, password: "" }))
    } catch { setDbTest({ busy: false, message: "Could not run the connection test.", ok: false }) }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError("")
    try {
      const response = await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Installation failed.")
      router.replace(body.next || "/admin/login")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Installation failed."); setSaving(false) }
  }

  if (status && !status.setupRequired) return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui", background: "#f8fafc", padding: 20 }}><section style={{ maxWidth: 500, background: "white", padding: 30, borderRadius: 14, boxShadow: "0 10px 35px #0f172a18" }}><h1>Installation already complete</h1><p>The first Super Admin has already been created. Database changes are available after administrator sign-in.</p><a href="/admin/login">Open administrator login →</a></section></main>

  return <main style={{ minHeight: "100vh", background: "linear-gradient(145deg,#081c32,#075e54)", display: "grid", placeItems: "center", padding: 20, fontFamily: "DM Sans,system-ui,sans-serif" }}><section style={{ width: "100%", maxWidth: 560, background: "white", padding: 30, borderRadius: 16, boxShadow: "0 24px 64px #0005" }}>
    <div style={{ fontWeight: 900, fontSize: 11, color: "#075e54", letterSpacing: ".08em" }}>ZKWACONNECT · FIRST-RUN INSTALLER</div>
    <h1 style={{ margin: "8px 0", color: "#0f172a", fontSize: 25 }}>Install database and create owner</h1>
    <p style={{ color: "#475569", fontSize: 13, lineHeight: 1.55 }}>This page is available only until the first Super Admin is created. It creates the MySQL schema, initial plans, and your owner login.</p>
    <div role="status" aria-live="polite" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, background: !status ? "#f8fafc" : status.databaseReady ? "#ecfdf5" : "#fef2f2", color: !status ? "#475569" : status.databaseReady ? "#166534" : "#991b1b", padding: 12, borderRadius: 8, margin: "16px 0" }}>
      <div><strong>Live MySQL connection:</strong> {status?.databaseMessage || "Checking configured DATABASE_URL…"}</div>
      <button type="button" onClick={() => void checkStatus()} disabled={!status} style={{ flexShrink: 0, border: "1px solid currentColor", borderRadius: 6, background: "transparent", color: "inherit", padding: "6px 9px", cursor: status ? "pointer" : "wait" }}>Check again</button>
    </div>

    {status?.setupKeyConfigured && status.setupRequired && <section style={{ display: "grid", gap: 10, padding: 14, marginBottom: 16, border: "1px solid #dbe4ef", borderRadius: 10, background: "#f8fafc" }}>
      <strong style={{ color: "#0f172a", fontSize: 14 }}>MySQL connection inputs</strong>
      <p style={{ margin: 0, color: "#475569", fontSize: 12, lineHeight: 1.5 }}>Enter the installation key to load the server’s host, port, database and username. The password stays protected on the server; leave the password field blank to test that configured password, or enter a corrected raw password for this test. A successful test does not change GoDaddy&apos;s DATABASE_URL.</p>
      <div style={{ display: "flex", gap: 8 }}><input aria-label="Installation key for database settings" type="password" autoComplete="off" value={form.installationKey} onChange={event => { setForm({ ...form, installationKey: event.target.value }); setDbSettingsLoaded(false) }} placeholder="Installation key" style={{ ...field, marginTop: 0 }} /><button type="button" onClick={() => void loadDatabaseSettings()} disabled={!form.installationKey || dbTest.busy} style={{ flexShrink: 0, border: 0, borderRadius: 7, background: "#334155", color: "white", padding: "9px 13px", fontWeight: 700, opacity: !form.installationKey || dbTest.busy ? .6 : 1 }}>Load server settings</button></div>
      {dbSettingsLoaded && <form onSubmit={testDatabase} style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 9 }}>
          <label style={{ fontSize: 11 }}>DB host<input required value={dbForm.host} onChange={event => setDbForm({ ...dbForm, host: event.target.value })} style={field} /></label>
          <label style={{ fontSize: 11 }}>Port<input required type="number" min="1" max="65535" value={dbForm.port} onChange={event => setDbForm({ ...dbForm, port: event.target.value })} style={field} /></label>
          <label style={{ fontSize: 11 }}>Database<input required value={dbForm.database} onChange={event => setDbForm({ ...dbForm, database: event.target.value })} style={field} /></label>
          <label style={{ fontSize: 11 }}>DB username<input required value={dbForm.user} onChange={event => setDbForm({ ...dbForm, user: event.target.value })} style={field} /></label>
        </div>
        <label style={{ fontSize: 11 }}>DB password<input type="password" autoComplete="off" value={dbForm.password} onChange={event => setDbForm({ ...dbForm, password: event.target.value })} placeholder={serverPasswordConfigured ? "Configured on server — leave blank to test it" : "Enter MySQL password"} style={field} /></label>
        <button type="submit" disabled={dbTest.busy} style={{ justifySelf: "start", border: 0, borderRadius: 7, background: "#075e54", color: "white", padding: "9px 13px", fontWeight: 700, cursor: dbTest.busy ? "wait" : "pointer" }}>{dbTest.busy ? "Testing…" : "Test these MySQL details"}</button>
      </form>}
      {dbTest.message && <p role="status" style={{ margin: 0, color: dbTest.ok ? "#166534" : "#991b1b", fontSize: 12 }}>{dbTest.message}</p>}
    </section>}

    {!status ? <p>Checking installation status…</p> : !status.setupKeyConfigured ? <p style={{ color: "#b45309", background: "#fffbeb", padding: 12, borderRadius: 8 }}>Set a random 32+ character <code>INITIAL_SETUP_TOKEN</code> in the protected GoDaddy environment, restart Node.js, then reload this page.</p> : !status.databaseReady ? <p style={{ color: "#991b1b", background: "#fef2f2", padding: 12, borderRadius: 8 }}>After the connection test succeeds, update GoDaddy&apos;s protected <code>DATABASE_URL</code> with the corrected values and restart Node.js. Then select <strong>Check again</strong>. The setup form unlocks when the running app connects successfully.</p> : <form onSubmit={submit} style={{ display: "grid", gap: 13 }}>
      <label>Installation key<input required type="password" value={form.installationKey} onChange={event => setForm({ ...form, installationKey: event.target.value })} style={field} /></label>
      <label>Super Admin name<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} style={field} /></label>
      <label>Super Admin email<input required type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} style={field} /></label>
      <label>Super Admin password <small>(minimum 12 characters)</small><input required={!status.superAdminPasswordConfigured} minLength={status.superAdminPasswordConfigured ? undefined : 12} disabled={Boolean(status.superAdminPasswordConfigured)} placeholder={status.superAdminPasswordConfigured ? "Configured securely on the server" : "Enter a password"} type="password" autoComplete="new-password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} style={{ ...field, background: status.superAdminPasswordConfigured ? "#f8fafc" : "white" }} />{status.superAdminPasswordConfigured && <small style={{ display: "block", marginTop: 5, color: "#64748b" }}>The server will hash its protected environment password. It is not sent to this page.</small>}</label>
      {error && <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p>}
      <button disabled={saving} style={{ border: 0, borderRadius: 8, background: "#075e54", color: "white", padding: 12, fontWeight: 800 }}>{saving ? "Installing…" : "Install and create Super Admin"}</button>
    </form>}
  </section></main>
}
