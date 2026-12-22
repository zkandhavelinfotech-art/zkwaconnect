"use client"
import { useEffect, useState } from "react"
import { NotificationSettings } from "@/components/pwa/Pwa"
import { TwoFactorSettings } from "@/components/TwoFactorSettings"

type Profile = { user: { name: string; email: string; phone: string | null; createdAt: string; lastLoginAt: string | null }
  workspaces: { id: string; name: string; role: string }[] }

const card: React.CSSProperties = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 22, boxShadow: "0 1px 3px rgba(11,20,26,.06)" }
const label: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 700, color: "#475569", margin: "12px 0 6px" }
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", minHeight: 42, padding: "9px 12px", border: "1.5px solid #e2e8f0", borderRadius: 8, fontSize: 14 }
const button: React.CSSProperties = { marginTop: 16, border: 0, borderRadius: 8, padding: "10px 18px", background: "#054640", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }

function Message({ value }: { value: { ok: boolean; text: string } | null }) {
  if (!value) return null
  return <div role={value.ok ? "status" : "alert"} style={{ marginTop: 12, padding: "9px 12px", borderRadius: 8, fontSize: 13,
    background: value.ok ? "#f0fdf4" : "#fef2f2", color: value.ok ? "#15803d" : "#991b1b" }}>{value.text}</div>
}

type DeviceSession = { id: string; current: boolean; createdAt: string; lastSeenAt: string; expiresAt: string }
type RegionalPreferences = { country:string;currency:string;locale:string;timezone:string }

type BusinessProfile = { name: string; country: string; businessType: string | null; industry: string | null }

function WorkspaceBusinessProfile() {
  const [value, setValue] = useState<BusinessProfile | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => { fetch("/api/app/org/business-profile").then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error); setValue(body.profile); setCanEdit(Boolean(body.canEdit)) })
    .catch(error => setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not load workspace business profile." })) }, [])
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!value) return
    setBusy(true); setMessage(null)
    try {
      const response = await fetch("/api/app/org/business-profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) })
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not save business profile.")
      setValue(body.profile); setMessage({ ok: true, text: body.message })
    } catch (error) { setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not save business profile." }) }
    finally { setBusy(false) }
  }
  return <section id="business-profile" style={card}>
    <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: "0 0 5px" }}>Workspace business profile</h2>
    <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 8px" }}>These saved workspace details verify onboarding stage 1. They are separate from your public WhatsApp Business profile.</p>
    {!value ? <p style={{ fontSize: 12, color: "#64748b" }}>Loading business details…</p> : <form onSubmit={save}>
      <label style={label}>Business / workspace name<input required minLength={2} maxLength={120} disabled={!canEdit} value={value.name} onChange={event => setValue({ ...value, name: event.target.value })} style={field} /></label>
      <label style={label}>Country code (ISO 3166-1 alpha-2)<input required pattern="[A-Z]{2}" maxLength={2} disabled={!canEdit} value={value.country} onChange={event => setValue({ ...value, country: event.target.value.toUpperCase() })} placeholder="IN" style={field} /></label>
      <label style={label}>Business type<input required minLength={2} maxLength={80} disabled={!canEdit} value={value.businessType || ""} onChange={event => setValue({ ...value, businessType: event.target.value })} placeholder="e.g. Retail business" style={field} /></label>
      <label style={label}>Industry<input required minLength={2} maxLength={100} disabled={!canEdit} value={value.industry || ""} onChange={event => setValue({ ...value, industry: event.target.value })} placeholder="e.g. Retail and e-commerce" style={field} /></label>
      {canEdit && <button type="submit" disabled={busy} style={button}>{busy ? "Saving…" : "Save business profile"}</button>}
      {!canEdit && <p style={{ fontSize: 12, color: "#64748b" }}>Ask a workspace owner, admin, or manager to complete these details.</p>}
      <Message value={message} />
      {message?.ok && <a href="/onboarding" style={{ display: "inline-block", marginTop: 12, color: "#075e54", fontSize: 13, fontWeight: 700 }}>Return to WhatsApp onboarding checks →</a>}
    </form>}
  </section>
}

