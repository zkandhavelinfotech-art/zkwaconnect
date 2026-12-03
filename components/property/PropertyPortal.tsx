"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

type Profile = { name: string; email: string; mobile: string; location: string }
type Role = "buyer" | "seller" | "owner" | "tenant"

const PROFILE_KEY = "zk_property_profile_v1"
const roles: Record<Role, { title: string; eyebrow: string; icon: string; color: string; soft: string; route: string; postRoute: string; description: string; postLabel: string; searchLabel: string }> = {
  buyer: { title: "Buyer", eyebrow: "Buy a property", icon: "⌂", color: "#2563eb", soft: "#eff6ff", route: "/buy-sell/buyer", postRoute: "/buy-sell/buyer/post-need", description: "Tell verified sellers and agents exactly what you want to buy.", postLabel: "Post buying need", searchLabel: "Search properties" },
  seller: { title: "Seller", eyebrow: "Sell a property", icon: "⌑", color: "#0f766e", soft: "#f0fdfa", route: "/buy-sell/seller", postRoute: "/buy-sell/seller/post-property", description: "List your property and receive enquiries from genuine buyers.", postLabel: "Post property", searchLabel: "Find buyers" },
  owner: { title: "Owner", eyebrow: "Rent out a property", icon: "⌂", color: "#7c3aed", soft: "#f5f3ff", route: "/rent/owner", postRoute: "/rent/owner/post-rent-ad", description: "Advertise your rental property to suitable tenants.", postLabel: "Post rent ad", searchLabel: "Find tenants" },
  tenant: { title: "Tenant", eyebrow: "Find a rental", icon: "⌕", color: "#c2410c", soft: "#fff7ed", route: "/rent/tenant", postRoute: "/rent/tenant/post-need", description: "Post your rental requirement and discover available homes.", postLabel: "Post rental need", searchLabel: "Search rentals" },
}

function readProfile(): Profile | null {
  try {
    const item = localStorage.getItem(PROFILE_KEY)
    return item ? JSON.parse(item) as Profile : null
  } catch { return null }
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main style={{ minHeight: "100vh", background: "linear-gradient(145deg,#f8fafc 0%,#eef7f5 100%)", color: "#102a2a", fontFamily: "Inter,DM Sans,Arial,sans-serif" }}>
    <header style={{ maxWidth: 1160, margin: "0 auto", padding: "18px 22px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
      <a href="/property" style={{ fontWeight: 900, fontSize: 20, color: "#075e54", textDecoration: "none", letterSpacing: "-.04em" }}>ZK <span style={{ color: "#22a06b" }}>PROPERTY</span></a>
      <nav style={{ display: "flex", gap: 9, alignItems: "center" }}>
        <a href="/property/login" style={{ color: "#075e54", fontSize: 13, fontWeight: 800, textDecoration: "none", padding: "9px 13px" }}>Login</a>
        <a href="/property/register" style={{ background: "#075e54", color: "#fff", borderRadius: 9, padding: "10px 14px", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>Free registration</a>
      </nav>
    </header>
    {children}
  </main>
}

function ProfileGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!readProfile()) router.replace(`/property/register?next=${encodeURIComponent(window.location.pathname)}`)
    else setReady(true)
  }, [router])
  return ready ? <>{children}</> : <Shell><div style={{ textAlign: "center", padding: 96, color: "#64748b" }}>Opening your free profile…</div></Shell>
}

export function PropertyHub() {
  return <Shell><section style={{ maxWidth: 1160, margin: "0 auto", padding: "44px 22px 70px" }}>
    <div style={{ maxWidth: 700, margin: "0 auto 38px", textAlign: "center" }}>
      <span style={{ display: "inline-block", borderRadius: 99, padding: "6px 12px", background: "#dcfce7", color: "#166534", fontSize: 12, fontWeight: 900 }}>PROPERTY BUY · SELL · RENT</span>
      <h1 style={{ fontSize: "clamp(32px,5vw,52px)", letterSpacing: "-.055em", margin: "16px 0 12px", lineHeight: 1.04 }}>Find the right home or the right person for it.</h1>
      <p style={{ color: "#52646a", lineHeight: 1.65, margin: 0 }}>Choose your role to search listings or publish your requirement for free.</p>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(225px,1fr))", gap: 16 }}>
      {(Object.keys(roles) as Role[]).map(role => <RoleCard key={role} role={role} />)}
    </div>
  </section></Shell>
}

