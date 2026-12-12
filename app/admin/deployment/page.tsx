"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"

type StepItem = {
  id: string
  number: number
  title: string
  description: string
  ok: boolean
  detail: string
  actionLabel?: string
  actionHref?: string
}

type ChecklistData = {
  score: number
  total: number
  ready: boolean
  checkedAt: string
  engine: string
  steps: StepItem[]
  routesChecked?: { path: string; status: number; ok: boolean }[]
  credentialsRotatedAt?: string | null
}

type EnvEntry = {
  id: string
  key: string
  value: string
  enabled: boolean
  comment: string
  sensitive: boolean
  source: "env_file" | "runtime"
}

const card: React.CSSProperties = {
  background: "#172235",
  border: "1px solid rgba(255,255,255,.09)",
  borderRadius: 12,
  padding: 18,
  marginBottom: 16,
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  border: "1px solid rgba(255,255,255,.16)",
  borderRadius: 7,
  padding: "8px 10px",
  fontSize: 12.5,
  background: "rgba(3,15,29,.6)",
  color: "#e2e8f0",
  fontFamily: "inherit",
}

const primaryBtn: React.CSSProperties = {
  border: 0,
  borderRadius: 7,
  padding: "8px 13px",
  background: "#25D366",
  color: "#052e2b",
  fontSize: 12,
  fontWeight: 800,
  cursor: "pointer",
}

const ghostBtn: React.CSSProperties = {
  border: "1px solid rgba(255,255,255,.18)",
  borderRadius: 7,
  padding: "7px 12px",
  background: "rgba(255,255,255,.05)",
  color: "#e2e8f0",
  fontSize: 12,
  fontWeight: 700,
  cursor: "pointer",
  textDecoration: "none",
}