function RegionalSettings() {
  const [value,setValue]=useState<RegionalPreferences|null>(null)
  const [canEdit,setCanEdit]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState<{ok:boolean;text:string}|null>(null)
  useEffect(()=>{fetch("/api/app/org/regional-preferences").then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error);setValue(body.preferences);setCanEdit(Boolean(body.canEdit))}).catch(error=>setMessage({ok:false,text:error instanceof Error?error.message:"Could not load workspace regional settings."}))},[])
  async function save(event:React.FormEvent){event.preventDefault();if(!value)return;setBusy(true);setMessage(null)
    try{const response=await fetch("/api/app/org/regional-preferences",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});const body=await response.json();if(!response.ok)throw new Error(body.error||"Could not save preferences.");setValue(body.preferences);setMessage({ok:true,text:body.message})}
    catch(error){setMessage({ok:false,text:error instanceof Error?error.message:"Could not save preferences."})}finally{setBusy(false)}}
  const selectStyle={...field} as React.CSSProperties
  let preview="Enter a valid locale, currency, and time zone to preview formats."
  if(value)try{preview=`${new Intl.NumberFormat(value.locale,{style:"currency",currency:value.currency}).format(1234.56)} · ${new Intl.DateTimeFormat(value.locale,{dateStyle:"medium",timeStyle:"short",timeZone:value.timezone}).format(new Date())}`}catch{}
  return <section style={card}>
    <h2 style={{fontFamily:"Sora,sans-serif",fontSize:16,margin:"0 0 5px"}}>Workspace region &amp; formats</h2>
    <p style={{fontSize:12,color:"#64748b",margin:"0 0 12px"}}>Set the defaults used for currency, dates, and regional business operations. This does not change the display currency of connected advertising accounts.</p>
    {!value?<span style={{fontSize:12,color:"#64748b"}}>Loading preferences…</span>:<form onSubmit={save}>
      <label style={label}>Country or region (ISO 3166-1 alpha-2)<input disabled={!canEdit} required pattern="[A-Z]{2}" maxLength={2} value={value.country} onChange={e=>setValue({...value!,country:e.target.value.toUpperCase()})} style={selectStyle} /></label>
      <label style={label}>Workspace locale (BCP 47)<input disabled={!canEdit} required list="workspace-locales" maxLength={20} value={value.locale} onChange={e=>setValue({...value!,locale:e.target.value})} style={selectStyle} /><datalist id="workspace-locales">{["en-IN","hi-IN","en-US","en-GB","ar-AE","fr-FR","de-DE","es-ES","pt-BR","ja-JP","zh-CN","id-ID"].map(locale=><option key={locale} value={locale}/>)}</datalist></label>
      <label style={label}>Default currency (ISO 4217)<input disabled={!canEdit} required list="workspace-currencies" pattern="[A-Z]{3}" maxLength={3} value={value.currency} onChange={e=>setValue({...value!,currency:e.target.value.toUpperCase()})} style={selectStyle} /><datalist id="workspace-currencies">{["INR","USD","GBP","EUR","AED","SGD","AUD","CAD","BRL","JPY","CNY","IDR","SAR","ZAR","NZD","CHF"].map(currency=><option key={currency} value={currency}/>)}</datalist></label>
      <label style={label}>Time zone (IANA)<input disabled={!canEdit} required list="workspace-timezones" maxLength={64} value={value.timezone} onChange={e=>setValue({...value!,timezone:e.target.value})} style={selectStyle} /><datalist id="workspace-timezones">{["Asia/Kolkata","Asia/Dubai","Asia/Singapore","Australia/Sydney","Europe/London","Europe/Berlin","Europe/Paris","America/Toronto","America/New_York","America/Los_Angeles","America/Sao_Paulo","Pacific/Auckland","UTC"].map(zone=><option key={zone} value={zone}/>)}</datalist></label>
      <div style={{fontSize:12,color:"#475569",background:"#f8fafc",padding:10,borderRadius:7,marginTop:12}}>Preview: {preview}</div>
      {canEdit&&<button type="submit" disabled={busy} style={button}>{busy?"Saving…":"Save regional settings"}</button>}
      {!canEdit&&<p style={{fontSize:12,color:"#64748b"}}>Ask a workspace owner, admin, or manager to change these settings.</p>}
      <Message value={message}/>
    </form>}
  </section>
}