function RoleCard({ role }: { role: Role }) {
  const item = roles[role]
  return <article style={{ background: "#fff", border: `1px solid ${item.color}25`, borderTop: `5px solid ${item.color}`, borderRadius: 17, padding: 22, boxShadow: "0 12px 28px rgba(15,23,42,.07)", display: "flex", flexDirection: "column", minHeight: 280 }}>
    <div style={{ width: 48, height: 48, display: "grid", placeItems: "center", fontSize: 27, color: item.color, background: item.soft, borderRadius: 13, fontWeight: 900 }}>{item.icon}</div>
    <div style={{ fontSize: 11, fontWeight: 900, color: item.color, textTransform: "uppercase", letterSpacing: ".08em", marginTop: 17 }}>{item.eyebrow}</div>
    <h2 style={{ margin: "5px 0 8px", fontSize: 23, letterSpacing: "-.03em" }}>{item.title}</h2>
    <p style={{ color: "#64748b", lineHeight: 1.55, fontSize: 13, margin: 0, flex: 1 }}>{item.description}</p>
    <a href={item.route} style={{ marginTop: 20, textAlign: "center", color: "#fff", background: item.color, borderRadius: 9, padding: "11px 12px", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>Explore as {item.title} →</a>
  </article>
}

export function PropertyRegistration() {
  const router = useRouter()
  const [form, setForm] = useState<Profile>({ name: "", email: "", mobile: "", location: "" })
  const [error, setError] = useState("")
  function submit(event: React.FormEvent) {
    event.preventDefault(); setError("")
    if (!/^\S+@\S+\.\S+$/.test(form.email)) return setError("Enter a valid email address.")
    if (form.mobile.replace(/\D/g, "").length < 8) return setError("Enter a valid mobile number.")
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...form, name: form.name.trim(), email: form.email.trim().toLowerCase(), location: form.location.trim() }))
    const next = new URLSearchParams(window.location.search).get("next")
    router.push(next?.startsWith("/") ? next : "/property")
  }
  return <Shell><FormCard title="Create your free property profile" subtitle="Register once to post requirements, properties and rental ads."><form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
    <Field label="Full name" value={form.name} onChange={value => setForm({ ...form, name: value })} autoComplete="name" />
    <Field label="Email ID" type="email" value={form.email} onChange={value => setForm({ ...form, email: value })} autoComplete="email" />
    <Field label="Mobile number" type="tel" value={form.mobile} onChange={value => setForm({ ...form, mobile: value })} autoComplete="tel" />
    <Field label="Location" value={form.location} onChange={value => setForm({ ...form, location: value })} placeholder="City, area or locality" />
    {error && <Notice>{error}</Notice>}
    <button style={primary}>Create free profile →</button>
    <p style={fine}>No OTP or password is requested. This simple profile is saved only in this browser.</p>
  </form></FormCard></Shell>
}

export function PropertyLogin() {
  const router = useRouter(); const [identifier, setIdentifier] = useState(""); const [error, setError] = useState("")
  function submit(event: React.FormEvent) {
    event.preventDefault(); const profile = readProfile()
    const emailMatch = profile?.email.toLowerCase() === identifier.trim().toLowerCase()
    const mobileMatch = profile?.mobile.replace(/\D/g, "") === identifier.replace(/\D/g, "")
    if (!profile || (!emailMatch && !mobileMatch)) return setError("No matching property profile is stored in this browser. Please register first.")
    router.push("/property")
  }
  return <Shell><FormCard title="Property profile login" subtitle="Enter the email ID or mobile number you used for free registration."><form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
    <Field label="Email ID or mobile number" value={identifier} onChange={setIdentifier} autoComplete="username" />
    {error && <Notice>{error}</Notice>}
    <button style={primary}>Continue →</button>
    <p style={fine}>This is a browser-profile check, not a password or OTP login.</p>
  </form></FormCard></Shell>
}

