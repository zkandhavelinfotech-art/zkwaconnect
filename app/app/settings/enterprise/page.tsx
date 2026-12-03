"use client"
import { useEffect, useState } from "react"

type Config = { retentionDays: number; auditRetentionDays: number; legalHold: boolean; ipAllowlist: { enabled: boolean; entries: string[] }; sso: { mode: "NONE" | "GOOGLE" | "SAML"; scimConfigured: boolean } }
type Data = { config: Config; capabilities: Record<string, boolean> }
const card: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20, marginBottom: 16 }
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "9px 10px", border: "1px solid #cbd5e1", borderRadius: 7, marginTop: 5 }
const label: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginTop: 12 }

export default function EnterpriseSettings() {
  const [data, setData] = useState<Data | null>(null), [message, setMessage] = useState("")
  const load = () => fetch("/api/enterprise/governance").then(response => response.json()).then(body => { if (body.error) throw new Error(body.error); setData(body) }).catch(error => setMessage(error.message || "Could not load enterprise controls."))
  useEffect(() => { void load() }, [])
  const config = data?.config
  async function save() {
    if (!config) return
    const response = await fetch("/api/enterprise/governance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", ...config }) })
    const body = await response.json(); setMessage(body.message || body.error || "Saved."); if (response.ok) load()
  }
  return <div style={{ maxWidth: 820, paddingBottom: 40 }}>
    <a href="/app/settings" style={{ color: "#075e54", fontSize: 13, textDecoration: "none", fontWeight: 700 }}>← Settings</a>
    <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 25, margin: "14px 0 4px" }}>Enterprise governance</h1>
    <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 18px" }}>Owner-only controls for retention, legal holds, exports, network access and enterprise identity readiness.</p>
    {!config ? <p>Loading…</p> : <>
      <section style={card}><h2 style={{ fontSize: 16, margin: 0 }}>Retention &amp; legal hold</h2>
        <p style={{ fontSize: 12, color: "#64748b" }}>These are policy controls. Automated deletion is intentionally disabled until a reviewed retention worker is configured, so saving cannot erase customer data.</p>
        <label style={label}>Message and customer-data retention (days)<input type="number" min={30} max={3650} value={config.retentionDays} onChange={e => setData({ ...data!, config: { ...config, retentionDays: Number(e.target.value) } })} style={field} /></label>
        <label style={label}>Audit-log retention (days)<input type="number" min={90} max={3650} value={config.auditRetentionDays} onChange={e => setData({ ...data!, config: { ...config, auditRetentionDays: Number(e.target.value) } })} style={field} /></label>
        <label style={{ ...label, display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" checked={config.legalHold} onChange={e => setData({ ...data!, config: { ...config, legalHold: e.target.checked } })} /> Legal hold — suspend deletion for this workspace</label>
      </section>
      <section style={card}><h2 style={{ fontSize: 16, margin: 0 }}>Network access</h2>
        <p style={{ fontSize: 12, color: "#64748b" }}>IPv4 addresses/CIDRs only. Enforcement is available only after the deployment sets <code>TRUST_PROXY_HEADERS=true</code>.</p>
        <label style={{ ...label, display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" checked={config.ipAllowlist.enabled} onChange={e => setData({ ...data!, config: { ...config, ipAllowlist: { ...config.ipAllowlist, enabled: e.target.checked } } })} disabled={!data.capabilities.ipAllowlistEnforced} /> Restrict sign-ins to these IP ranges</label>
        <textarea value={config.ipAllowlist.entries.join("\n")} onChange={e => setData({ ...data!, config: { ...config, ipAllowlist: { ...config.ipAllowlist, entries: e.target.value.split("\n").map(item => item.trim()).filter(Boolean) } } })} placeholder={"203.0.113.10\n203.0.113.0/24"} style={{ ...field, minHeight: 90, fontFamily: "monospace" }} />
      </section>
      <section style={card}><h2 style={{ fontSize: 16, margin: 0 }}>Identity readiness</h2>
        <label style={label}>Preferred sign-in<select value={config.sso.mode} onChange={e => setData({ ...data!, config: { ...config, sso: { ...config.sso, mode: e.target.value as Config["sso"]["mode"] } } })} style={field}><option value="NONE">Password / existing methods</option><option value="GOOGLE">Google OAuth</option><option value="SAML">SAML SSO</option></select></label>
        <label style={{ ...label, display: "flex", alignItems: "center", gap: 8 }}><input type="checkbox" checked={config.sso.scimConfigured} onChange={e => setData({ ...data!, config: { ...config, sso: { ...config.sso, scimConfigured: e.target.checked } } })} /> SCIM provider has been configured and tested</label>
        <p style={{ fontSize: 12, color: "#92400e" }}>SAML and SCIM remain configuration gates until identity-provider metadata, certificate and provisioning token are supplied. They are not represented as active merely by selecting them.</p>
      </section>
      <section style={card}><h2 style={{ fontSize: 16, margin: 0 }}>Data export</h2><p style={{ fontSize: 12, color: "#64748b" }}>Downloads organization, contacts and conversation records now. Every export is audit logged; download only to an approved secure device.</p><a href="/api/enterprise/governance?export=workspace" style={{ display: "inline-block", padding: "9px 13px", borderRadius: 7, background: "#075e54", color: "#fff", textDecoration: "none", fontSize: 13, fontWeight: 700, marginTop: 5 }}>Download workspace export</a></section>
      <button onClick={save} style={{ border: 0, borderRadius: 8, background: "#0f172a", color: "#fff", padding: "10px 18px", fontWeight: 700, cursor: "pointer" }}>Save enterprise controls</button>
    </>}
    {message && <p role="status" style={{ fontSize: 13, color: "#334155", marginTop: 14 }}>{message}</p>}
  </div>
}