function SessionSettings() {
  const [sessions, setSessions] = useState<DeviceSession[]>([])
  const [message, setMessage] = useState("")
  const load = () => fetch("/api/profile/sessions").then(response => response.json()).then(body => setSessions(body.sessions || [])).catch(() => setMessage("Could not load your sessions."))
  useEffect(() => { void load() }, [])
  async function revoke(payload: unknown) {
    const response = await fetch("/api/profile/sessions", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    const body = await response.json(); setMessage(body.message || body.error || "Done."); if (response.ok) load()
  }
  return <section style={card}>
    <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: 0 }}>Devices &amp; sessions</h2>
    <p style={{ fontSize: 12, color: "#64748b", margin: "5px 0 12px" }}>Review browser sessions. Device labels require a forthcoming client-device update; dates are always available.</p>
    {sessions.map(item => <div key={item.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 0", borderTop: "1px solid #f1f5f9", fontSize: 12 }}>
      <span><strong>{item.current ? "This browser" : "Signed-in browser"}</strong><br /><span style={{ color: "#64748b" }}>Started {new Date(item.createdAt).toLocaleString()} · expires {new Date(item.expiresAt).toLocaleDateString()}</span></span>
      {!item.current && <button type="button" onClick={() => revoke({ id: item.id })} style={{ border: "1px solid #fecaca", color: "#b91c1c", background: "#fff", borderRadius: 6, padding: "5px 8px", fontWeight: 700, cursor: "pointer" }}>Sign out</button>}
    </div>)}
    {sessions.some(item => !item.current) && <button type="button" onClick={() => revoke({ allOther: true })} style={{ ...button, marginTop: 10, background: "#7f1d1d" }}>Sign out other devices</button>}
    {message && <p role="status" style={{ fontSize: 12, color: "#475569", margin: "10px 0 0" }}>{message}</p>}
  </section>
}