export function RolePage({ role }: { role: Role }) {
  const item = roles[role]
  return <ProfileGate><Shell><section style={{ maxWidth: 960, margin: "0 auto", padding: "38px 22px 70px" }}>
    <a href="/property" style={{ color: "#52646a", fontWeight: 700, fontSize: 13, textDecoration: "none" }}>← Property Hub</a>
    <div style={{ marginTop: 20, background: "#fff", borderRadius: 20, border: `1px solid ${item.color}28`, overflow: "hidden", boxShadow: "0 16px 36px rgba(15,23,42,.07)" }}>
      <div style={{ background: item.soft, padding: "28px clamp(22px,5vw,46px)", borderBottom: `1px solid ${item.color}20` }}><span style={{ color: item.color, fontWeight: 900, fontSize: 12, textTransform: "uppercase", letterSpacing: ".1em" }}>{item.eyebrow}</span><h1 style={{ margin: "8px 0 0", fontSize: 34, letterSpacing: "-.045em" }}>Welcome, {item.title}</h1></div>
      <div style={{ padding: "28px clamp(22px,5vw,46px)", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 16 }}>
        <a href="#search" style={actionCard(item.color, item.soft)}><span style={{ fontSize: 26 }}>⌕</span><strong>{item.searchLabel}</strong><small>Search options will appear here as listings are published.</small></a>
        <DisclaimerLink role={role} />
      </div>
    </div>
  </section></Shell></ProfileGate>
}

function DisclaimerLink({ role }: { role: Role }) {
  const item = roles[role]; const router = useRouter(); const [open, setOpen] = useState(false)
  return <><button type="button" onClick={() => setOpen(true)} style={{ ...actionCard(item.color, item.soft), textAlign: "left", cursor: "pointer" }}><span style={{ fontSize: 26 }}>＋</span><strong>{item.postLabel}</strong><small>Continue after accepting the posting disclaimer.</small></button>
    {open && <div role="dialog" aria-modal="true" style={overlay}><section style={{ maxWidth: 500, background: "#fff", borderRadius: 16, padding: 25, boxShadow: "0 20px 60px rgba(15,23,42,.25)" }}><h2 style={{ margin: 0, fontSize: 22 }}>Posting disclaimer</h2><p style={{ color: "#52646a", lineHeight: 1.6, fontSize: 14 }}>You confirm that the information you post is accurate, that you are authorised to advertise the property or requirement, and that you will not publish misleading, illegal, discriminatory or duplicate content. Listings may be reviewed or removed.</p><div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}><button type="button" onClick={() => setOpen(false)} style={secondary}>Cancel</button><button type="button" onClick={() => router.push(item.postRoute)} style={primary}>I agree & continue</button></div></section></div>}</>
}

export function PostPage({ role }: { role: Role }) {
  const item = roles[role]; const [submitted, setSubmitted] = useState(false)
  const heading = role === "seller" ? "Post your property" : role === "owner" ? "Post your rental ad" : role === "buyer" ? "Post your buying need" : "Post your rental need"
  return <ProfileGate><Shell><FormCard title={heading} subtitle="Describe the property or requirement. You can review it before publishing."><div style={{ display: "grid", gap: 14 }}>
    <PostDraftForm role={role} submitted={submitted} setSubmitted={setSubmitted} color={item.color} />
  </div></FormCard></Shell></ProfileGate>
}

