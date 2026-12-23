"use client"
import { useEffect, useState } from "react"

type Phone = { id:string; phoneNumber:string; displayName:string|null; wabaId:string }
type Template = { id:string; wabaId:string; name:string; language:string; status:string; content:string|null; components?:any }
type CostQuote = { category:string; mode:string; currency:string; currencyMatches:boolean; pricingReady:boolean; rateCardReviewedAt:string|null; rateCardSource:string|null; totalMessages:number; serviceWindowFreeMessages:number; billableMessages:number; estimatedMetaCost:number|null; estimatedZkwaFee:number|null; estimatedWalletDebit:number|null; remainingPlanMessages:number|null; planLimitExceeded:boolean; metaAllowanceNote:string }
type Campaign = {
  id:string; name:string; status:string; audienceType:string; totalCount:number; sentCount:number;
  deliveredCount:number; readCount:number; failedCount:number; createdAt:string; scheduledAt?:string|null;
  phoneNumberId:string; templateId?:string|null; audienceLabels?:string[]|null; templateParameters?:Record<string,string>|null;
  phoneNumber:{displayName:string|null;phoneNumber:string}; template:{name:string;language:string;status:string;content:string|null}|null
}

const inputStyle: React.CSSProperties = {
  width:"100%",boxSizing:"border-box",minHeight:38,padding:"8px 11px",
  border:"1.5px solid #cbd5e1",borderRadius:8,fontSize:13,color:"#0f172a",background:"#fff",outline:"none"
}

const STATUS_STYLE: Record<string, { bg: string; border: string; color: string; label: string }> = {
  DRAFT: { bg: "#f1f5f9", border: "#cbd5e1", color: "#475569", label: "Draft" },
  SCHEDULED: { bg: "#eff6ff", border: "#bfdbfe", color: "#1d4ed8", label: "Scheduled" },
  RUNNING: { bg: "#f0fdf4", border: "#86efac", color: "#166534", label: "Sending ●" },
  STARTING: { bg: "#f0fdf4", border: "#86efac", color: "#166534", label: "Starting…" },
  COMPLETED: { bg: "#ecfdf5", border: "#a7f3d0", color: "#065f46", label: "Completed" },
  PAUSED: { bg: "#fffbeb", border: "#fde68a", color: "#b45309", label: "Paused" },
  PENDING_APPROVAL: { bg: "#fff7ed", border: "#fed7aa", color: "#9a3412", label: "Awaiting approval" },
  FAILED: { bg: "#fef2f2", border: "#fecaca", color: "#991b1b", label: "Failed" },
  CANCELLED: { bg: "#f8fafc", border: "#e2e8f0", color: "#64748b", label: "Cancelled" },
}