function DataPortability() {
  return <section style={card}>
    <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: 0 }}>Your workspace data</h2>
    <p style={{ fontSize: 12, color: "#64748b", margin: "5px 0 12px" }}>Export contacts, conversations, message status history, and campaign summaries in a tenant-scoped stream.</p>
    <a href="/api/app/data-export" style={{ ...button, display: "inline-block", textDecoration: "none", marginTop: 0 }}>Download workspace export</a>
    <p style={{ fontSize: 12, color: "#64748b", margin: "12px 0 0" }}>To request account data deletion, follow the <a href="/data-deletion" style={{ color: "#075e54", fontWeight: 700 }}>data deletion instructions</a>. Deletion requests are verified and handled by support.</p>
  </section>
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [busy, setBusy] = useState("")
  const [profileMessage, setProfileMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [passwordMessage, setPasswordMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    fetch("/api/profile").then(response => response.json()).then((body: Profile) => {
      setProfile(body); setName(body.user.name); setPhone(body.user.phone || "")
    }).catch(() => setProfileMessage({ ok: false, text: "Could not load your profile." }))
  }, [])

  async function call(method: "PATCH" | "POST", payload: unknown, setMessage: (value: { ok: boolean; text: string }) => void) {
    const response = await fetch("/api/profile", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
    const body = await response.json()
    setMessage({ ok: response.ok, text: body.message || body.error || "Done." })
    return response.ok
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault(); setBusy("profile")
    await call("PATCH", { name, phone }, setProfileMessage).finally(() => setBusy(""))
  }
  async function changePassword(event: React.FormEvent) {
    event.preventDefault()
    if (next !== confirm) { setPasswordMessage({ ok: false, text: "The new passwords don't match." }); return }
    setBusy("password")
    const ok = await call("POST", { currentPassword: current, newPassword: next }, setPasswordMessage).finally(() => setBusy(""))
    if (ok) { setCurrent(""); setNext(""); setConfirm("") }
  }

  return <div>
    <div style={{ marginBottom: 18 }}>
      <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 24, fontWeight: 700, margin: 0 }}>My profile</h1>
      <p style={{ fontSize: 13, color: "#475569", margin: "4px 0 0" }}>Your personal login details. They apply to every project you belong to.</p>
    </div>
    {!profile ? <p style={{ fontSize: 13, color: "#475569" }}>Loading…</p> :
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gap: 16, alignItems: "start" }}>
      <form onSubmit={saveProfile} style={card}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 6 }}>
          <span style={{ width: 56, height: 56, borderRadius: "50%", background: "#25D366", color: "#054640", display: "grid", placeItems: "center", fontSize: 22, fontWeight: 800 }}>
            {(name || profile.user.email)[0]?.toUpperCase()}</span>
          <div><div style={{ fontSize: 17, fontWeight: 700 }}>{profile.user.name}</div>
            <div style={{ fontSize: 13, color: "#64748b" }}>{profile.user.email}</div></div>
        </div>
        <label style={label} htmlFor="name">Full name</label>
        <input id="name" required minLength={2} maxLength={80} value={name} onChange={event => setName(event.target.value)} style={field} />
        <label style={label} htmlFor="email">Email (used to sign in)</label>
        <input id="email" value={profile.user.email} readOnly style={{ ...field, background: "#f8fafc", color: "#64748b" }} />
        <label style={label} htmlFor="phone">WhatsApp mobile number <span style={{ fontWeight: 400, color: "#94a3b8" }}>(for password reset codes)</span></label>
        <input id="phone" value={phone} onChange={event => setPhone(event.target.value)} placeholder="+91 98765 43210" style={field} />
        <button type="submit" disabled={busy === "profile"} style={button}>{busy === "profile" ? "Saving…" : "Save profile"}</button>
        <Message value={profileMessage} />
        <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 14 }}>Member since {new Date(profile.user.createdAt).toLocaleDateString()}
          {profile.user.lastLoginAt && ` · last sign-in ${new Date(profile.user.lastLoginAt).toLocaleString()}`}</div>
      </form>

      <div style={{ display: "grid", gap: 16 }}>
        <WorkspaceBusinessProfile />
        <RegionalSettings />
        <DataPortability />
        <form onSubmit={changePassword} style={card}>
          <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: 0 }}>Change password</h2>
          <label style={label} htmlFor="current">Current password</label>
          <input id="current" type="password" autoComplete="current-password" required value={current} onChange={event => setCurrent(event.target.value)} style={field} />
          <label style={label} htmlFor="new">New password</label>
          <input id="new" type="password" autoComplete="new-password" required minLength={8} value={next} onChange={event => setNext(event.target.value)} style={field} />
          <label style={label} htmlFor="confirm">Confirm new password</label>
          <input id="confirm" type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={event => setConfirm(event.target.value)} style={field} />
          <button type="submit" disabled={busy === "password"} style={button}>{busy === "password" ? "Changing…" : "Change password"}</button>
          <Message value={passwordMessage} />
        </form>

        <div style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: 0 }}>My projects</h2>
            <a href="/projects" style={{ fontSize: 13, fontWeight: 700, color: "#075e54", textDecoration: "none" }}>All projects →</a>
          </div>
          {profile.workspaces.map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderTop: "1px solid #f1f5f9", fontSize: 14 }}>
            <span>{item.name}</span><span style={{ fontSize: 12, color: "#64748b", textTransform: "capitalize" }}>{item.role.toLowerCase()}</span></div>)}
        </div>
      </div>
    </div>}
    <SessionSettings />
    <TwoFactorSettings />
    <NotificationSettings />
  </div>
}
