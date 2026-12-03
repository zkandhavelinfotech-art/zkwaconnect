"use client"
import { useCallback, useEffect, useMemo, useState } from "react"

type Lead = {
  id: string; name: string | null; phone: string; email: string | null; source: string | null; kind: "CUSTOMER" | "CANDIDATE"
  tags: string[]; attributes: Record<string, unknown>; createdAt: string; updatedAt: string; optedIn: boolean
  marketingConsent: { status?: string; source?: string; capturedAt?: string };
  quotation: { amount?: number; details?: string; validUntil?: string | null; status?: string; sentAt?: string };
  candidateDocuments: Array<{ id: string; name: string; uploadedAt: string; size: number }>
  conversation: { id: string; status: string; assignedUserId: string | null; lastMessageAt: string | null; assignedUser: { id: string; name: string | null } | null } | null
}
type Staff = { id: string; name: string | null; email: string }
const CUSTOMER_STATUSES = ["New", "Contacted", "Requirement Confirmed", "Quotation Sent", "Demo / Trial", "Agreement", "Service Started", "Completed", "Lost"]
const CANDIDATE_STATUSES = ["Registered", "Verification Pending", "Verified", "Interview", "Available", "Matched", "Placed"]
const displayNames: Record<string, string> = {
  service_category: "Category", service_subcategory: "Service", service_shift: "Schedule", service_area: "Area", service_start_date: "Requested start",
  service_requirements: "Requirements", meal_preference: "Meals", family_size: "Family size", preferred_timing: "Preferred timing", dietary_needs: "Dietary needs", days_per_week: "Days per week",
  job_role: "Applying for", job_experience: "Experience", job_area: "Current and preferred work areas", job_age: "Age",
  job_availability: "Availability", job_languages: "Languages", job_expected_salary: "Expected pay", job_joining_date: "Joining date", verification_status: "Document verification",
}
const inputStyle: React.CSSProperties = { width: "100%", boxSizing: "border-box", minHeight: 38, padding: "8px 10px", border: "1px solid #d7e2df", borderRadius: 7, color: "#183633", fontSize: 12, background: "#fff" }

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([])
  const [team, setTeam] = useState<Staff[]>([])
  const [kind, setKind] = useState<"CUSTOMER" | "CANDIDATE">("CUSTOMER")
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const response = await fetch("/api/leads", { cache: "no-store" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load leads.")
      setLeads(body.leads || []); setTeam(body.team || [])
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load leads.") }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])
  const visible = useMemo(() => leads.filter(lead => lead.kind === kind &&
    `${lead.name || ""} ${lead.phone} ${lead.email || ""} ${String(lead.attributes.service_subcategory || lead.attributes.job_role || "")}`.toLowerCase().includes(query.toLowerCase())), [leads, kind, query])

  async function save(lead: Lead, values: { status: string; verificationStatus: string; followUpAt: string; notes: string; assignedUserId: string; marketingConsent: boolean; quotation: { amount: number; details: string; validUntil: string; status: string } }, sendQuotation = false) {
    setNotice(""); setError("")
    try {
      const response = await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead.id, status: values.status, verificationStatus: values.verificationStatus, followUpAt: values.followUpAt || null, notes: values.notes, assignedUserId: values.assignedUserId || null, ...(sendQuotation ? { sendQuotation: true } : {}),
          ...(values.marketingConsent !== lead.optedIn ? { marketingConsent: values.marketingConsent } : {}),
          ...(lead.kind === "CUSTOMER" && (String(values.quotation.amount) !== "0" || values.quotation.details.trim() || values.quotation.status !== "DRAFT")
            ? { quotation: { ...values.quotation, validUntil: values.quotation.validUntil || null } } : {}) }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not save lead.")
      setNotice(sendQuotation ? `Quotation sent to ${lead.name || lead.phone}.` : `Saved ${lead.name || lead.phone}.`)
      await load()
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save lead.") }
  }

  const count = leads.filter(lead => lead.kind === kind).length
  return <div style={{ maxWidth: 1480, margin: "0 auto" }}>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap", marginBottom: 20 }}>
      <div>
        <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 24, fontWeight: 750, color: "#183633", margin: 0 }}>Homecare Leads</h1>
        <p style={{ fontSize: 13, color: "#647b77", margin: "5px 0 0" }}>Customer requirements and job applications captured in this workspace.</p>
      </div>
      <button onClick={() => void load()} style={{ border: "1px solid #cbd8d5", borderRadius: 7, padding: "8px 12px", background: "#fff", color: "#183633", cursor: "pointer", fontSize: 12 }}>Refresh</button>
    </header>
    {error && <div role="alert" style={{ padding: 10, borderRadius: 7, background: "#fff1f0", color: "#9f2d22", marginBottom: 12, fontSize: 12 }}>{error}</div>}
    {notice && <div role="status" style={{ padding: 10, borderRadius: 7, background: "#eaf8f1", color: "#176b4b", marginBottom: 12, fontSize: 12 }}>{notice}</div>}
    <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 11, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "14px 16px", borderBottom: "1px solid #edf1f0" }}>
        <div style={{ display: "flex", gap: 6 }}>
          {([ ["CUSTOMER", "Customer enquiries"], ["CANDIDATE", "Job seekers"] ] as const).map(([value, label]) => <button key={value} onClick={() => setKind(value)}
            style={{ border: 0, borderRadius: 7, padding: "8px 11px", background: kind === value ? "#075e54" : "#f1f5f4", color: kind === value ? "#fff" : "#526763", fontWeight: 700, cursor: "pointer", fontSize: 12 }}>
            {label} <span style={{ opacity: .8 }}>({leads.filter(lead => lead.kind === value).length})</span>
          </button>)}
        </div>
        <input aria-label="Search leads" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search name, phone, service…" style={{ ...inputStyle, maxWidth: 300 }} />
      </div>
      {loading ? <p style={{ padding: 24, color: "#647b77", fontSize: 13 }}>Loading leads…</p> : visible.length ? <div style={{ display: "grid", gap: 12, padding: 14 }}>
        {visible.map(lead => <LeadCard key={lead.id} lead={lead} team={team} onSave={save} onRefresh={load} />)}
      </div> : <div style={{ padding: "44px 20px", textAlign: "center" }}>
        <div style={{ fontSize: 28, marginBottom: 8 }}>{kind === "CUSTOMER" ? "🏠" : "🧑‍⚕️"}</div>
        <strong style={{ color: "#183633", fontSize: 14 }}>{query ? "No matching leads" : `No ${kind === "CUSTOMER" ? "customer enquiries" : "job seeker registrations"} yet`}</strong>
        <p style={{ color: "#647b77", fontSize: 12, margin: "6px 0 0" }}>New WhatsApp enquiries appear here after the intake workflow captures them.</p>
      </div>}
      <div style={{ padding: "10px 16px", borderTop: "1px solid #edf1f0", color: "#647b77", fontSize: 11 }}>{visible.length} shown · {count} total in this workspace</div>
    </section>
  </div>
}