export default function CampaignsPage() {
  const [campaigns,setCampaigns]=useState<Campaign[]>([])
  const [phones,setPhones]=useState<Phone[]>([])
  const [templates,setTemplates]=useState<Template[]>([])
  const [audienceTags,setAudienceTags]=useState<{tag:string;count:number}[]>([])
  const [requiresBroadcastApproval,setRequiresBroadcastApproval]=useState(false)
  const [canApproveBroadcasts,setCanApproveBroadcasts]=useState(false)
  const [throttleReports, setThrottleReports] = useState<any[]>([])
  
  // Create state
  const [createOpen, setCreateOpen] = useState(false)
  const [name,setName]=useState("")
  const [phoneNumberId,setPhoneNumberId]=useState("")
  const [templateId,setTemplateId]=useState("")
  const [templateParameters,setTemplateParameters]=useState<Record<string,string>>({})
  const [audienceType,setAudienceType]=useState<"ALL"|"TAGS">("ALL")
  const [labels,setLabels]=useState<string[]>([])
  const [sendPacing,setSendPacing]=useState("AUTO")
  const [estimate,setEstimate]=useState<number|null>(null)
  const [costQuote,setCostQuote]=useState<CostQuote|null>(null)
  const [quoteError,setQuoteError]=useState("")
  const [saving,setSaving]=useState(false)

  // Edit state
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null)
  const [editName, setEditName] = useState("")
  const [editPhoneNumberId, setEditPhoneNumberId] = useState("")
  const [editTemplateId, setEditTemplateId] = useState("")
  const [editAudienceType, setEditAudienceType] = useState<"ALL" | "TAGS">("ALL")
  const [editLabels, setEditLabels] = useState<string[]>([])
  const [editParameters, setEditParameters] = useState<Record<string, string>>({})
  const [editEstimate, setEditEstimate] = useState<number | null>(null)
  const [editCostQuote, setEditCostQuote] = useState<CostQuote|null>(null)
  const [editQuoteError, setEditQuoteError] = useState("")
  const [updating, setUpdating] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  async function deleteCampaign(id: string, name: string) {
    if (!window.confirm(`Are you sure you want to delete campaign "${name}"?`)) return
    setDeletingId(id)
    try {
      const res = await fetch(`/api/campaigns?id=${id}`, { method: "DELETE" })
      if (!res.ok) {
        const body = await res.json()
        throw new Error(body.error || "Failed to delete campaign.")
      }
      setEditingCampaign(null)
      setRefresh(v => v + 1)
    } catch (err: any) {
      alert(err.message || "Could not delete campaign.")
    } finally {
      setDeletingId(null)
    }
  }

  // Smart Retargeting state (AiSensy-Style Engine)
  const [retargetModalCampaign, setRetargetModalCampaign] = useState<Campaign | null>(null)
  const [retargetFilter, setRetargetFilter] = useState<"READ" | "UNREAD" | "FAILED" | "DELIVERED">("READ")
  const [retargetTemplateId, setRetargetTemplateId] = useState("")
  const [retargetParameters, setRetargetParameters] = useState<Record<string, string>>({})
  const [retargetName, setRetargetName] = useState("")
  const [retargeting, setRetargeting] = useState(false)

  const [loading,setLoading]=useState(true)
  const [launchingId,setLaunchingId]=useState("")
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [refresh,setRefresh]=useState(0)

  // Load initial campaigns, phones, templates, tags
  useEffect(()=>{
    let active=true
    setLoading(true)
    fetch("/api/campaigns")
      .then(async response=>{
        const body=await response.json()
        if(!response.ok) throw new Error(body.error||"Could not load campaigns.")
        if(active){
          setCampaigns(body.campaigns||[])
          setPhones(body.phoneNumbers||[])
          setTemplates(body.templates||[])
          setAudienceTags(body.audienceTags||[])
          setRequiresBroadcastApproval(Boolean(body.requiresBroadcastApproval))
          setCanApproveBroadcasts(Boolean(body.canApproveBroadcasts))
          if(body.phoneNumbers?.length && !phoneNumberId) setPhoneNumberId(body.phoneNumbers[0].id)
        }
      })
      .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Could not load campaigns.")})
      .finally(()=>{if(active)setLoading(false)})

    fetch("/api/campaigns/throttle")
      .then(r => r.json())
      .then(d => { if (active && d.phoneNumbers) setThrottleReports(d.phoneNumbers) })
      .catch(() => null)
    return ()=>{active=false}
  },[refresh])

  // Live estimate for Create form
  useEffect(()=>{
    let active=true
    setEstimate(null)
    setCostQuote(null); setQuoteError("")
    const query=new URLSearchParams({estimate:"1",labels:audienceType==="TAGS"?labels.join(","):""})
    if (templateId) query.set("templateId", templateId)
    if (phoneNumberId) query.set("phoneNumberId", phoneNumberId)
    if(audienceType==="TAGS"&&!labels.length){setEstimate(0);return}
    fetch(`/api/campaigns?${query.toString()}`).then(response=>response.json()).then(body=>{if(active&&typeof body.count==="number"){setEstimate(body.count);setCostQuote(body.quote||null);setQuoteError(body.quoteError||"")}}).catch(()=>{})
    return ()=>{active=false}
  },[audienceType,labels,templateId,phoneNumberId,refresh])

  // Live estimate for Edit form
  useEffect(() => {
    if (!editingCampaign) return
    let active = true
    setEditEstimate(null)
    setEditCostQuote(null); setEditQuoteError("")
    const query = new URLSearchParams({ estimate: "1", labels: editAudienceType === "TAGS" ? editLabels.join(",") : "" })
    if (editTemplateId) query.set("templateId", editTemplateId)
    if (editPhoneNumberId) query.set("phoneNumberId", editPhoneNumberId)
    if (editAudienceType === "TAGS" && !editLabels.length) { setEditEstimate(0); return }
    fetch(`/api/campaigns?${query.toString()}`).then(r => r.json()).then(b => { if (active && typeof b.count === "number") { setEditEstimate(b.count); setEditCostQuote(b.quote||null); setEditQuoteError(b.quoteError||"") } }).catch(() => {})
    return () => { active = false }
  }, [editingCampaign, editAudienceType, editLabels, editTemplateId, editPhoneNumberId])

  const selectedTemplate = templates.find(template => template.id === templateId)
  const templateVariables = [...new Set([...(selectedTemplate?.content || "").matchAll(/\{\{(\d+)\}\}/g)].map(match => match[1]))]
    .sort((a,b) => Number(a) - Number(b))

  const editSelectedTemplate = templates.find(template => template.id === editTemplateId)
  const editTemplateVariables = [...new Set([...(editSelectedTemplate?.content || "").matchAll(/\{\{(\d+)\}\}/g)].map(match => match[1]))]
    .sort((a,b) => Number(a) - Number(b))

  async function createCampaign(event:React.FormEvent, launchImmediately = false){
    event.preventDefault();setSaving(true);setError("");setNotice("")
    try{
      const response=await fetch("/api/campaigns",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({name,phoneNumberId,templateId,audienceType,
          audienceLabels:audienceType==="TAGS"?labels:[],templateParameters})})
      const body=await response.json()
      if(!response.ok)throw new Error(body.error||"Could not save campaign draft.")
      
      if (launchImmediately && body.campaign?.id) {
        await launchCampaign(body.campaign.id)
      } else {
        setNotice(`✓ Draft saved for ${body.campaign.totalCount} opted-in contact(s). Click Launch in the list below to send.`)
      }
      setName("");setLabels([]);setTemplateParameters({});setCreateOpen(false);setRefresh(value=>value+1)
    }catch(reason){setError(reason instanceof Error?reason.message:"Could not save campaign draft.")}
    finally{setSaving(false)}
  }

  function startEditing(c: Campaign) {
    setEditingCampaign(c)
    setEditName(c.name)
    setEditPhoneNumberId(c.phoneNumberId)
    setEditTemplateId(c.templateId || "")
    setEditAudienceType((c.audienceType as "ALL" | "TAGS") || "ALL")
    setEditLabels(Array.isArray(c.audienceLabels) ? (c.audienceLabels as string[]) : [])
    setEditParameters(c.templateParameters && typeof c.templateParameters === "object" ? (c.templateParameters as Record<string, string>) : {})
    setError("")
    setNotice("")
  }

  async function saveCampaignEdits(launchNow = false) {
    if (!editingCampaign) return
    setUpdating(true)
    setError("")
    setNotice("")
    try {
      const res = await fetch(`/api/campaigns/${editingCampaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          phoneNumberId: editPhoneNumberId,
          templateId: editTemplateId,
          audienceType: editAudienceType,
          audienceLabels: editAudienceType === "TAGS" ? editLabels : [],
          templateParameters: editParameters,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Failed to update campaign.")

      if (launchNow) {
        setEditingCampaign(null)
        await launchCampaign(editingCampaign.id)
      } else {
        setNotice(`✓ Campaign "${editName}" updated successfully!`)
        setEditingCampaign(null)
        setRefresh(v => v + 1)
      }
    } catch (err: any) {
      setError(err.message || "Failed to update campaign.")
    } finally {
      setUpdating(false)
    }
  }

  function openRetargetModal(c: Campaign) {
    setRetargetModalCampaign(c)
    setRetargetFilter("READ")
    setRetargetName(`[Retarget - Read] ${c.name}`)
    setRetargetTemplateId(c.templateId || "")
    setRetargetParameters({})
  }

  async function createRetargetCampaign(e: React.FormEvent, launchNow: boolean) {
    e.preventDefault()
    if (!retargetModalCampaign) return
    setRetargeting(true)
    setError(""); setNotice("")
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: retargetName,
          phoneNumberId: retargetModalCampaign.phoneNumberId,
          templateId: retargetTemplateId,
          audienceType: "RETARGET",
          audienceLabels: [retargetModalCampaign.id, retargetFilter],
          templateParameters: retargetParameters,
        })
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || "Failed to create retargeting campaign.")
      if (launchNow && body.campaign?.id) {
        await launchCampaign(body.campaign.id)
      } else {
        setNotice(`✓ Retargeting campaign draft "${retargetName}" created! Launch it when ready.`)
      }
      setRetargetModalCampaign(null)
      setRefresh(v => v + 1)
    } catch (err: any) {
      setError(err.message || "Failed to create retargeting campaign.")
    } finally {
      setRetargeting(false)
    }
  }

  async function launchCampaign(id:string, approve=false){
    if(!approve&&!window.confirm(requiresBroadcastApproval ? "Submit this broadcast for approval? It will not send until a different workspace owner or admin approves it." : "Send this approved template to the campaign's opted-in audience?"))return
    if(approve&&!window.confirm("Approve and queue this WhatsApp broadcast for delivery?"))return
    setLaunchingId(id);setError("");setNotice("")
    try{
      const response=await fetch("/api/campaigns",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action:approve?"approve_launch":"launch"})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||"Campaign could not be launched.")
      setNotice(data.message);setRefresh(value=>value+1)
    }catch(reason){setError(reason instanceof Error?reason.message:"Campaign could not be launched.")}
    finally{setLaunchingId("")}
  }

  const approvedTemplatesForPhone = (id:string) => {
    const wabaId = phones.find(phone => phone.id === id)?.wabaId
    return templates.filter(template => template.status === "APPROVED" && template.wabaId === wabaId)
  }
  const approvedTemplates = approvedTemplatesForPhone(phoneNumberId)
  const editApprovedTemplates = approvedTemplatesForPhone(editPhoneNumberId)
  const retargetApprovedTemplates = approvedTemplatesForPhone(retargetModalCampaign?.phoneNumberId || "")

  return (
    <div style={{ maxWidth: 1200, margin: "0 auto", paddingBottom: 60 }}>
      {/* Header bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ fontFamily: "Sora, sans-serif", fontSize: 24, fontWeight: 800, color: "#0f172a", margin: 0 }}>
            WhatsApp Campaigns
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0" }}>
            Broadcast approved WhatsApp templates to opted-in audiences, edit campaign drafts, and track delivery analytics.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { setCreateOpen(v => !v); setEditingCampaign(null) }}
          style={{
            background: createOpen ? "#e2e8f0" : "#075e54",
            color: createOpen ? "#334155" : "#fff",
            border: 0,
            borderRadius: 8,
            padding: "10px 18px",
            fontSize: 13,
            fontWeight: 800,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            boxShadow: createOpen ? "none" : "0 2px 6px rgba(7,94,84,0.3)"
          }}
        >
          <span>{createOpen ? "✕ Close Form" : "➕ Create New Campaign"}</span>
        </button>
      </div>

      {error && <div role="alert" style={{ padding: "12px 16px", background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 8, marginBottom: 16, fontSize: 13, fontWeight: 600 }}>{error}</div>}
      {notice && <div role="status" style={{ padding: "12px 16px", background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534", borderRadius: 8, marginBottom: 16, fontSize: 13, fontWeight: 700 }}>{notice}</div>}

      {/* Smart Broadcast Throttle & Tier Warming Banner (Anti-Ban Guard) */}
      {throttleReports.length > 0 && (
        <section style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 12, padding: "14px 18px", marginBottom: 20, boxShadow: "0 2px 6px rgba(0,0,0,0.03)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 18 }}>🛡️</span>
              <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 13, fontWeight: 800, margin: 0, color: "#0f172a" }}>
                Smart Broadcast Throttle &amp; Tier Warming (Anti-Ban &amp; Meta 24-hr Policy Engine)
              </h3>
            </div>
            <span style={{ fontSize: 11, color: "#166534", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "2px 8px", borderRadius: 12, fontWeight: 700 }}>
              ⚡ Dynamic Jitter (25ms–75ms) &amp; 24-hr Quota Watchdog Active
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 10 }}>
            {throttleReports.map(phone => {
              const isRed = phone.qualityRating === "RED"
              const isYellow = phone.qualityRating === "YELLOW"
              return (
                <div key={phone.id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 14px", fontSize: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, color: "#1e293b" }}>📱 {phone.displayName || phone.phoneNumber}</span>
                    <span style={{
                      fontSize: 10,
                      fontWeight: 800,
                      padding: "2px 6px",
                      borderRadius: 4,
                      background: isRed ? "#fee2e2" : isYellow ? "#fef3c7" : "#dcfce7",
                      color: isRed ? "#991b1b" : isYellow ? "#92400e" : "#166534",
                    }}>
                      {isRed ? "🔴 RED (Paused - Anti-Ban)" : isYellow ? "🟡 MEDIUM (Throttled)" : "🟢 HIGH Quality"}
                    </span>
                  </div>
                  <div style={{ color: "#64748b", fontSize: 11, display: "flex", justifyContent: "space-between", marginTop: 4 }}>
                    <span>Tier: <strong>{phone.messagingTier}</strong></span>
                    <span>24h Remaining: <strong>{phone.dailyRemaining} msgs</strong></span>
                  </div>
                  {phone.isWarming && (
                    <div style={{ marginTop: 6, fontSize: 10, color: "#0369a1", background: "#f0f9ff", border: "1px solid #bae6fd", padding: "3px 6px", borderRadius: 4, fontWeight: 600 }}>
                      🌱 Tier Warming Active (Stage {phone.warmingStage}/3 &bull; Max {phone.effectiveSendRate} msg/s with Anti-Ban Jitter)
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* CREATE NEW CAMPAIGN (Collapsible) */}
      {createOpen && (
        <section style={{ background: "#fff", border: "1.5px solid #075e54", borderRadius: 12, padding: 22, marginBottom: 24, boxShadow: "0 10px 25px rgba(0,0,0,0.05)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #f1f5f9", paddingBottom: 10 }}>
            <h2 style={{ fontFamily: "Sora, sans-serif", fontSize: 16, fontWeight: 800, margin: 0, color: "#075e54" }}>
              ✨ Design New WhatsApp Campaign
            </h2>
            <span style={{ fontSize: 11, background: "#f0fdf4", color: "#166534", padding: "3px 8px", borderRadius: 12, fontWeight: 700 }}>
              Draft Mode
            </span>
          </div>

          {!phones.length || !approvedTemplates.length ? (
            <div style={{ fontSize: 13, color: "#64748b", background: "#f8fafc", padding: 16, borderRadius: 8 }}>
              ⚠️ You need a connected WhatsApp number and at least 1 approved template to launch campaigns. <a href="/app/templates" style={{ color: "#075e54", fontWeight: 700 }}>Open Templates</a>
            </div>
          ) : (
            <form onSubmit={e => createCampaign(e, false)}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                    Campaign Name <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    placeholder="e.g. November Masterclass Admission Offer"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                    Sender WhatsApp Line <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <select required value={phoneNumberId} onChange={e => { setPhoneNumberId(e.target.value); setTemplateId(""); setTemplateParameters({}) }} style={inputStyle}>
                    {phones.map(p => (
                      <option key={p.id} value={p.id}>
                        📱 {p.displayName || p.phoneNumber} (+{p.phoneNumber})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, marginTop: 14 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                    Approved WhatsApp Template ({approvedTemplates.length} available) <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <select
                    required
                    value={templateId}
                    onChange={e => { setTemplateId(e.target.value); setTemplateParameters({}) }}
                    style={inputStyle}
                  >
                    <option value="">-- Choose an approved template --</option>
                    {approvedTemplates.map(t => (
                      <option key={t.id} value={t.id}>{t.name} ({t.language})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                    Target Audience <span style={{ color: "#dc2626" }}>*</span>
                  </label>
                  <select value={audienceType} onChange={e => setAudienceType(e.target.value as "ALL" | "TAGS")} style={inputStyle}>
                    <option value="ALL">All Opted-In Contacts</option>
                    <option value="TAGS">Contacts Matching Specific Tags</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                    ⚡ Send Pacing &amp; Anti-Ban Rate Limiter
                  </label>
                  <select value={sendPacing} onChange={e => setSendPacing(e.target.value)} style={inputStyle}>
                    <option value="AUTO">🛡️ Safe Auto (Recommended &bull; Adheres to Phone Tier)</option>
                    <option value="25">25 msgs/sec (Tier 1 safe limit)</option>
                    <option value="50">50 msgs/sec (Tier 2 high throughput)</option>
                    <option value="100">100 msgs/sec (Tier 3/4 turbo velocity)</option>
                  </select>
                </div>
              </div>

              {/* Tag filtering section */}
              {audienceType === "TAGS" && (
                <div style={{ marginTop: 14, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 12 }}>
                  <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 6 }}>
                    Select Target Tags (Contacts with ANY of these tags will receive the campaign):
                  </span>
                  {audienceTags.length ? (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {audienceTags.map(item => {
                        const on = labels.includes(item.tag)
                        return (
                          <button
                            type="button"
                            key={item.tag}
                            onClick={() => setLabels(curr => on ? curr.filter(l => l !== item.tag) : [...curr, item.tag])}
                            style={{
                              border: `1.5px solid ${on ? "#075e54" : "#cbd5e1"}`,
                              background: on ? "#075e54" : "#fff",
                              color: on ? "#fff" : "#334155",
                              borderRadius: 14,
                              padding: "5px 12px",
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {on ? "✓ " : ""}{item.tag} ({item.count})
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      No contact tags found. Tag contacts on the <a href="/app/contacts" style={{ color: "#075e54", fontWeight: 700 }}>Contacts</a> page to use tag filtering.
                    </div>
                  )}
                </div>
              )}

              {/* Audience reach estimate */}
              <div style={{ marginTop: 12, padding: "8px 12px", background: "#f1f5f9", borderRadius: 6, fontSize: 12, color: estimate === 0 ? "#b91c1c" : "#0f172a", display: "flex", alignItems: "center", gap: 8 }}>
                <span>🎯 <strong>Audience Reach:</strong></span>
                <span>{estimate === null ? "Calculating audience…" : `${estimate.toLocaleString()} opted-in contact(s)`}</span>
                {estimate !== null && estimate > 500 && (
                  <span style={{ color: "#b45309", marginLeft: "auto", fontSize: 11, fontWeight: 700 }}>
                    ⚠️ Single launch capped at 500. Filter with tags to target smaller segments.
                  </span>
                )}
              </div>
              {(costQuote || quoteError) && <div style={{ marginTop: 8, padding: 12, background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 12, color: "#334155" }}>
                <strong>Estimated message charges · {costQuote?.category || "Template"} · {costQuote?.mode || "Billing mode"}</strong>
                {costQuote ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 6, marginTop: 8 }}>
                  <span>Estimated Meta cost: {costQuote.estimatedMetaCost == null ? "Unavailable" : `${costQuote.currency} ${costQuote.estimatedMetaCost.toFixed(2)}`}</span>
                  <span>ZKWAConnect fee: {costQuote.estimatedZkwaFee == null ? "Unavailable" : `${costQuote.currency} ${costQuote.estimatedZkwaFee.toFixed(2)}`}</span>
                  <span>Wallet debit: {costQuote.estimatedWalletDebit == null ? "Unavailable" : `${costQuote.currency} ${costQuote.estimatedWalletDebit.toFixed(2)}`}</span>
                  <span>Utility service-window free: {costQuote.serviceWindowFreeMessages}</span>
                  <span>Plan messages remaining: {costQuote.remainingPlanMessages == null ? "Unlimited" : costQuote.remainingPlanMessages}</span>
                </div> : null}
                {quoteError && <p style={{ color: "#b45309", margin: "8px 0 0" }}>{quoteError}</p>}
                {costQuote && (!costQuote.currencyMatches || !costQuote.pricingReady || costQuote.planLimitExceeded) && <p style={{ color: "#b91c1c", margin: "8px 0 0", fontWeight: 700 }}>
                  {costQuote.planLimitExceeded ? "This audience exceeds the remaining plan message limit." : costQuote.mode === "DIRECT" ? "The Meta cost estimate is unavailable until the rate card is reviewed in the matching currency. Meta still bills your connected account directly." : !costQuote.currencyMatches ? "Workspace and rate-card currencies do not match. Wallet billing is blocked until corrected." : "Current reviewed Meta rate card is missing. Wallet billing is blocked until rates and their source are reviewed."}
                </p>}
                <p style={{ color: "#64748b", margin: "8px 0 0" }}>Estimate only. Meta account-level free allowances are not included. {costQuote?.metaAllowanceNote}</p>
              </div>}

              {/* Template variables & Live Preview */}
              {selectedTemplate && (
                <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
                  <div>
                    <h4 style={{ fontSize: 12, fontWeight: 700, color: "#334155", margin: "0 0 8px" }}>
                      Template Variables ({templateVariables.length} variable{templateVariables.length === 1 ? "" : "s"} required):
                    </h4>
                    {templateVariables.length > 0 ? (
                      <div style={{ display: "grid", gap: 8 }}>
                        {templateVariables.map(num => (
                          <div key={num}>
                            <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>Variable {"{{" + num + "}}"}:</span>
                            <input
                              required
                              placeholder={`Value for {{${num}}}`}
                              value={templateParameters[num] || ""}
                              onChange={e => setTemplateParameters(curr => ({ ...curr, [num]: e.target.value }))}
                              style={inputStyle}
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{ fontSize: 11, color: "#64748b", margin: 0 }}>This template has no dynamic variables.</p>
                    )}
                  </div>

                  <div>
                    <h4 style={{ fontSize: 12, fontWeight: 700, color: "#334155", margin: "0 0 8px" }}>
                      WhatsApp Message Preview:
                    </h4>
                    <div style={{ background: "#e5ddd5", padding: 14, borderRadius: 10, border: "1px solid #cbd5e1" }}>
                      <div style={{ background: "#fff", padding: "10px 14px", borderRadius: 8, fontSize: 12, lineHeight: 1.5, color: "#0f172a", boxShadow: "0 1px 2px rgba(0,0,0,0.1)", whiteSpace: "pre-wrap" }}>
                        {(selectedTemplate.content || selectedTemplate.name).replace(/\{\{(\d+)\}\}/g, (match, n) => templateParameters[n] || match)}
                        <div style={{ textAlign: "right", fontSize: 9.5, color: "#94a3b8", marginTop: 4 }}>
                          12:00 PM ✓✓
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Action buttons */}
              <div style={{ marginTop: 20, display: "flex", justifyContent: "flex-end", gap: 10, borderTop: "1px solid #f1f5f9", paddingTop: 14 }}>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  style={{ border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", padding: "9px 16px", fontSize: 12, fontWeight: 700, color: "#475569", cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || (audienceType === "TAGS" && !labels.length)}
                  style={{ border: 0, borderRadius: 8, background: "#075e54", color: "#fff", padding: "9px 20px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                >
                  {saving ? "Saving…" : "💾 Save Draft"}
                </button>
                <button
                  type="button"
                  onClick={e => createCampaign(e, true)}
                  disabled={saving || (audienceType === "TAGS" && !labels.length)}
                  style={{ border: 0, borderRadius: 8, background: "#166534", color: "#fff", padding: "9px 20px", fontSize: 12, fontWeight: 800, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <span>🚀</span>
                  <span>{saving ? "Launching…" : "Save & Launch Now"}</span>
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* EDIT CAMPAIGN MODAL / DRAWER */}
      {editingCampaign && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingCampaign(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: 14,
              padding: 24,
              width: "100%",
              maxWidth: 720,
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #f1f5f9", paddingBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 24 }}>✏️</span>
                <div>
                  <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 17, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                    Redesign &amp; Edit Campaign
                  </h3>
                  <div style={{ fontSize: 11, color: "#64748b" }}>
                    ID: <code>{editingCampaign.id}</code> · Status: <span style={{ fontWeight: 700, color: STATUS_STYLE[editingCampaign.status]?.color || "#0f172a" }}>{editingCampaign.status}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingCampaign(null)}
                style={{ border: 0, background: "none", fontSize: 18, color: "#64748b", cursor: "pointer", fontWeight: 700 }}
              >
                ✕
              </button>
            </div>

            {error && (
              <div style={{ padding: "10px 14px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, color: "#991b1b", fontSize: 12.5, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
                <span>⚠️</span> <div><strong>Error saving campaign:</strong> {error}</div>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                  Campaign Name <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <input
                  required
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                  Sender WhatsApp Line
                </label>
                <select value={editPhoneNumberId} onChange={e => { setEditPhoneNumberId(e.target.value); setEditTemplateId(""); setEditParameters({}) }} style={inputStyle}>
                  {phones.map(p => (
                    <option key={p.id} value={p.id}>
                      📱 {p.displayName || p.phoneNumber} (+{p.phoneNumber})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14, marginTop: 14 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                  Approved Template
                </label>
                <select
                  value={editTemplateId}
                  onChange={e => { setEditTemplateId(e.target.value); setEditParameters({}) }}
                  style={inputStyle}
                >
                  <option value="">-- Choose template --</option>
                  {editApprovedTemplates.map(t => (
                    <option key={t.id} value={t.id}>{t.name} ({t.language})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                  Audience Type
                </label>
                <select value={editAudienceType} onChange={e => setEditAudienceType(e.target.value as "ALL" | "TAGS")} style={inputStyle}>
                  <option value="ALL">All Opted-In Contacts</option>
                  <option value="TAGS">Filter by Contact Tags</option>
                </select>
              </div>
            </div>

            {/* Edit Tags */}
            {editAudienceType === "TAGS" && (
              <div style={{ marginTop: 14, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 12 }}>
                <span style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 6 }}>
                  Choose Filter Tags:
                </span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {audienceTags.map(item => {
                    const on = editLabels.includes(item.tag)
                    return (
                      <button
                        type="button"
                        key={item.tag}
                        onClick={() => setEditLabels(curr => on ? curr.filter(l => l !== item.tag) : [...curr, item.tag])}
                        style={{
                          border: `1.5px solid ${on ? "#075e54" : "#cbd5e1"}`,
                          background: on ? "#075e54" : "#fff",
                          color: on ? "#fff" : "#334155",
                          borderRadius: 14,
                          padding: "5px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {on ? "✓ " : ""}{item.tag} ({item.count})
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Live Audience calculation */}
            <div style={{ marginTop: 12, padding: "8px 12px", background: "#f1f5f9", borderRadius: 6, fontSize: 12, color: "#0f172a" }}>
              🎯 <strong>Updated Audience Reach:</strong>{" "}
              {editEstimate === null ? "Calculating…" : `${editEstimate.toLocaleString()} contacts`}
            </div>
            {(editCostQuote || editQuoteError) && <div style={{ marginTop: 8, padding: 12, background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 12, color: "#334155" }}>
              <strong>Estimated message charges · {editCostQuote?.category || "Template"} · {editCostQuote?.mode || "Billing mode"}</strong>
              {editCostQuote && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 6, marginTop: 8 }}>
                <span>Estimated Meta cost: {editCostQuote.estimatedMetaCost == null ? "Unavailable" : `${editCostQuote.currency} ${editCostQuote.estimatedMetaCost.toFixed(2)}`}</span>
                <span>ZKWAConnect fee: {editCostQuote.estimatedZkwaFee == null ? "Unavailable" : `${editCostQuote.currency} ${editCostQuote.estimatedZkwaFee.toFixed(2)}`}</span>
                <span>Wallet debit: {editCostQuote.estimatedWalletDebit == null ? "Unavailable" : `${editCostQuote.currency} ${editCostQuote.estimatedWalletDebit.toFixed(2)}`}</span>
                <span>Utility service-window free: {editCostQuote.serviceWindowFreeMessages}</span>
                <span>Plan messages remaining: {editCostQuote.remainingPlanMessages == null ? "Unlimited" : editCostQuote.remainingPlanMessages}</span>
              </div>}
              {editQuoteError && <p style={{ color: "#b45309", margin: "8px 0 0" }}>{editQuoteError}</p>}
              {editCostQuote && (!editCostQuote.currencyMatches || !editCostQuote.pricingReady || editCostQuote.planLimitExceeded) && <p style={{ color: "#b91c1c", margin: "8px 0 0", fontWeight: 700 }}>{editCostQuote.planLimitExceeded ? "This audience exceeds the remaining plan message limit." : editCostQuote.mode === "DIRECT" ? "The Meta cost estimate is unavailable until the rate card is reviewed in the matching currency. Meta still bills your connected account directly." : !editCostQuote.currencyMatches ? "Workspace and rate-card currencies do not match. Wallet billing is blocked until corrected." : "Current reviewed Meta rate card is missing. Wallet billing is blocked until rates and their source are reviewed."}</p>}
              <p style={{ color: "#64748b", margin: "8px 0 0" }}>Estimate only. Meta account-level free allowances are not included. {editCostQuote?.metaAllowanceNote}</p>
            </div>}

            {/* Template variables & WhatsApp preview */}
            {editSelectedTemplate && (
              <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
                <div>
                  <h5 style={{ fontSize: 12, fontWeight: 700, color: "#334155", margin: "0 0 8px" }}>
                    Configure Variables:
                  </h5>
                  {editTemplateVariables.length > 0 ? (
                    <div style={{ display: "grid", gap: 8 }}>
                      {editTemplateVariables.map(num => (
                        <div key={num}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>Variable {"{{" + num + "}}"}:</span>
                          <input
                            placeholder={`Value for {{${num}}}`}
                            value={editParameters[num] || ""}
                            onChange={e => setEditParameters(curr => ({ ...curr, [num]: e.target.value }))}
                            style={inputStyle}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 11, color: "#64748b", margin: 0 }}>No dynamic variables in this template.</p>
                  )}
                </div>

                <div>
                  <h5 style={{ fontSize: 12, fontWeight: 700, color: "#334155", margin: "0 0 8px" }}>
                    Live Preview:
                  </h5>
                  <div style={{ background: "#e5ddd5", padding: 12, borderRadius: 10, border: "1px solid #cbd5e1" }}>
                    <div style={{ background: "#fff", padding: "10px 12px", borderRadius: 8, fontSize: 12, lineHeight: 1.5, color: "#0f172a", whiteSpace: "pre-wrap" }}>
                      {(editSelectedTemplate.content || editSelectedTemplate.name).replace(/\{\{(\d+)\}\}/g, (match, n) => editParameters[n] || match)}
                      <div style={{ textAlign: "right", fontSize: 9.5, color: "#94a3b8", marginTop: 4 }}>12:00 PM ✓✓</div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Modal Bottom Buttons */}
            <div style={{ marginTop: 20, display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f1f5f9", paddingTop: 14, flexWrap: "wrap", gap: 10 }}>
              <button
                type="button"
                onClick={() => deleteCampaign(editingCampaign.id, editingCampaign.name)}
                disabled={deletingId === editingCampaign.id}
                style={{
                  border: "1px solid #fecaca",
                  borderRadius: 8,
                  background: "#fef2f2",
                  color: "#991b1b",
                  padding: "8px 14px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {deletingId === editingCampaign.id ? "Deleting…" : "🗑️ Delete Campaign"}
              </button>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setEditingCampaign(null)}
                  style={{ border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", padding: "9px 16px", fontSize: 12, fontWeight: 700, color: "#475569", cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => saveCampaignEdits(false)}
                  disabled={updating}
                  style={{ border: 0, borderRadius: 8, background: "#075e54", color: "#fff", padding: "9px 18px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                >
                  {updating ? "Saving…" : "💾 Save Changes"}
                </button>
                {editingCampaign.status === "DRAFT" && (
                  <button
                    type="button"
                    onClick={() => saveCampaignEdits(true)}
                    disabled={updating}
                    style={{ border: 0, borderRadius: 8, background: "#166534", color: "#fff", padding: "9px 18px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    🚀 Save &amp; Launch Now
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CAMPAIGN LIST SECTION */}
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, overflow: "hidden", boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h2 style={{ fontFamily: "Sora, sans-serif", fontSize: 16, margin: 0, color: "#0f172a", fontWeight: 800 }}>
              Campaign History &amp; Broadcasts
            </h2>
            <span style={{ fontSize: 12, color: "#64748b" }}>{campaigns.length} total campaigns</span>
          </div>
          <button
            type="button"
            onClick={() => setRefresh(v => v + 1)}
            style={{ border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 6, padding: "6px 12px", fontSize: 11, fontWeight: 700, color: "#475569", cursor: "pointer" }}
          >
            🔄 Refresh
          </button>
        </div>

        {loading ? (
          <div style={{ padding: 30, textAlign: "center", fontSize: 13, color: "#64748b" }}>Loading campaigns…</div>
        ) : campaigns.length ? (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 800, borderCollapse: "collapse", textAlign: "left", fontSize: 12.5 }}>
              <thead style={{ background: "#f8fafc", color: "#475569", borderBottom: "1px solid #e2e8f0" }}>
                <tr>
                  <th style={{ padding: "12px 14px", fontWeight: 700 }}>Campaign</th>
                  <th style={{ padding: "12px 14px", fontWeight: 700 }}>Template</th>
                  <th style={{ padding: "12px 14px", fontWeight: 700 }}>Audience</th>
                  <th style={{ padding: "12px 14px", fontWeight: 700 }}>Status</th>
                  <th style={{ padding: "12px 14px", fontWeight: 700 }}>Sent / Deliv / Read</th>
                  <th style={{ padding: "12px 14px", fontWeight: 700, textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map(campaign => {
                  const badge = STATUS_STYLE[campaign.status] || STATUS_STYLE.DRAFT
                  const isDraftOrPaused = ["DRAFT", "SCHEDULED", "PAUSED"].includes(campaign.status)

                  return (
                    <tr key={campaign.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                      <td style={{ padding: "12px 14px", fontWeight: 700, color: "#0f172a" }}>
                        <div>{campaign.name}</div>
                        <div style={{ fontSize: 11, color: "#64748b", fontWeight: 400, marginTop: 2 }}>
                          📱 {campaign.phoneNumber?.displayName || campaign.phoneNumber?.phoneNumber} (+{campaign.phoneNumber?.phoneNumber})
                        </div>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontWeight: 600, color: "#334155" }}>{campaign.template?.name || "—"}</div>
                        <div style={{ fontSize: 10.5, color: "#94a3b8" }}>{campaign.template?.language || ""}</div>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <span style={{ fontWeight: 600, color: "#0f172a" }}>{campaign.totalCount.toLocaleString()}</span>
                        <div style={{ fontSize: 10.5, color: "#64748b" }}>
                          {campaign.audienceType === "TAGS" ? `Tags (${Array.isArray(campaign.audienceLabels) ? campaign.audienceLabels.join(", ") : ""})` : "All Contacts"}
                        </div>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <span style={{
                          background: badge.bg,
                          border: `1px solid ${badge.border}`,
                          color: badge.color,
                          borderRadius: 12,
                          padding: "3px 9px",
                          fontSize: 11,
                          fontWeight: 700,
                          display: "inline-block"
                        }}>
                          {badge.label}
                        </span>
                      </td>
                      <td style={{ padding: "12px 14px" }}>
                        <div style={{ fontSize: 12 }}>
                          <span style={{ color: "#0284c7", fontWeight: 700 }}>{campaign.sentCount}</span> /{" "}
                          <span style={{ color: "#16a34a", fontWeight: 700 }}>{campaign.deliveredCount}</span> /{" "}
                          <span style={{ color: "#075e54", fontWeight: 700 }}>{campaign.readCount}</span>
                        </div>
                        {campaign.failedCount > 0 && (
                          <div style={{ fontSize: 11, color: "#dc2626", fontWeight: 600 }}>
                            {campaign.failedCount} failed
                          </div>
                        )}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                          {isDraftOrPaused && (
                            <button
                              type="button"
                              onClick={() => startEditing(campaign)}
                              style={{
                                background: "#f8fafc",
                                border: "1.5px solid #cbd5e1",
                                color: "#0f172a",
                                borderRadius: 6,
                                padding: "5px 10px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <span>✏️</span>
                              <span>Edit</span>
                            </button>
                          )}

                          {(campaign.status === "DRAFT" || (requiresBroadcastApproval && ["PAUSED", "PENDING_APPROVAL"].includes(campaign.status) && (campaign.status !== "PENDING_APPROVAL" || canApproveBroadcasts))) && (
                            <button
                              type="button"
                              disabled={Boolean(launchingId)}
                              onClick={() => launchCampaign(campaign.id, campaign.status === "PENDING_APPROVAL" && canApproveBroadcasts)}
                              style={{
                                border: 0,
                                borderRadius: 6,
                                padding: "6px 12px",
                                background: "#075e54",
                                color: "#fff",
                                fontSize: 11,
                                fontWeight: 800,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <span>🚀</span>
                              <span>{launchingId === campaign.id ? (campaign.status === "PENDING_APPROVAL" && canApproveBroadcasts ? "Approving…" : "Submitting…") : campaign.status === "PENDING_APPROVAL" ? (canApproveBroadcasts ? "Approve & send" : "Approval pending") : requiresBroadcastApproval ? "Request approval" : "Launch"}</span>
                            </button>
                          )}

                          <a
                            href={`/app/campaigns/${campaign.id}`}
                            style={{
                              border: "1px solid #cbd5e1",
                              borderRadius: 6,
                              padding: "5px 10px",
                              background: "#fff",
                              color: "#334155",
                              fontSize: 11,
                              fontWeight: 700,
                              textDecoration: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <span>📊</span>
                            <span>Report</span>
                          </a>

                          {/* 🎯 Smart Campaign Retargeting (AiSensy Engine) */}
                          {campaign.sentCount > 0 && (
                            <button
                              type="button"
                              onClick={() => openRetargetModal(campaign)}
                              style={{
                                border: "1.5px solid #fed7aa",
                                borderRadius: 6,
                                padding: "5px 10px",
                                background: "#fff7ed",
                                color: "#c2410c",
                                fontSize: 11,
                                fontWeight: 800,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                              title="1-Click Re-target Read, Unread, or Failed contacts"
                            >
                              <span>🎯</span>
                              <span>Retarget</span>
                            </button>
                          )}

                          {isDraftOrPaused && (
                            <button
                              type="button"
                              onClick={() => deleteCampaign(campaign.id, campaign.name)}
                              style={{
                                border: "1px solid #fecaca",
                                borderRadius: 6,
                                padding: "5px 8px",
                                background: "#fef2f2",
                                color: "#dc2626",
                                fontSize: 11,
                                cursor: "pointer",
                              }}
                              title="Delete Draft"
                            >
                              🗑️
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 40, textAlign: "center", color: "#64748b" }}>
            <div style={{ fontSize: 36, marginBottom: 8 }}>📢</div>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#0f172a" }}>No campaigns yet</h4>
            <p style={{ margin: "4px 0 16px", fontSize: 12 }}>Create your first WhatsApp broadcast to engage your customers.</p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              style={{ background: "#075e54", color: "#fff", border: 0, borderRadius: 8, padding: "8px 18px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
            >
              + Create Campaign
            </button>
          </div>
        )}
      </section>

      {/* 🎯 Smart Campaign Retargeting Modal (AiSensy Engine) */}
      {retargetModalCampaign && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.7)",
          backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center",
          zIndex: 100, padding: 16
        }}>
          <div style={{
            background: "#fff", borderRadius: 14, width: "100%", maxWidth: 640,
            maxHeight: "90vh", overflowY: "auto", boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)"
          }}>
            {/* Modal Header */}
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fff7ed" }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#9a3412", display: "flex", alignItems: "center", gap: 6 }}>
                  <span>🎯</span> Smart Campaign Retargeting (AiSensy Engine)
                </div>
                <div style={{ fontSize: 12, color: "#c2410c", marginTop: 2 }}>
                  Source: <strong>{retargetModalCampaign.name}</strong> • Sent: {retargetModalCampaign.sentCount}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRetargetModalCampaign(null)}
                style={{ border: 0, background: "none", fontSize: 18, color: "#9a3412", cursor: "pointer", fontWeight: 700 }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={e => createRetargetCampaign(e, false)} style={{ padding: 20 }}>
              {/* Step 1: Audience Segmentation Selector */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                  1. Select Retargeting Audience Segment
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {/* Read Segment */}
                  <div
                    onClick={() => {
                      setRetargetFilter("READ")
                      setRetargetName(`[Retarget - Read] ${retargetModalCampaign.name}`)
                    }}
                    style={{
                      border: `2px solid ${retargetFilter === "READ" ? "#075e54" : "#e2e8f0"}`,
                      background: retargetFilter === "READ" ? "#f0fdf4" : "#fff",
                      borderRadius: 8, padding: "10px 12px", cursor: "pointer", transition: "all 0.15s"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "#065f46" }}>👁️ Read Contacts</span>
                      <span style={{ fontSize: 13, fontWeight: 800, color: "#047857" }}>{retargetModalCampaign.readCount}</span>
                    </div>
                    <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3 }}>
                      Opened &amp; read your message. Warmest leads for follow-up discount.
                    </div>
                  </div>

                  {/* Delivered Unread Segment */}
                  <div
                    onClick={() => {
                      setRetargetFilter("UNREAD")
                      setRetargetName(`[Retarget - Unopened] ${retargetModalCampaign.name}`)
                    }}
                    style={{
                      border: `2px solid ${retargetFilter === "UNREAD" ? "#075e54" : "#e2e8f0"}`,
                      background: retargetFilter === "UNREAD" ? "#f0fdf4" : "#fff",
                      borderRadius: 8, padding: "10px 12px", cursor: "pointer", transition: "all 0.15s"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "#065f46" }}>📬 Delivered Unread</span>
                      <span style={{ fontSize: 13, fontWeight: 800, color: "#0284c7" }}>
                        {Math.max(0, retargetModalCampaign.deliveredCount - retargetModalCampaign.readCount)}
                      </span>
                    </div>
                    <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3 }}>
                      Received broadcast on WhatsApp but haven&apos;t opened yet.
                    </div>
                  </div>

                  {/* Failed Segment */}
                  <div
                    onClick={() => {
                      setRetargetFilter("FAILED")
                      setRetargetName(`[Retarget - Retry Failed] ${retargetModalCampaign.name}`)
                    }}
                    style={{
                      border: `2px solid ${retargetFilter === "FAILED" ? "#075e54" : "#e2e8f0"}`,
                      background: retargetFilter === "FAILED" ? "#f0fdf4" : "#fff",
                      borderRadius: 8, padding: "10px 12px", cursor: "pointer", transition: "all 0.15s"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "#991b1b" }}>⚠️ Failed Delivery</span>
                      <span style={{ fontSize: 13, fontWeight: 800, color: "#dc2626" }}>{retargetModalCampaign.failedCount}</span>
                    </div>
                    <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3 }}>
                      Delivery failed. Retry with alternative template copy.
                    </div>
                  </div>

                  {/* All Delivered Segment */}
                  <div
                    onClick={() => {
                      setRetargetFilter("DELIVERED")
                      setRetargetName(`[Retarget - All Reached] ${retargetModalCampaign.name}`)
                    }}
                    style={{
                      border: `2px solid ${retargetFilter === "DELIVERED" ? "#075e54" : "#e2e8f0"}`,
                      background: retargetFilter === "DELIVERED" ? "#f0fdf4" : "#fff",
                      borderRadius: 8, padding: "10px 12px", cursor: "pointer", transition: "all 0.15s"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: "#334155" }}>👥 All Delivered</span>
                      <span style={{ fontSize: 13, fontWeight: 800, color: "#334155" }}>{retargetModalCampaign.deliveredCount}</span>
                    </div>
                    <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3 }}>
                      Re-engage all contacts who successfully received the original broadcast.
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 2: Retarget Campaign Name */}
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                  2. Retargeting Campaign Name <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <input
                  required
                  value={retargetName}
                  onChange={e => setRetargetName(e.target.value)}
                  style={inputStyle}
                  placeholder="e.g. [Retarget - Read] Hair Oil Followup 10% Off"
                />
              </div>

              {/* Step 3: Select Follow-up Template */}
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                  3. Select Follow-Up WhatsApp Template <span style={{ color: "#dc2626" }}>*</span>
                </label>
                <select
                  required
                  value={retargetTemplateId}
                  onChange={e => {
                    setRetargetTemplateId(e.target.value)
                    setRetargetParameters({})
                  }}
                  style={inputStyle}
                >
                  <option value="">-- Choose follow-up template --</option>
                  {retargetApprovedTemplates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.language}) • {t.content ? t.content.slice(0, 45) + "…" : "Template"}
                    </option>
                  ))}
                </select>
              </div>

              {/* Modal Footer Buttons */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 20, paddingTop: 14, borderTop: "1px solid #f1f5f9" }}>
                <button
                  type="button"
                  onClick={() => setRetargetModalCampaign(null)}
                  style={{ border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 16px", background: "#fff", color: "#64748b", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="submit"
                    disabled={retargeting}
                    style={{ border: "1px solid #86efac", borderRadius: 8, padding: "8px 16px", background: "#f0fdf4", color: "#166534", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                  >
                    💾 Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={retargeting}
                    onClick={e => createRetargetCampaign(e, true)}
                    style={{ border: 0, borderRadius: 8, padding: "8px 18px", background: "#075e54", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    {retargeting ? "Launching…" : "🚀 Retarget & Launch Now"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