export default function DeploymentChecklistPage() {
  const router = useRouter()
  const [checklist, setChecklist] = useState<ChecklistData | null>(null)
  const [entries, setEntries] = useState<EnvEntry[]>([])
  const [envPath, setEnvPath] = useState("")
  const [envExists, setEnvExists] = useState(false)
  const [rawEnv, setRawEnv] = useState("")
  const [dirtyEnv, setDirtyEnv] = useState(false)

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [copiedId, setCopiedId] = useState("")

  // Filters & reveal state for .env table
  const [search, setSearch] = useState("")
  const [envFilter, setEnvFilter] = useState<"all" | "enabled" | "disabled" | "secrets">("all")
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [revealAll, setRevealAll] = useState(false)

  // Add new .env variable form
  const [newKey, setNewKey] = useState("")
  const [newValue, setNewValue] = useState("")

  // Live GoDaddy MySQL tester form
  const [showDbTester, setShowDbTester] = useState(false)
  const [dbTestForm, setDbTestForm] = useState({ host: "", port: "3306", database: "", user: "", password: "", databaseUrl: "" })
  const [dbTestResult, setDbTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  const loadAll = useCallback(async (probe = false) => {
    setLoading(true)
    setError("")
    try {
      const [checkRes, envRes] = await Promise.all([
        fetch(`/api/admin/deployment${probe ? "?probe=1" : ""}`, { cache: "no-store" }),
        fetch("/api/admin/env", { cache: "no-store" }),
      ])
      if (checkRes.status === 401 || checkRes.status === 403) {
        router.push("/admin/login")
        return
      }
      const checkBody = await checkRes.json()
      const envBody = await envRes.json()
      if (!checkRes.ok) throw new Error(checkBody.error || "Could not load deployment checklist.")
      if (!envRes.ok) throw new Error(envBody.error || "Could not load .env entries.")
      setChecklist(checkBody)
      setEntries(envBody.entries || [])
      setEnvPath(envBody.filePath || "")
      setEnvExists(Boolean(envBody.fileExists))
      setRawEnv(envBody.rawEnv || "")
      setDirtyEnv(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load deployment readiness.")
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    void loadAll(false)
  }, [loadAll])

  async function runAction(action: string, payload?: Record<string, unknown>) {
    setBusy(action)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/admin/deployment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(payload || {}) }),
      })
      const body = await res.json()
      if (action === "test-db") {
        setDbTestResult({ ok: Boolean(body.ok), message: body.message || body.error || "Connection test failed." })
      }
      if (!res.ok) throw new Error(body.error || "Action failed.")
      if (body.checklist) setChecklist(body.checklist)
      else if (action !== "test-db") await loadAll(false)
      if (body.message) setNotice(body.message)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.")
    } finally {
      setBusy("")
    }
  }

  async function saveEnv() {
    setBusy("save-env")
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/admin/env", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: entries.map(e => ({ key: e.key, value: e.value, enabled: e.enabled, comment: e.comment })),
        }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || "Could not save .env file.")
      setEntries(body.entries || [])
      setRawEnv(body.rawEnv || "")
      setDirtyEnv(false)
      setNotice(body.message || "Saved .env variables.")
      await loadAll(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save .env file.")
    } finally {
      setBusy("")
    }
  }

  function updateEntry(id: string, patch: Partial<EnvEntry>) {
    setEntries(curr => curr.map(item => (item.id === id ? { ...item, ...patch } : item)))
    setDirtyEnv(true)
  }

  function deleteEntry(id: string) {
    setEntries(curr => curr.filter(item => item.id !== id))
    setDirtyEnv(true)
  }

  function addEntry(e: React.FormEvent) {
    e.preventDefault()
    const cleanKey = newKey.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_")
    if (!cleanKey) return
    if (entries.some(item => item.key === cleanKey)) {
      setError(`Key ${cleanKey} already exists. Edit it in the table below.`)
      return
    }
    setEntries(curr => [
      ...curr,
      {
        id: `new_${Date.now()}_${cleanKey}`,
        key: cleanKey,
        value: newValue,
        enabled: true,
        comment: "",
        sensitive: /SECRET|PASSWORD|PASS|TOKEN|KEY|DATABASE_URL|CERT|PRIVATE|WEBHOOK/i.test(cleanKey),
        source: "env_file",
      },
    ])
    setNewKey("")
    setNewValue("")
    setDirtyEnv(true)
  }

  const localSerializedEnv = useMemo(() => {
    const lines = ["# ZKWAConnect Production Environment"]
    for (const item of entries) {
      const val = /[\s#"'$`]/.test(item.value) ? `"${item.value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : item.value
      lines.push(item.enabled ? `${item.key}=${val}` : `# ${item.key}=${val}`)
    }
    return `${lines.join("\n")}\n`
  }, [entries])

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(curr => (curr === id ? "" : curr)), 1800)
    } catch {
      setError("Clipboard copy failed. Use Download .env instead.")
    }
  }

  function downloadEnvFile() {
    const content = dirtyEnv ? localSerializedEnv : (rawEnv || localSerializedEnv)
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = "zkwaconnect.env"
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    return entries.filter(item => {
      if (envFilter === "enabled" && !item.enabled) return false
      if (envFilter === "disabled" && item.enabled) return false
      if (envFilter === "secrets" && !item.sensitive) return false
      if (!q) return true
      return item.key.toLowerCase().includes(q) || (!item.sensitive && item.value.toLowerCase().includes(q))
    })
  }, [entries, search, envFilter])

  const score = checklist?.score ?? 0
  const total = checklist?.total ?? 9
  const pct = Math.round((score / Math.max(1, total)) * 100)

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", color: "#e2e8f0", padding: "24px clamp(16px,4vw,40px)", fontFamily: "DM Sans,system-ui,sans-serif" }}>
      <div style={{ maxWidth: 1280, margin: "0 auto" }}>
        {/* Header & Navigation */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 14, flexWrap: "wrap", marginBottom: 18 }}>
          <div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
              <a href="/admin/dashboard" style={{ color: "#86efac", textDecoration: "none" }}>← SaaS Control Center</a>
              <a href="/admin/go-live" style={{ color: "#93c5fd", textDecoration: "none" }}>Go-live overview</a>
              <a href="/admin/database" style={{ color: "#93c5fd", textDecoration: "none" }}>Database readiness</a>
              <a href="/setup" style={{ color: "#fde68a", textDecoration: "none" }}>Installer (/setup)</a>
            </div>
            <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 24, fontWeight: 800, margin: "0 0 4px" }}>
              Production Deployment Checklist &amp; .env Manager
            </h1>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,.6)", margin: 0 }}>
              Verify GoDaddy remote MySQL, rotate secrets, validate Google/Meta/Turnstile setup, and manage live <code>.env</code> key-value pairs ({score}/{total} checks passed).
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={() => void loadAll(false)} disabled={loading} style={ghostBtn}>
              {loading ? "Checking…" : "↻ Refresh Status"}
            </button>
            <button type="button" onClick={() => void runAction("probe-routes")} disabled={busy === "probe-routes"} style={ghostBtn}>
              {busy === "probe-routes" ? "Probing…" : "🌐 Probe Live Routes"}
            </button>
            <button type="button" onClick={() => void runAction("restart-app")} disabled={busy === "restart-app"} style={primaryBtn}>
              {busy === "restart-app" ? "Restarting…" : "⚡ Trigger Node.js Restart"}
            </button>
          </div>
        </div>

        {error && <div role="alert" style={{ padding: 12, background: "rgba(239,68,68,.16)", border: "1px solid rgba(239,68,68,.35)", color: "#fca5a5", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>{error}</div>}
        {notice && <div role="status" style={{ padding: 12, background: "rgba(34,197,94,.16)", border: "1px solid rgba(34,197,94,.35)", color: "#86efac", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>{notice}</div>}

        {/* Progress Bar Card */}
        <section style={{ ...card, borderColor: score === total ? "rgba(34,197,94,.45)" : "rgba(250,204,21,.35)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: score === total ? "#86efac" : "#fde68a", letterSpacing: ".07em", textTransform: "uppercase" }}>
                Production Readiness Score · {checklist?.engine?.toUpperCase() || "CHECKING"}
              </div>
              <div style={{ fontFamily: "Sora,sans-serif", fontSize: 22, fontWeight: 800, marginTop: 2 }}>
                {score} / {total} Completed ({pct}%)
              </div>
            </div>
            <span style={{
              background: score === total ? "rgba(34,197,94,.18)" : "rgba(250,204,21,.15)",
              color: score === total ? "#86efac" : "#fde68a",
              border: `1px solid ${score === total ? "rgba(34,197,94,.4)" : "rgba(250,204,21,.4)"}`,
              borderRadius: 20,
              padding: "6px 14px",
              fontSize: 12,
              fontWeight: 800,
            }}>
              {score === total ? "✅ Ready for Production Traffic" : `⚠ ${total - score} Step(s) Remaining`}
            </span>
          </div>
          <div style={{ height: 10, background: "rgba(255,255,255,.08)", borderRadius: 999, overflow: "hidden" }}>
            <div style={{ width: `${pct}%`, height: "100%", background: score === total ? "#25D366" : "#fbbf24", transition: "width .25s ease" }} />
          </div>
        </section>

        {/* 9-Step Checklist */}
        <section style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 17, margin: 0 }}>9-Step Production Deployment Checklist ({score}/{total})</h2>
            <button type="button" onClick={() => setShowDbTester(v => !v)} style={ghostBtn}>
              {showDbTester ? "Hide MySQL Connection Tester" : "🗄️ Test GoDaddy Remote MySQL"}
            </button>
          </div>

          {showDbTester && (
            <div style={{ background: "rgba(3,15,29,.55)", border: "1px solid rgba(96,165,250,.3)", borderRadius: 10, padding: 14, marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#93c5fd", marginBottom: 8 }}>Live GoDaddy MySQL / MariaDB Connection Test</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 8, marginBottom: 8 }}>
                <input placeholder="Host (leave blank for server DB)" value={dbTestForm.host} onChange={e => setDbTestForm(f => ({ ...f, host: e.target.value }))} style={inputStyle} />
                <input placeholder="Port (3306)" value={dbTestForm.port} onChange={e => setDbTestForm(f => ({ ...f, port: e.target.value }))} style={inputStyle} />
                <input placeholder="Database name" value={dbTestForm.database} onChange={e => setDbTestForm(f => ({ ...f, database: e.target.value }))} style={inputStyle} />
                <input placeholder="Username" value={dbTestForm.user} onChange={e => setDbTestForm(f => ({ ...f, user: e.target.value }))} style={inputStyle} />
                <input type="password" placeholder="Password (blank = use server)" value={dbTestForm.password} onChange={e => setDbTestForm(f => ({ ...f, password: e.target.value }))} style={inputStyle} />
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input placeholder="Or paste full mysql://USER:PASS@HOST:3306/DB URL" value={dbTestForm.databaseUrl} onChange={e => setDbTestForm(f => ({ ...f, databaseUrl: e.target.value }))} style={{ ...inputStyle, flex: 1, minWidth: 260 }} />
                <button
                  type="button"
                  disabled={busy === "test-db"}
                  onClick={() => void runAction("test-db", {
                    databaseUrl: dbTestForm.databaseUrl || undefined,
                    host: dbTestForm.host || undefined,
                    port: dbTestForm.port ? Number(dbTestForm.port) : undefined,
                    database: dbTestForm.database || undefined,
                    user: dbTestForm.user || undefined,
                    password: dbTestForm.password || undefined,
                  })}
                  style={primaryBtn}
                >
                  {busy === "test-db" ? "Testing…" : "Run Live MySQL Test"}
                </button>
              </div>
              {dbTestResult && (
                <div style={{ marginTop: 8, fontSize: 12, fontWeight: 700, color: dbTestResult.ok ? "#86efac" : "#fca5a5" }}>
                  {dbTestResult.ok ? "✅ " : "❌ "} {dbTestResult.message}
                </div>
              )}
            </div>
          )}

          <div style={{ display: "grid", gap: 8 }}>
            {(checklist?.steps || []).map(step => (
              <div key={step.id} style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
                padding: "12px 14px",
                borderRadius: 10,
                background: step.ok ? "rgba(16,185,129,.08)" : "rgba(255,255,255,.03)",
                border: `1px solid ${step.ok ? "rgba(52,211,153,.32)" : "rgba(255,255,255,.1)"}`,
              }}>
                <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flex: 1, minWidth: 260 }}>
                  <span style={{
                    width: 26,
                    height: 26,
                    borderRadius: 6,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 13,
                    fontWeight: 900,
                    flexShrink: 0,
                    background: step.ok ? "#25D366" : "rgba(255,255,255,.1)",
                    color: step.ok ? "#052e2b" : "#cbd5e1",
                  }}>
                    {step.ok ? "✓" : step.number}
                  </span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>
                      {step.ok ? "[✓]" : "[ ]"} {step.title}
                    </div>
                    <div style={{ fontSize: 12, color: "rgba(255,255,255,.6)", marginTop: 2 }}>{step.description}</div>
                    <div style={{ fontSize: 11.5, color: step.ok ? "#86efac" : "#fde68a", marginTop: 4, fontWeight: 600 }}>{step.detail}</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {step.id === "mysql_connectivity" && (
                    <button type="button" onClick={() => void runAction("test-db", {})} disabled={busy === "test-db"} style={ghostBtn}>
                      {busy === "test-db" ? "Testing…" : "Test Server MySQL"}
                    </button>
                  )}
                  {step.id === "rotate_credentials" && (
                    <button type="button" onClick={() => void runAction("confirm-rotation")} disabled={busy === "confirm-rotation"} style={ghostBtn}>
                      {busy === "confirm-rotation" ? "Saving…" : "Mark Credentials Rotated"}
                    </button>
                  )}
                  {step.id === "meta_webhook" && (
                    <button type="button" onClick={() => void runAction("test-webhook")} disabled={busy === "test-webhook"} style={ghostBtn}>
                      {busy === "test-webhook" ? "Testing…" : "Test Webhook Challenge"}
                    </button>
                  )}
                  {step.id === "root_domain_routes" && (
                    <button type="button" onClick={() => void runAction("probe-routes")} disabled={busy === "probe-routes"} style={ghostBtn}>
                      {busy === "probe-routes" ? "Probing…" : "Probe Live Routes"}
                    </button>
                  )}
                  {step.actionHref && (
                    <a href={step.actionHref} style={ghostBtn}>{step.actionLabel || "Open"} →</a>
                  )}
                </div>
              </div>
            ))}
          </div>

          {checklist?.routesChecked && checklist.routesChecked.length > 0 && (
            <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: "rgba(3,15,29,.5)", border: "1px solid rgba(255,255,255,.08)" }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Live Root-Domain Route Results</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {checklist.routesChecked.map(r => (
                  <span key={r.path} style={{
                    fontSize: 11.5,
                    padding: "4px 9px",
                    borderRadius: 6,
                    background: r.ok ? "rgba(34,197,94,.16)" : "rgba(239,68,68,.16)",
                    color: r.ok ? "#86efac" : "#fca5a5",
                    fontFamily: "monospace",
                  }}>
                    {r.ok ? "✓" : "✕"} {r.path} ({r.status || "ERR"})
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* .env Secret & Key-Value Manager */}
        <section style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <div>
              <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 17, margin: "0 0 4px" }}>.env Key-Value Secrets Manager</h2>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,.58)" }}>
                Loaded from <code>{envPath || ".env"}</code> ({envExists ? "file present" : "runtime variables"}) · Toggle Enable/Disable (<code># KEY=VAL</code>), edit inline, copy, or download.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => setRevealAll(v => !v)} style={ghostBtn}>
                {revealAll ? "🙈 Hide All Secrets" : "👁 Reveal All Secrets"}
              </button>
              <button type="button" onClick={() => void copyText("all_env", dirtyEnv ? localSerializedEnv : rawEnv)} style={ghostBtn}>
                {copiedId === "all_env" ? "✓ Copied .env" : "📋 Copy Full .env"}
              </button>
              <button type="button" onClick={downloadEnvFile} style={ghostBtn}>
                ⬇ Download .env
              </button>
              <button type="button" onClick={() => void saveEnv()} disabled={busy === "save-env"} style={{ ...primaryBtn, opacity: busy === "save-env" ? 0.65 : 1 }}>
                {busy === "save-env" ? "Saving…" : dirtyEnv ? "💾 Save Changes to .env *" : "💾 Save to .env"}
              </button>
            </div>
          </div>

          {/* Search, Filter Tabs, & Add Variable */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
            <input
              placeholder="🔍 Search key or value…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ ...inputStyle, flex: 1, minWidth: 220 }}
            />
            {(["all", "enabled", "disabled", "secrets"] as const).map(tab => (
              <button key={tab} type="button" onClick={() => setEnvFilter(tab)} style={{
                ...ghostBtn,
                background: envFilter === tab ? "#0e8b71" : "rgba(255,255,255,.05)",
                borderColor: envFilter === tab ? "#25D366" : "rgba(255,255,255,.15)",
                textTransform: "capitalize",
              }}>
                {tab === "disabled" ? "Disabled (#)" : tab}
              </button>
            ))}
          </div>

          <form onSubmit={addEntry} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, padding: 10, borderRadius: 8, background: "rgba(3,15,29,.45)", border: "1px solid rgba(255,255,255,.08)" }}>
            <input placeholder="NEW_ENV_KEY" value={newKey} onChange={e => setNewKey(e.target.value)} style={{ ...inputStyle, width: 220, fontFamily: "monospace" }} />
            <input placeholder="Value" value={newValue} onChange={e => setNewValue(e.target.value)} style={{ ...inputStyle, flex: 1, minWidth: 220, fontFamily: "monospace" }} />
            <button type="submit" style={ghostBtn}>+ Add Variable</button>
          </form>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 900, borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(255,255,255,.1)", color: "rgba(255,255,255,.55)", textAlign: "left" }}>
                  <th style={{ padding: "9px 8px", width: 48 }}>S.No.</th>
                  <th style={{ padding: "9px 8px", width: 86 }}>Status</th>
                  <th style={{ padding: "9px 8px", width: 270 }}>Key</th>
                  <th style={{ padding: "9px 8px" }}>Value</th>
                  <th style={{ padding: "9px 8px", width: 240, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry, index) => {
                  const isShown = !entry.sensitive || revealAll || revealed.has(entry.id)
                  return (
                    <tr key={entry.id} style={{ borderBottom: "1px solid rgba(255,255,255,.06)", opacity: entry.enabled ? 1 : 0.6 }}>
                      <td style={{ padding: "8px", color: "rgba(255,255,255,.48)", fontVariantNumeric: "tabular-nums" }}>{index + 1}</td>
                      <td style={{ padding: "8px" }}>
                        <button
                          type="button"
                          onClick={() => updateEntry(entry.id, { enabled: !entry.enabled })}
                          title={entry.enabled ? "Click to disable (comment out)" : "Click to enable"}
                          style={{
                            border: 0,
                            borderRadius: 999,
                            padding: "4px 10px",
                            fontSize: 11,
                            fontWeight: 800,
                            cursor: "pointer",
                            background: entry.enabled ? "rgba(34,197,94,.2)" : "rgba(239,68,68,.2)",
                            color: entry.enabled ? "#86efac" : "#fca5a5",
                          }}
                        >
                          {entry.enabled ? "ON" : "OFF"}
                        </button>
                      </td>
                      <td style={{ padding: "8px", fontFamily: "monospace", fontWeight: 700, color: "#fff" }}>
                        <div>{entry.key}</div>
                        <div style={{ fontSize: 10, fontWeight: 500, color: "rgba(255,255,255,.45)" }}>
                          {entry.source === "runtime" ? "server runtime" : ".env file"}
                          {entry.sensitive ? " · secret" : ""}
                        </div>
                      </td>
                      <td style={{ padding: "8px" }}>
                        <input
                          type={isShown ? "text" : "password"}
                          value={entry.value}
                          onChange={e => updateEntry(entry.id, { value: e.target.value })}
                          style={{ ...inputStyle, fontFamily: "monospace" }}
                          aria-label={`Value for ${entry.key}`}
                        />
                      </td>
                      <td style={{ padding: "8px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", gap: 5 }}>
                          {entry.sensitive && (
                            <button
                              type="button"
                              onClick={() => setRevealed(curr => {
                                const next = new Set(curr)
                                if (next.has(entry.id)) next.delete(entry.id)
                                else next.add(entry.id)
                                return next
                              })}
                              style={{ ...ghostBtn, padding: "5px 8px", fontSize: 11 }}
                            >
                              {isShown ? "Hide" : "Show"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void copyText(`val_${entry.id}`, entry.value)}
                            style={{ ...ghostBtn, padding: "5px 8px", fontSize: 11 }}
                          >
                            {copiedId === `val_${entry.id}` ? "✓ Val" : "Copy"}
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyText(`kv_${entry.id}`, `${entry.key}=${entry.value}`)}
                            style={{ ...ghostBtn, padding: "5px 8px", fontSize: 11 }}
                          >
                            {copiedId === `kv_${entry.id}` ? "✓ Line" : "K=V"}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteEntry(entry.id)}
                            style={{ ...ghostBtn, padding: "5px 8px", fontSize: 11, color: "#fca5a5", borderColor: "rgba(239,68,68,.35)" }}
                          >
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!filteredEntries.length && (
                  <tr>
                    <td colSpan={5} style={{ padding: 18, textAlign: "center", color: "rgba(255,255,255,.5)" }}>
                      No matching environment variables found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