function LeadCard({ lead, team, onSave, onRefresh }: { lead: Lead; team: Staff[]; onSave: (lead: Lead, values: { status: string; verificationStatus: string; followUpAt: string; notes: string; assignedUserId: string; marketingConsent: boolean; quotation: { amount: number; details: string; validUntil: string; status: string } }, sendQuotation?: boolean) => Promise<void>; onRefresh: () => Promise<void> }) {
  const attributes = lead.attributes || {}
  const isCandidate = lead.kind === "CANDIDATE"
  const [status, setStatus] = useState(String(attributes.lead_status || (isCandidate ? "Registered" : "New")))
  const [verificationStatus, setVerificationStatus] = useState(String(attributes.verification_status || "Pending"))
  const [followUpAt, setFollowUpAt] = useState(String(attributes.follow_up_at || ""))
  const [notes, setNotes] = useState(String(attributes.lead_notes || ""))
  const [assignedUserId, setAssignedUserId] = useState(String(lead.conversation?.assignedUserId || attributes.assigned_staff_user_id || ""))
  const [marketingConsent, setMarketingConsent] = useState(lead.optedIn)
  const [quoteAmount, setQuoteAmount] = useState(String(lead.quotation?.amount ?? ""))
  const [quoteDetails, setQuoteDetails] = useState(String(lead.quotation?.details || ""))
  const [quoteValidUntil, setQuoteValidUntil] = useState(String(lead.quotation?.validUntil || "").slice(0, 10))
  const [quoteStatus, setQuoteStatus] = useState(String(lead.quotation?.status || "DRAFT"))
  const [uploadLink, setUploadLink] = useState("")
  const [documentError, setDocumentError] = useState("")
  const [documentBusy, setDocumentBusy] = useState(false)
  const details = Object.entries(attributes).filter(([key, value]) => displayNames[key] && value !== "" && value != null)
  async function createUploadLink() {
    setDocumentBusy(true); setDocumentError("")
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/documents-link`, { method: "POST" })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not create upload link.")
      setUploadLink(body.url)
    } catch (reason) { setDocumentError(reason instanceof Error ? reason.message : "Could not create upload link.") }
    finally { setDocumentBusy(false) }
  }
  async function deleteDocument(documentId: string) {
    if (!window.confirm("Delete this candidate document permanently?")) return
    setDocumentError("")
    const response = await fetch(`/api/leads/${encodeURIComponent(lead.id)}/documents/${encodeURIComponent(documentId)}`, { method: "DELETE" })
    const body = await response.json()
    if (!response.ok) { setDocumentError(body.error || "Could not delete document."); return }
    await onRefresh()
  }
  return <article style={{ border: "1px solid #e5ecea", borderRadius: 9, padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,230px),1fr))", gap: 16, alignItems: "start" }}>
    <div>
      <div style={{ fontFamily: "Sora,sans-serif", fontSize: 14, fontWeight: 700, color: "#183633" }}>{lead.name || "Name not provided"}</div>
      <a href={`https://wa.me/${lead.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: 4, color: "#08786b", fontSize: 12 }}>{lead.phone}</a>
      {lead.email && <div style={{ marginTop: 3, color: "#526763", fontSize: 11 }}>{lead.email}</div>}
      <div style={{ marginTop: 8, color: "#84938f", fontSize: 10 }}>Added {new Date(lead.createdAt).toLocaleDateString()} · {lead.source || "WhatsApp"}</div>
      {lead.conversation?.assignedUser?.name && <div style={{ marginTop: 5, color: "#647b77", fontSize: 10 }}>Inbox owner: {lead.conversation.assignedUser.name}</div>}
    </div>
    <div style={{ display: "grid", gap: 6 }}>
      {details.map(([key, value]) => <div key={key} style={{ fontSize: 11, color: "#526763", lineHeight: 1.45 }}><strong style={{ color: "#183633" }}>{displayNames[key]}:</strong> {String(value)}</div>)}
      {!details.length && <span style={{ fontSize: 11, color: "#84938f" }}>Requirement details will appear when captured.</span>}
    </div>
    <div style={{ display: "grid", gap: 8 }}>
      <label style={{ fontSize: 10, color: "#647b77", fontWeight: 700 }}>STATUS
        <select value={status} onChange={event => setStatus(event.target.value)} style={inputStyle}>
          {(isCandidate ? CANDIDATE_STATUSES : CUSTOMER_STATUSES).map(item => <option key={item}>{item}</option>)}
        </select>
      </label>
      <label style={{ fontSize: 10, color: "#647b77", fontWeight: 700 }}>ASSIGN STAFF
        <select value={assignedUserId} onChange={event => setAssignedUserId(event.target.value)} style={inputStyle}>
          <option value="">Unassigned</option>{team.map(member => <option key={member.id} value={member.id}>{member.name || member.email}</option>)}
        </select>
      </label>
      {isCandidate && <label style={{ fontSize: 10, color: "#647b77", fontWeight: 700 }}>DOCUMENT VERIFICATION
        <select value={verificationStatus} onChange={event => setVerificationStatus(event.target.value)} style={inputStyle}>
          {["Pending", "Documents Requested", "Documents Received", "Verified", "Rejected", "Not Required"].map(item => <option key={item}>{item}</option>)}
        </select>
      </label>}
      <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 11, color: "#526763", lineHeight: 1.4 }}>
        <input type="checkbox" checked={marketingConsent} onChange={event => setMarketingConsent(event.target.checked)} style={{ marginTop: 2 }} />
        I have recorded the person&apos;s explicit consent for marketing updates/offers
      </label>
    </div>
    <div style={{ display: "grid", gap: 8 }}>
      <label style={{ fontSize: 10, color: "#647b77", fontWeight: 700 }}>FOLLOW UP
        <input type="date" value={followUpAt.slice(0, 10)} onChange={event => setFollowUpAt(event.target.value)} style={inputStyle} />
      </label>
      <label style={{ fontSize: 10, color: "#647b77", fontWeight: 700 }}>STAFF NOTES / QUOTATION
        <textarea value={notes} onChange={event => setNotes(event.target.value)} placeholder="Quotation, placement or follow-up notes" rows={2} style={{ ...inputStyle, resize: "vertical" }} />
      </label>
      {lead.kind === "CUSTOMER" && <div style={{ borderTop: "1px solid #e5ecea", paddingTop: 8, display: "grid", gap: 7 }}>
        <strong style={{ fontSize: 10, color: "#183633" }}>SERVICE QUOTATION · INR</strong>
        <input aria-label="Quotation amount in INR" type="number" min="0" step="0.01" value={quoteAmount} onChange={event => setQuoteAmount(event.target.value)} placeholder="Total amount" style={inputStyle} />
        <textarea aria-label="Quotation details" value={quoteDetails} onChange={event => setQuoteDetails(event.target.value)} placeholder="Service, hours, schedule and quotation notes" rows={2} style={{ ...inputStyle, resize: "vertical" }} />
        <input aria-label="Quotation valid until" type="date" value={quoteValidUntil} onChange={event => setQuoteValidUntil(event.target.value)} style={inputStyle} />
        <select aria-label="Quotation status" value={quoteStatus} onChange={event => setQuoteStatus(event.target.value)} style={inputStyle}>
          {(quoteStatus === "SENT" ? ["DRAFT", "SENT", "ACCEPTED", "DECLINED", "EXPIRED"] : ["DRAFT", "ACCEPTED", "DECLINED", "EXPIRED"]).map(value => <option key={value} value={value} disabled={value === "SENT"}>{value === "SENT" ? "Sent" : value}</option>)}
        </select>
        {lead.quotation?.sentAt && <span style={{ color: "#647b77", fontSize: 10 }}>Last marked sent {new Date(lead.quotation.sentAt).toLocaleDateString()}</span>}
      </div>}
      {isCandidate && <div style={{ borderTop: "1px solid #e5ecea", paddingTop: 8, display: "grid", gap: 7 }}>
        <strong style={{ fontSize: 10, color: "#183633" }}>PRIVATE CANDIDATE DOCUMENTS</strong>
        <button type="button" disabled={documentBusy} onClick={() => void createUploadLink()} style={{ justifySelf: "start", border: "1px solid #b8ceca", borderRadius: 6, background: "#fff", padding: "7px 9px", color: "#075e54", fontSize: 11, fontWeight: 700 }}>
          {documentBusy ? "Creating link…" : "Create 48-hour upload link"}
        </button>
        {uploadLink && <input aria-label="Secure candidate upload link" readOnly value={uploadLink} onFocus={event => event.currentTarget.select()} style={inputStyle} />}
        {lead.candidateDocuments.map(doc => <div key={doc.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 10 }}>
          <a href={`/api/leads/${encodeURIComponent(lead.id)}/documents/${encodeURIComponent(doc.id)}`} style={{ color: "#08786b" }}>{doc.name}</a>
          <button type="button" onClick={() => void deleteDocument(doc.id)} style={{ border: 0, background: "transparent", color: "#b91c1c", cursor: "pointer", fontSize: 10 }}>Delete</button>
        </div>)}
        {documentError && <span role="alert" style={{ color: "#b91c1c", fontSize: 10 }}>{documentError}</span>}
      </div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 7 }}>
        <button onClick={() => void onSave(lead, { status, verificationStatus, followUpAt, notes, assignedUserId, marketingConsent,
          quotation: { amount: Number(quoteAmount || 0), details: quoteDetails, validUntil: quoteValidUntil, status: quoteStatus } })} style={{ border: "1px solid #b8ceca", borderRadius: 7, padding: "8px 13px", background: "#fff", color: "#075e54", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Save lead</button>
        {!isCandidate && <button onClick={() => void onSave(lead, { status, verificationStatus, followUpAt, notes, assignedUserId, marketingConsent,
          quotation: { amount: Number(quoteAmount || 0), details: quoteDetails, validUntil: quoteValidUntil, status: quoteStatus } }, true)} style={{ border: 0, borderRadius: 7, padding: "8px 13px", background: "#075e54", color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Send quotation</button>}
      </div>
    </div>
  </article>
}