function PostDraftForm({ role, submitted, setSubmitted, color }: { role: Role; submitted: boolean; setSubmitted: (value: boolean) => void; color: string }) {
  const [draft, setDraft] = useState({ title: "", location: "", budget: "", propertyType: "", details: "" })
  function saveDraft(event: React.FormEvent) {
    event.preventDefault()
    const stored = JSON.parse(localStorage.getItem("zk_property_drafts_v1") || "[]")
    stored.unshift({ id: crypto.randomUUID?.() || String(Date.now()), role, ...draft, profile: readProfile(), status: "DRAFT", createdAt: new Date().toISOString() })
    localStorage.setItem("zk_property_drafts_v1", JSON.stringify(stored.slice(0, 30)))
    setSubmitted(true)
  }
  return <>
    <Field label="Title" value={draft.title} onChange={value => setDraft({ ...draft, title: value })} placeholder={role === "seller" || role === "owner" ? "2 BHK apartment in…" : "Looking for a…"} />
    <Field label="Preferred location" value={draft.location} onChange={value => setDraft({ ...draft, location: value })} placeholder="Area, city or landmark" />
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}><Field label="Budget / rent" value={draft.budget} onChange={value => setDraft({ ...draft, budget: value })} placeholder="e.g. ₹25,000/month" /><Field label="Property type" value={draft.propertyType} onChange={value => setDraft({ ...draft, propertyType: value })} placeholder="Apartment, house, plot…" /></div>
    <label style={label}>Details<textarea required rows={5} value={draft.details} onChange={event => setDraft({ ...draft, details: event.target.value })} placeholder="Add size, move-in date, amenities or other important details" style={{ ...field, resize: "vertical" }} /></label>
    {submitted && <div style={{ background: "#dcfce7", color: "#166534", borderRadius: 9, padding: 12, fontSize: 13, fontWeight: 700 }}>Saved as a draft. Listing publication can be connected to the marketplace database next.</div>}
    <button type="button" onClick={saveDraft} style={{ ...primary, background: color }}>Save post draft</button>
  </>
}

function FormCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) { return <section style={{ maxWidth: 560, margin: "30px auto 70px", padding: "0 22px" }}><div style={{ background: "#fff", borderRadius: 18, padding: "clamp(22px,5vw,34px)", boxShadow: "0 16px 42px rgba(15,23,42,.1)", border: "1px solid #e2e8f0" }}><h1 style={{ fontSize: 28, letterSpacing: "-.04em", margin: "0 0 8px" }}>{title}</h1><p style={{ color: "#64748b", margin: "0 0 24px", lineHeight: 1.55, fontSize: 14 }}>{subtitle}</p>{children}</div></section> }
function Field({ label: labelText, value, onChange, type = "text", placeholder, autoComplete }: { label: string; value?: string; onChange?: (value: string) => void; type?: string; placeholder?: string; autoComplete?: string }) { return <label style={label}>{labelText}<input required value={value} onChange={event => onChange?.(event.target.value)} type={type} placeholder={placeholder} autoComplete={autoComplete} style={field} /></label> }
function Notice({ children }: { children: React.ReactNode }) { return <div role="alert" style={{ borderRadius: 8, padding: 11, background: "#fef2f2", color: "#991b1b", fontSize: 13 }}>{children}</div> }
const field: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", marginTop: 6, border: "1px solid #cbd5e1", borderRadius: 9, padding: "11px 12px", fontSize: 14 }
const label: React.CSSProperties = { fontSize: 12, fontWeight: 800, color: "#334155" }
const primary: React.CSSProperties = { border: 0, borderRadius: 9, background: "#075e54", color: "#fff", padding: "12px 16px", fontWeight: 800, fontSize: 14, cursor: "pointer" }
const secondary: React.CSSProperties = { border: "1px solid #cbd5e1", borderRadius: 9, background: "#fff", color: "#334155", padding: "11px 14px", fontWeight: 800, cursor: "pointer" }
const fine: React.CSSProperties = { margin: 0, textAlign: "center", color: "#64748b", fontSize: 11, lineHeight: 1.5 }
const overlay: React.CSSProperties = { position: "fixed", inset: 0, background: "rgba(15,23,42,.54)", zIndex: 50, display: "grid", placeItems: "center", padding: 18 }
function actionCard(color: string, soft: string): React.CSSProperties { return { display: "grid", gap: 8, border: `1px solid ${color}38`, borderRadius: 13, padding: 19, background: soft, color: "#102a2a", textDecoration: "none", fontFamily: "inherit" } }
