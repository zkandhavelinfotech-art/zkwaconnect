"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"

const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 8, padding: "11px 12px", fontSize: 14, marginTop: 5 }
type SetupChecklist = { score: number; total: number; engine: string; steps: { id: string; number: number; title: string; ok: boolean }[] }
type SetupStatus = { setupRequired: boolean; databaseReady: boolean; schemaReady: boolean; setupKeyConfigured: boolean; databaseStatus: string; databaseMessage: string; ownerDefaults?: { name?: string; email?: string }; superAdminPasswordConfigured?: boolean; checklist?: SetupChecklist | null }

export default function InitialSetupPage() {
  const router = useRouter()
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [form, setForm] = useState({ installationKey: "", name: "", email: "", password: "" })
  const [dbForm, setDbForm] = useState({ host: "", port: "3306", database: "", user: "", password: "" })
  const [serverPasswordConfigured, setServerPasswordConfigured] = useState(false)
  const [dbTest, setDbTest] = useState({ busy: false, message: "", ok: false })
  const [backupConfirmed, setBackupConfirmed] = useState(false)
  const [schemaUpdate, setSchemaUpdate] = useState({ busy: false, message: "", ok: false })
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
  useEffect(() => {
    if (!status?.setupRequired) return
    let active = true
    void fetch("/api/setup/connection-settings", { cache: "no-store" }).then(response => response.json()).then(body => {
      if (!active || !body.settings) return
      setDbForm(current => ({ ...current, host: body.settings.host || "", port: String(body.settings.port || 3306), database: body.settings.database || "", user: body.settings.user || "" }))
      setServerPasswordConfigured(Boolean(body.settings.passwordConfigured))
    }).catch(() => undefined)
    return () => { active = false }
  }, [status?.setupRequired])

  async function testDatabase(event: React.FormEvent) {
    event.preventDefault()
    setDbTest({ busy: true, message: "Testing MySQL connection…", ok: false })
    try {
      const response = await fetch("/api/setup/test-connection", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", body: JSON.stringify({ host: dbForm.host, port: Number(dbForm.port), database: dbForm.database, user: dbForm.user, password: dbForm.password }) })
      const body = await response.json()
      setDbTest({ busy: false, message: body.message || body.error || "MySQL connection test failed.", ok: response.ok && Boolean(body.ok) })
    } catch { setDbTest({ busy: false, message: "Could not run the connection test.", ok: false }) }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError("")
    try {
      const response = await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, database: { ...dbForm, port: Number(dbForm.port) } }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Installation failed.")
      router.replace(body.next || "/admin/login")
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Installation failed."); setSaving(false) }
  }

  async function syncCurrentSchema(event: React.FormEvent) {
    event.preventDefault()
    setSchemaUpdate({ busy: true, message: "Synchronizing the current MySQL schema…", ok: false })
    try {
      const response = await fetch("/api/setup", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ action: "syncSchema", installationKey: form.installationKey, password: form.password, backupConfirmed }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Schema synchronization failed.")
      setSchemaUpdate({ busy: false, message: body.message || "MySQL schema synchronized to the current release.", ok: true })
      await checkStatus()
    } catch (reason) {
      setSchemaUpdate({ busy: false, message: reason instanceof Error ? reason.message : "Schema synchronization failed.", ok: false })
    }
  }

  if (status && !status.setupRequired) return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui", background: "#f8fafc", padding: 20 }}><section style={{ width: "100%", maxWidth: 560, background: "white", padding: 30, borderRadius: 14, boxShadow: "0 10px 35px #0f172a18" }}>
    <h1>Installation already complete</h1>
    <p>The first Super Admin has already been created. You can sign in, or synchronize the existing MySQL database to the current release schema below.</p>
    <a href="/admin/login">Open administrator login →</a>
    <form onSubmit={syncCurrentSchema} style={{ display: "grid", gap: 12, marginTop: 24, paddingTop: 18, borderTop: "1px solid #e2e8f0" }}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Update database schema</h2>
      <p style={{ fontSize: 12, lineHeight: 1.5, color: "#64748b", margin: 0 }}>This synchronizes the current MySQL Prisma schema using the release updater. It refuses destructive changes and does not create or change user accounts. It does not rewrite Prisma migration history.</p>
      {status.setupKeyConfigured && <label>Installation key<input type="password" autoComplete="off" value={form.installationKey} onChange={event => setForm({ ...form, installationKey: event.target.value })} style={field} /></label>}
      {status.superAdminPasswordConfigured && <label>Configured Super Admin password<input type="password" autoComplete="current-password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} style={field} /></label>}
      {!status.setupKeyConfigured && !status.superAdminPasswordConfigured && <p style={{ margin: 0, color: "#9a3412", fontSize: 12 }}>Configure an installation key or protected Super Admin password on the server to authorize schema updates.</p>}
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", color: "#334155", fontSize: 12 }}><input type="checkbox" checked={backupConfirmed} onChange={event => setBackupConfirmed(event.target.checked)} />I have a current MySQL backup and know how to restore it.</label>
      {schemaUpdate.message && <p role="status" style={{ color: schemaUpdate.ok ? "#166534" : schemaUpdate.busy ? "#475569" : "#991b1b", fontSize: 12, margin: 0 }}>{schemaUpdate.message}</p>}
      <button type="submit" disabled={schemaUpdate.busy || !backupConfirmed || (!status.setupKeyConfigured && !status.superAdminPasswordConfigured)} style={{ justifySelf: "start", border: 0, borderRadius: 8, background: "#075e54", color: "white", padding: "10px 14px", fontWeight: 800, cursor: schemaUpdate.busy ? "wait" : "pointer" }}>{schemaUpdate.busy ? "Updating schema…" : "Sync current MySQL schema"}</button>
      <a href="/admin/database" style={{ color: "#075e54", fontSize: 12, fontWeight: 700 }}>Open database release status →</a>
    </form>
  </section></main>

  return <main style={{ minHeight: "100vh", background: "linear-gradient(145deg,#081c32,#075e54)", display: "grid", placeItems: "center", padding: 20, fontFamily: "DM Sans,system-ui,sans-serif" }}><section style={{ width: "100%", maxWidth: 560, background: "white", padding: 30, borderRadius: 16, boxShadow: "0 24px 64px #0005" }}>
    <div style={{ fontWeight: 900, fontSize: 11, color: "#075e54", letterSpacing: ".08em" }}>ZKWACONNECT · FIRST-RUN INSTALLER</div>
    <h1 style={{ margin: "8px 0", color: "#0f172a", fontSize: 25 }}>Install database and create owner</h1>
    <p style={{ color: "#475569", fontSize: 13, lineHeight: 1.55 }}>This page is available only until the first Super Admin is created. It creates the MySQL schema, initial plans, and your owner login.</p>
    <div role="status" aria-live="polite" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, background: !status ? "#f8fafc" : status.databaseReady ? "#ecfdf5" : "#fef2f2", color: !status ? "#475569" : status.databaseReady ? "#166534" : "#991b1b", padding: 12, borderRadius: 8, margin: "16px 0" }}>
      <div><strong>Live MySQL connection:</strong> {status?.databaseMessage || "Checking configured DATABASE_URL…"}</div>
      <button type="button" onClick={() => void checkStatus()} disabled={!status} style={{ flexShrink: 0, border: "1px solid currentColor", borderRadius: 6, background: "transparent", color: "inherit", padding: "6px 9px", cursor: status ? "pointer" : "wait" }}>Check again</button>
    </div>

    {status?.checklist && (
      <section style={{ padding: 12, marginBottom: 16, border: "1px solid #e2e8f0", borderRadius: 10, background: "#f8fafc" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <strong style={{ fontSize: 12.5, color: "#0f172a" }}>Production Deployment Checklist Progress</strong>
          <span style={{ fontSize: 12, fontWeight: 800, color: (status.checklist.score + (dbTest.ok && !status.databaseReady ? 1 : 0)) === status.checklist.total ? "#15803d" : "#b45309" }}>
            {Math.min(status.checklist.total, status.checklist.score + (dbTest.ok && !status.databaseReady ? 1 : 0))}/{status.checklist.total}
          </span>
        </div>
        <div style={{ display: "grid", gap: 4 }}>
          {status.checklist.steps.map(step => {
            const passed = step.ok || (step.id === "mysql_connectivity" && dbTest.ok)
            return (
              <div key={step.id} style={{ fontSize: 11.5, color: passed ? "#15803d" : "#475569", display: "flex", gap: 6 }}>
                <span>{passed ? "✅" : "⬜"}</span>
                <span>{step.title}</span>
              </div>
            )
          })}
        </div>
      </section>
    )}

    {status?.setupRequired && <section style={{ display: "grid", gap: 10, padding: 14, marginBottom: 16, border: "1px solid #dbe4ef", borderRadius: 10, background: "#f8fafc" }}>
      <strong style={{ color: "#0f172a", fontSize: 14 }}>MySQL connection inputs</strong>
      <p style={{ margin: 0, color: "#475569", fontSize: 12, lineHeight: 1.5 }}>Enter the MySQL details shown in GoDaddy cPanel. Test the live connection here; the same settings will be used to create the schema and initial owner.</p>
      <form onSubmit={testDatabase} style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 9 }}>
          <label style={{ fontSize: 11 }}>DB host<input required value={dbForm.host} onChange={event => setDbForm({ ...dbForm, host: event.target.value })} style={field} /></label>
          <label style={{ fontSize: 11 }}>Port<input required type="number" min="1" max="65535" value={dbForm.port} onChange={event => setDbForm({ ...dbForm, port: event.target.value })} style={field} /></label>
          <label style={{ fontSize: 11 }}>Database<input required value={dbForm.database} onChange={event => setDbForm({ ...dbForm, database: event.target.value })} style={field} /></label>
          <label style={{ fontSize: 11 }}>DB username<input required value={dbForm.user} onChange={event => setDbForm({ ...dbForm, user: event.target.value })} style={field} /></label>
        </div>
        <label style={{ fontSize: 11 }}>DB password<input required={!serverPasswordConfigured} type="password" autoComplete="new-password" value={dbForm.password} onChange={event => setDbForm({ ...dbForm, password: event.target.value })} placeholder={serverPasswordConfigured ? "Configured on server — leave blank to test it" : "Enter MySQL password"} style={field} /></label>
        <button type="submit" disabled={dbTest.busy} style={{ justifySelf: "start", border: 0, borderRadius: 7, background: "#075e54", color: "white", padding: "9px 13px", fontWeight: 700, cursor: dbTest.busy ? "wait" : "pointer" }}>{dbTest.busy ? "Testing…" : "Test MySQL connection"}</button>
      </form>
      {dbTest.message && <p role="status" style={{ margin: 0, color: dbTest.ok ? "#166534" : "#991b1b", fontSize: 12 }}>{dbTest.message}</p>}
    </section>}

    {!status ? <p>Checking installation status…</p> : !(status.databaseReady || dbTest.ok) ? <p style={{ color: "#991b1b", background: "#fef2f2", padding: 12, borderRadius: 8 }}>Enter the GoDaddy MySQL details above and test the live connection to continue.</p> : !status.setupKeyConfigured && !status.superAdminPasswordConfigured ? <p style={{ color: "#b45309", background: "#fffbeb", padding: 12, borderRadius: 8 }}>To protect first owner creation, configure either a current <code>INITIAL_SETUP_TOKEN</code> or a strong <code>SUPER_ADMIN_PASSWORD</code> in GoDaddy&apos;s protected environment, then restart Node.js. If the owner password is configured, you can use it here instead of the installation key.</p> : <form onSubmit={submit} style={{ display: "grid", gap: 13 }}>
      {status.setupKeyConfigured && <label>Installation key <small>(optional if you enter the configured Super Admin password below)</small><input type="password" autoComplete="off" value={form.installationKey} onChange={event => setForm({ ...form, installationKey: event.target.value })} style={field} /></label>}
      <label>Super Admin name<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} style={field} /></label>
      <label>Super Admin email<input required type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} style={field} /></label>
      <label>Super Admin password <small>(minimum 12 characters)</small><input required={!status.setupKeyConfigured} minLength={!status.superAdminPasswordConfigured ? 12 : undefined} placeholder={status.setupKeyConfigured && status.superAdminPasswordConfigured ? "Leave blank to use protected server password" : "Enter the password configured on the server"} type="password" autoComplete="current-password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} style={field} />{status.setupKeyConfigured && status.superAdminPasswordConfigured && <small style={{ display: "block", marginTop: 5, color: "#64748b" }}>Enter the protected password to skip the key, or leave blank and use the installation key above.</small>}</label>
      {error && <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p>}
      <button disabled={saving} style={{ border: 0, borderRadius: 8, background: "#075e54", color: "white", padding: 12, fontWeight: 800 }}>{saving ? "Installing…" : "Install and create Super Admin"}</button>
    </form>}
  </section></main>
}
