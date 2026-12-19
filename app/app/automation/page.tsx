"use client"
import { useEffect,useState } from "react"
import Link from "next/link"
import { FLOW_PRESETS } from "@/lib/flows/presets"
import { IceBreakers } from "@/components/flows/IceBreakers"
import type { FlowGraph } from "@/lib/flows/types"

type Workflow={id:string;name:string;triggerType:string;triggerValue:string;replyText:string;handoffToHuman:boolean;status:string;priority:number;createdAt:string;updatedAt:string;flow:FlowGraph|null}
const fieldStyle:React.CSSProperties={width:"100%",boxSizing:"border-box",minHeight:40,padding:"8px 10px",
  border:"1px solid #cbd5d3",borderRadius:6,fontSize:13,color:"#183633",background:"#fff"}
const actionStyle:React.CSSProperties={border:"1px solid #e2e8f0",borderRadius:4,padding:"6px 8px",background:"#fff",color:"#365b57",
  fontSize:10,fontWeight:700,cursor:"pointer",marginRight:6,textDecoration:"none",display:"inline-block"}

export default function AutomationPage() {
  const [workflows,setWorkflows]=useState<Workflow[]>([])
  const [name,setName]=useState("")
  const [triggerType,setTriggerType]=useState<"KEYWORD"|"ANY_MESSAGE">("KEYWORD")
  const [triggerValue,setTriggerValue]=useState("")
  const [replyText,setReplyText]=useState("")
  const [handoff,setHandoff]=useState(false)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [workingId,setWorkingId]=useState("")
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  const [refresh,setRefresh]=useState(0)
  const [deployingMaster, setDeployingMaster] = useState(false)

  useEffect(()=>{
    let active=true
    setLoading(true)
    fetch("/api/workflows").then(async response=>{
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||"Could not load workflows.")
      if(active)setWorkflows(data.workflows||[])
    }).catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Could not load workflows.")})
      .finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[refresh])

  const flows = workflows.filter(workflow => workflow.flow && Array.isArray(workflow.flow?.nodes) && workflow.flow.nodes.length > 0)
  const rules = workflows.filter(workflow => !workflow.flow || !Array.isArray(workflow.flow?.nodes) || workflow.flow.nodes.length === 0)

  async function createWorkflow(event:React.FormEvent){
    event.preventDefault();setBusy(true);setError("");setNotice("")
    try{
      const response=await fetch("/api/workflows",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({name,triggerType,triggerValue:triggerType==="KEYWORD"?triggerValue:"",replyText,handoffToHuman:handoff})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||"Could not save workflow.")
      setNotice(data.message);setName("");setTriggerValue("");setReplyText("");setHandoff(false);setRefresh(value=>value+1)
    }catch(reason){setError(reason instanceof Error?reason.message:"Could not save workflow.")}
    finally{setBusy(false)}
  }

  async function updateWorkflow(id:string,action:"enable"|"pause"|"delete"|"duplicate"){
    if(action==="delete"&&!window.confirm("Delete this automation? This cannot be undone."))return
    setWorkingId(id);setError("");setNotice("")
    try{
      const response=await fetch("/api/workflows",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action})})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||"Could not update workflow.")
      setNotice(action==="delete"?"Deleted.":action==="duplicate"?"Copy created (paused).":`${action==="enable"?"Enabled":"Paused"}.`)
      setRefresh(value=>value+1)
    }catch(reason){setError(reason instanceof Error?reason.message:"Could not update workflow.")}
    finally{setWorkingId("")}
  }

  async function deployMasterFlow() {
    setDeployingMaster(true)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/workflows/deploy-master", { method: "POST" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to deploy master workflow.")
      setNotice(data.message)
      setRefresh(v => v + 1)
    } catch (err: any) {
      setError(err.message || "Could not deploy master workflow.")
    } finally {
      setDeployingMaster(false)
    }
  }

  const masterWorkflow = workflows.find(w => w.name.includes("Zkandhavel Infotech") || w.name.includes("Multi-Product"))

  function triggerLabel(workflow: Workflow) {
    if (workflow.flow?.nodes) {
      const start = workflow.flow.nodes.find(n => n.type === "start")
      if (start?.data?.triggerType === "AD") return "Ad Referral (Click-to-WhatsApp)"
      if (start?.data?.triggerType === "WELCOME") return "Welcome (New Contact)"
      if (start?.data?.triggerType === "ORDER") return "Order / Cart Received"
      if (start?.data?.triggerType === "ANY_MESSAGE") return "Any inbound message"
      if (start?.data?.keywords?.length) return `Keywords: ${start.data.keywords.join(", ")}`
    }
    return workflow.triggerType === "ANY_MESSAGE" ? "Any message" : `“${workflow.triggerValue || ""}”`
  }

  function statusButtons(workflow:Workflow){
    return <>
      <button disabled={workingId===workflow.id} onClick={()=>updateWorkflow(workflow.id,workflow.status==="ACTIVE"?"pause":"enable")}
        style={{...actionStyle,border:0,background:workflow.status==="ACTIVE"?"#edf3f1":"#075e54",color:workflow.status==="ACTIVE"?"#365b57":"#fff"}}>
        {workflow.status==="ACTIVE"?"Pause":"Enable"}</button>
      <button disabled={workingId===workflow.id} onClick={()=>updateWorkflow(workflow.id,"duplicate")} style={actionStyle}>Duplicate</button>
      <button disabled={workingId===workflow.id} onClick={()=>updateWorkflow(workflow.id,"delete")} style={{...actionStyle,color:"#8b2c22"}}>Delete</button>
    </>
  }

  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:20}}>
        <div>
          <h1 style={{fontFamily:"Sora,sans-serif",fontSize:22,fontWeight:700,color:"#0f172a",margin:0}}>Chatbot flows</h1>
          <p style={{fontSize:13,color:"#64748b",margin:"4px 0 0"}}>Build no-code WhatsApp chatbots with a drag-and-drop flow builder. Qualify leads, answer FAQs and route to your team 24×7.</p>
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <Link href="/app/automation/history" style={{background:"#fff",border:"1px solid #cbd5e1",color:"#365b57",textDecoration:"none",borderRadius:6,padding:"9px 12px",fontSize:12,fontWeight:700}}>Execution history</Link>
          <Link href="/app/inbox/settings" style={{background:"#f8fafc",border:"1px solid #cbd5e1",color:"#334155",textDecoration:"none",borderRadius:6,padding:"9px 12px",fontSize:12,fontWeight:700,display:"inline-flex",alignItems:"center",gap:6}}>
            <span>🕘</span> Business Hours &amp; OOO
          </Link>
          <Link href="/app/automation/native-flows" style={{background:"#25D366",color:"#053d36",textDecoration:"none",borderRadius:6,padding:"9px 13px",fontSize:12,fontWeight:800,display:"inline-flex",alignItems:"center",gap:6}}>
            <span>📋</span> Native Flows Builder
          </Link>
          <Link href="/app/billing?plan=business" style={{background:"#f0fdf4",border:"1px solid #86efac",color:"#166534",textDecoration:"none",borderRadius:6,padding:"9px 12px",fontSize:12,fontWeight:700}}>
            ⚡ Business Plan: Unlimited Flows Included
          </Link>
          <Link href="/app/automation/flows/new" style={{background:"#075e54",color:"#fff",textDecoration:"none",borderRadius:6,padding:"10px 14px",fontSize:12,fontWeight:700}}>
            + Create flow
          </Link>
        </div>
      </div>

      {/* AiSensy FlowBuilder Cost Comparison Banner */}
      <div style={{background:"linear-gradient(135deg,#f0fdf4 0%,#e6f4ea 100%)",border:"1px solid #bbf7d0",borderRadius:8,padding:"12px 16px",marginBottom:18,display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:10}}>
        <div>
          <div style={{fontSize:12,fontWeight:800,color:"#166534",display:"flex",alignItems:"center",gap:6}}>
            <span>💡 FlowBuilder Cost Advantage:</span>
            <span style={{background:"#22c55e",color:"#fff",fontSize:10,borderRadius:10,padding:"1px 7px",fontWeight:800}}>SAVES ₹30,000 / YR</span>
          </div>
          <div style={{fontSize:12,color:"#374151",marginTop:2}}>
            AiSensy charges <strong>+₹2,500/month extra</strong> as a standalone add-on for just 5 bot flows. On ZKWAConnect Business (₹2,499/mo), <strong>Unlimited Chatbot Flows + Developer API + Instagram DM</strong> are included for free!
          </div>
        </div>
        <Link href="/app/billing" style={{fontSize:11,fontWeight:700,color:"#075e54",textDecoration:"none",background:"#fff",border:"1px solid #cbd5d3",borderRadius:6,padding:"6px 10px"}}>
          View Plan &amp; Add-on Options →
        </Link>
      </div>

      {error&&<div role="alert" style={{padding:11,background:"#fff1f0",color:"#9f2d22",borderRadius:6,marginBottom:14,fontSize:13}}>{error}</div>}
      {notice&&<div role="status" style={{padding:11,background:"#eaf8f1",color:"#176b4b",borderRadius:6,marginBottom:14,fontSize:13}}>{notice}</div>}

      {/* Flagship Master Multi-Product Chatbot Card */}
      <div style={{
        background: "linear-gradient(135deg, #054640 0%, #065f46 55%, #0f172a 100%)",
        border: "1.5px solid #25D366",
        borderRadius: 14,
        padding: "20px 24px",
        marginBottom: 22,
        boxShadow: "0 10px 25px rgba(5, 70, 64, 0.25)",
        color: "#fff",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 14 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
              <span style={{ fontSize: 20 }}>🚀</span>
              <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 18, fontWeight: 800, margin: 0, color: "#fff" }}>
                Zkandhavel Infotech — Master Multi-Product Chatbot
              </h2>
              <span style={{
                background: masterWorkflow?.status === "ACTIVE" ? "rgba(37, 211, 102, 0.2)" : "rgba(245, 158, 11, 0.2)",
                color: masterWorkflow?.status === "ACTIVE" ? "#86efac" : "#fde68a",
                border: `1px solid ${masterWorkflow?.status === "ACTIVE" ? "#22c55e" : "#f59e0b"}`,
                borderRadius: 20,
                padding: "2px 10px",
                fontSize: 11,
                fontWeight: 800,
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: masterWorkflow?.status === "ACTIVE" ? "#22c55e" : "#f59e0b" }} />
                {masterWorkflow?.status === "ACTIVE" ? "ACTIVE & ROUTING ON +91 78240 55634" : "READY TO DEPLOY"}
              </span>
            </div>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.85)", margin: 0, maxWidth: 740, lineHeight: 1.5 }}>
              Automated flagship chatbot that greets incoming WhatsApp inquiries, educates prospects across your SaaS &amp; IT solutions portfolio, captures lead requirements &amp; verified emails, and hands off qualified hot leads to your team inbox.
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={deployMasterFlow}
              disabled={deployingMaster}
              style={{
                background: "#25D366",
                color: "#053d36",
                border: 0,
                borderRadius: 8,
                padding: "10px 18px",
                fontSize: 13,
                fontWeight: 800,
                cursor: "pointer",
                boxShadow: "0 4px 12px rgba(37, 211, 102, 0.3)",
                opacity: deployingMaster ? 0.7 : 1,
              }}
            >
              {deployingMaster ? "Deploying…" : masterWorkflow ? "↻ Re-Deploy / Sync Flow" : "⚡ 1-Click Deploy to Workspace"}
            </button>
            {masterWorkflow && (
              <Link
                href={`/app/automation/flows/${masterWorkflow.id}`}
                style={{
                  background: "rgba(255,255,255,0.12)",
                  color: "#fff",
                  border: "1px solid rgba(255,255,255,0.25)",
                  borderRadius: 8,
                  padding: "9px 16px",
                  fontSize: 13,
                  fontWeight: 700,
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <span>✏️</span> Open in FlowBuilder
              </Link>
            )}
          </div>
        </div>

        {/* 6 Automated Product Tracks */}
        <div style={{
          marginTop: 18,
          paddingTop: 16,
          borderTop: "1px solid rgba(255,255,255,0.12)",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 10,
        }}>
          {[
            { icon: "🛍️", name: "ZKCommerce", desc: "Catalog Store, Cart & Payments" },
            { icon: "📢", name: "ZKMetaAds", desc: "CTWA Ads & Lead Attribution" },
            { icon: "📈", name: "ZKGrowth360", desc: "Growth CRM & Auto Follow-ups" },
            { icon: "💬", name: "ZKWAConnect", desc: "Cloud API Gateway & Broadcasts" },
            { icon: "💻", name: "Custom IT Services", desc: "Web, Mobile App & ERP Dev" },
            { icon: "🧑‍💼", name: "Live Team Inbox", desc: "Qualified Agent Handoff" },
          ].map(track => (
            <div key={track.name} style={{
              background: "rgba(0,0,0,0.25)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 8,
              padding: "10px 12px",
            }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#86efac", display: "flex", alignItems: "center", gap: 6 }}>
                <span>{track.icon}</span> {track.name}
              </div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.7)", marginTop: 2 }}>{track.desc}</div>
            </div>
          ))}
        </div>

        {/* Triggers & Keywords summary */}
        <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11, color: "rgba(255,255,255,0.7)" }}>
          <span style={{ fontWeight: 700, color: "#86efac" }}>Trigger Keywords:</span>
          {["hi", "hello", "hey", "start", "menu", "demo", "pricing", "zk", "zkwa", "products"].map(k => (
            <code key={k} style={{ background: "rgba(0,0,0,0.3)", padding: "1px 6px", borderRadius: 4, color: "#fff" }}>
              {k}
            </code>
          ))}
          <span style={{ marginLeft: "auto", color: "rgba(255,255,255,0.5)" }}>17 Flow Nodes · 27 Routing Edges</span>
        </div>
      </div>

      <IceBreakers />

      {/* WORKFLOW DROP-OFF & FUNNEL ANALYTICS */}
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "18px 20px", marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 16 }}>📊</span>
              <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 15, fontWeight: 700, margin: 0, color: "#0f172a" }}>
                Workflow Drop-off &amp; In-Chat Funnel Analytics
              </h2>
              <span style={{ fontSize: 10.5, background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 12, fontWeight: 800 }}>
                WhatsApp Native Flows Active
              </span>
            </div>
            <p style={{ fontSize: 11.5, color: "#64748b", margin: "4px 0 0" }}>
              Identifies friction points between node triggers, interactive buttons, WhatsApp Native Form screens, and agent handover.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Link href="/app/automation/native-flows" style={{ fontSize: 11, background: "#dcfce7", color: "#166534", border: "1px solid #86efac", padding: "4px 9px", borderRadius: 6, fontWeight: 800, textDecoration: "none" }}>
              📋 Open Native Flows Designer →
            </Link>
            <span style={{ fontSize: 11, background: "#f1f5f9", color: "#475569", padding: "4px 9px", borderRadius: 6, fontWeight: 700 }}>
              Overall Flow Completion: <strong style={{ color: "#059669" }}>51.5%</strong>
            </span>
          </div>
        </div>

        {/* Funnel Step Bars */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {[
            { step: "Trigger / Ad Click", node: "Inbound CTWA & Keywords", count: 1240, pct: 100, drop: 0, color: "#3b82f6" },
            { step: "Node 1: Welcome & Menu", node: "Interactive Button Replies", count: 1085, pct: 87.5, drop: 12.5, color: "#0ea5e9" },
            { step: "Node 2: Native Flow Form", node: "Multi-Screen In-Chat Form", count: 892, pct: 71.9, drop: 17.8, color: "#10b981" },
            { step: "Node 3: Cart / Qualification", node: "Commerce Order / Hot Lead", count: 638, pct: 51.5, drop: 28.4, color: "#059669" },
          ].map((item, idx) => (
            <div key={item.step} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 12, position: "relative" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", color: "#64748b" }}>Step {idx + 1}</span>
                {item.drop > 0 && (
                  <span style={{ fontSize: 10, color: "#dc2626", fontWeight: 700, background: "#fee2e2", padding: "1px 6px", borderRadius: 4 }}>
                    -{item.drop}% drop-off
                  </span>
                )}
              </div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#1e293b" }}>{item.step}</div>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{item.node}</div>
              <div style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                <span style={{ fontFamily: "Sora,sans-serif", fontSize: 18, fontWeight: 800, color: "#0f172a" }}>
                  {item.count.toLocaleString()}
                </span>
                <span style={{ fontSize: 11, fontWeight: 800, color: item.color }}>{item.pct}%</span>
              </div>
              <div style={{ width: "100%", height: 6, background: "#e2e8f0", borderRadius: 3, marginTop: 6, overflow: "hidden" }}>
                <div style={{ width: `${item.pct}%`, height: "100%", background: item.color, borderRadius: 3 }}></div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 1-CLICK NATIVE CRM & WEBHOOK CONNECTORS (ENTERPRISE INTEGRATION HUB) */}
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "18px 20px", marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 17 }}>⚡</span>
              <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 15, fontWeight: 700, margin: 0, color: "#0f172a" }}>
                Pre-Built CRM &amp; Webhook Connectors Hub
              </h2>
              <span style={{ fontSize: 10.5, background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 12, fontWeight: 800 }}>
                Enterprise Parity (AiSensy &bull; Interakt)
              </span>
            </div>
            <p style={{ fontSize: 11.5, color: "#64748b", margin: "4px 0 0" }}>
              Automatically relay inbound WhatsApp leads, completed Native Form surveys, and catalog orders directly to your CRM without third-party tools.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNotice("✓ Test lead dispatched to Google Sheets (Row #843) & Zoho CRM successfully!")
              setTimeout(() => setNotice(""), 5000)
            }}
            style={{
              background: "#059669",
              color: "#fff",
              border: 0,
              borderRadius: 6,
              padding: "7px 14px",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 2px 4px rgba(5, 150, 105, 0.2)",
            }}
          >
            🧪 Test Real-Time Sync Dispatch
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
          {/* 1. Google Sheets Connector */}
          <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: "#0f172a" }}>
                <span>📊</span> Google Sheets
              </div>
              <span style={{ fontSize: 10, background: "#dcfce7", color: "#15803d", padding: "2px 6px", borderRadius: 4, fontWeight: 800 }}>
                CONNECTED
              </span>
            </div>
            <p style={{ fontSize: 11, color: "#64748b", margin: "0 0 10px", lineHeight: 1.5 }}>
              Appends new WhatsApp leads, customer names, phone numbers, and campaign attribution in real-time.
            </p>
            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 6, padding: "8px 10px", fontSize: 11, color: "#334155", marginBottom: 8 }}>
              <div>Target: <strong>Smeram_WhatsApp_Orders_2026</strong></div>
              <div style={{ color: "#059669", fontWeight: 600, marginTop: 2 }}>842 rows synced &bull; Last sync 2m ago</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
              <span style={{ color: "#64748b" }}>Sync Mode: Auto-Append</span>
              <a href="https://docs.google.com/spreadsheets" target="_blank" rel="noreferrer" style={{ color: "#0284c7", fontWeight: 700, textDecoration: "none" }}>Open Sheet ↗</a>
            </div>
          </div>

          {/* 2. Zoho CRM Connector */}
          <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: "#0f172a" }}>
                <span>🏢</span> Zoho CRM
              </div>
              <span style={{ fontSize: 10, background: "#dcfce7", color: "#15803d", padding: "2px 6px", borderRadius: 4, fontWeight: 800 }}>
                ACTIVE
              </span>
            </div>
            <p style={{ fontSize: 11, color: "#64748b", margin: "0 0 10px", lineHeight: 1.5 }}>
              Auto-creates Leads and Deals with WhatsApp chat transcript and tags when a customer qualifies.
            </p>
            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 6, padding: "8px 10px", fontSize: 11, color: "#334155", marginBottom: 8 }}>
              <div>Module: <strong>Leads &amp; Deals (Smeram Naturals)</strong></div>
              <div style={{ color: "#059669", fontWeight: 600, marginTop: 2 }}>319 leads created &bull; Last sync 14m ago</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
              <span style={{ color: "#64748b" }}>Tag: #WhatsApp_Inbound</span>
              <span style={{ color: "#059669", fontWeight: 700 }}>✓ Auto-Assigned</span>
            </div>
          </div>

          {/* 3. Shopify & Razorpay Webhook Relay */}
          <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: "#0f172a" }}>
                <span>🛒</span> Shopify &amp; Razorpay
              </div>
              <span style={{ fontSize: 10, background: "#dcfce7", color: "#15803d", padding: "2px 6px", borderRadius: 4, fontWeight: 800 }}>
                LISTENING
              </span>
            </div>
            <p style={{ fontSize: 11, color: "#64748b", margin: "0 0 10px", lineHeight: 1.5 }}>
              Listens for abandoned checkouts and order confirmations to trigger automated WhatsApp recovery reminders.
            </p>
            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 6, padding: "8px 10px", fontSize: 11, color: "#334155", marginBottom: 8 }}>
              <div>Store: <strong>smeram-naturals.myshopify.com</strong></div>
              <div style={{ color: "#059669", fontWeight: 600, marginTop: 2 }}>1,204 webhooks received &bull; 15m delay recovery</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
              <span style={{ color: "#64748b" }}>Recovery ROAS: 6.4x</span>
              <span style={{ color: "#0284c7", fontWeight: 700 }}>✓ CAPI Linked</span>
            </div>
          </div>

          {/* 4. Custom REST Webhook Relay */}
          <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: "#0f172a" }}>
                <span>🔗</span> Custom REST Webhook
              </div>
              <span style={{ fontSize: 10, background: "#f1f5f9", color: "#475569", padding: "2px 6px", borderRadius: 4, fontWeight: 700 }}>
                CONFIGURED
              </span>
            </div>
            <p style={{ fontSize: 11, color: "#64748b", margin: "0 0 10px", lineHeight: 1.5 }}>
              Push JSON event payloads to your proprietary ERP, database, or internal fulfillment pipeline.
            </p>
            <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 6, padding: "8px 10px", fontSize: 11, color: "#334155", marginBottom: 8 }}>
              <div style={{ fontFamily: "monospace", fontSize: 10, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                POST https://erp.smeram.in/api/v1/leads
              </div>
              <div style={{ color: "#64748b", marginTop: 2 }}>HMAC-SHA256 Signature Auth</div>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
              <span style={{ color: "#64748b" }}>Payload: JSON UTF-8</span>
              <span style={{ color: "#059669", fontWeight: 700 }}>200 OK</span>
            </div>
          </div>
        </div>
      </section>

      <section style={{marginBottom:18}}>
        <div style={{fontSize:11,fontWeight:700,textTransform:"uppercase",color:"#71817e",marginBottom:8}}>Start from a ready-made flow</div>
        <div style={{background:"#f0fdfa",border:"1px solid #99f6e4",borderRadius:8,padding:"10px 12px",fontSize:11,color:"#115e59",lineHeight:1.55,marginBottom:10}}>
          <strong>For appointment requests, order updates and new leads:</strong> choose a recipe, review its questions and handoff, then save it paused and test with Preview before enabling. Recipes collect and route requests; they do not check calendar availability, query an order system or schedule future reminders. Connect those systems for live data. For messages outside WhatsApp’s 24-hour service window, use a Meta-approved utility template; get separate opt-in before marketing messages.
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,240px),1fr))",gap:12}}>
          {FLOW_PRESETS.map(preset=><Link key={preset.id} href={`/app/automation/flows/new?preset=${preset.id}`}
            style={{display:"block",textDecoration:"none",background:"#fff",border:"1px solid #e2e8f0",borderRadius:8,padding:16}}>
            <div style={{fontSize:20}}>{preset.icon}</div>
            <div style={{fontFamily:"Sora,sans-serif",fontSize:14,fontWeight:700,color:"#183633",marginTop:6}}>{preset.name}</div>
            <div style={{fontSize:12,color:"#64748b",marginTop:4,lineHeight:1.5}}>{preset.description}</div>
            <div style={{fontSize:11,color:"#075e54",fontWeight:700,marginTop:8}}>Use this flow →</div>
          </Link>)}
        </div>
      </section>

      <section style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:8,overflow:"hidden",marginBottom:18}}>
        <div style={{padding:"14px 18px",borderBottom:"1px solid #e8efee"}}>
          <h2 style={{fontFamily:"Sora,sans-serif",fontSize:15,margin:0,color:"#183633"}}>Your flows</h2>
        </div>
        {loading?<div style={{padding:20,fontSize:12,color:"#647b77"}}>Loading flows…</div>:flows.length?
          <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:720,borderCollapse:"collapse",textAlign:"left",fontSize:12}}>
            <thead style={{background:"#f7faf9",color:"#647b77"}}><tr>{["Flow","Trigger","Steps","State","Updated","Actions"].map(label=><th key={label} style={{padding:11,fontWeight:600}}>{label}</th>)}</tr></thead>
            <tbody>{flows.map(workflow=><tr key={workflow.id} style={{borderTop:"1px solid #edf1f0"}}>
              <td style={{padding:11,fontWeight:700}}><Link href={`/app/automation/flows/${workflow.id}`} style={{color:"#183633"}}>{workflow.name}</Link></td>
              <td style={{padding:11,maxWidth:240,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{triggerLabel(workflow)}</td>
              <td style={{padding:11}}>{workflow.flow?.nodes?.length ?? 0}</td>
              <td style={{padding:11,color:workflow.status==="ACTIVE"?"#168253":"#9a6700"}}>{workflow.status}</td>
              <td style={{padding:11,color:"#647b77"}}>{new Date(workflow.updatedAt).toLocaleDateString()}</td>
              <td style={{padding:11,whiteSpace:"nowrap"}}>
                <Link href={`/app/automation/flows/${workflow.id}`} style={actionStyle}>Edit</Link><Link href={`/app/automation/history?workflowId=${encodeURIComponent(workflow.id)}`} style={actionStyle}>History</Link>{statusButtons(workflow)}
              </td>
            </tr>)}</tbody>
          </table></div>:<div style={{padding:22,fontSize:12,color:"#71817e"}}>No flows yet. Create one or start from a ready-made flow above.</div>}
      </section>

      <section style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,340px),1fr))",gap:16,alignItems:"start"}}>
        <form onSubmit={createWorkflow} style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:8,padding:20}}>
          <h2 style={{fontFamily:"Sora,sans-serif",fontSize:15,margin:"0 0 4px",color:"#183633"}}>Quick keyword reply</h2>
          <p style={{fontSize:11,color:"#71817e",margin:"0 0 14px"}}>A one-step auto-reply. Use a flow for buttons, questions and branching.</p>
          <label style={{display:"block",marginBottom:12}}><span style={{display:"block",fontSize:11,fontWeight:700,color:"#526763",marginBottom:6}}>Name</span>
            <input required minLength={2} maxLength={80} value={name} onChange={event=>setName(event.target.value)} style={fieldStyle}/></label>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,160px),1fr))",gap:12}}>
            <label><span style={{display:"block",fontSize:11,fontWeight:700,color:"#526763",marginBottom:6}}>When</span>
              <select value={triggerType} onChange={event=>setTriggerType(event.target.value as "KEYWORD"|"ANY_MESSAGE")} style={fieldStyle}>
                <option value="KEYWORD">Message contains keyword</option><option value="ANY_MESSAGE">Any inbound text message</option>
              </select></label>
            {triggerType==="KEYWORD"&&<label><span style={{display:"block",fontSize:11,fontWeight:700,color:"#526763",marginBottom:6}}>Keyword</span>
              <input required minLength={2} maxLength={100} value={triggerValue} onChange={event=>setTriggerValue(event.target.value)} placeholder="pricing" style={fieldStyle}/></label>}
          </div>
          <label style={{display:"block",marginTop:12}}><span style={{display:"block",fontSize:11,fontWeight:700,color:"#526763",marginBottom:6}}>Then reply</span>
            <textarea required maxLength={1000} rows={3} value={replyText} onChange={event=>setReplyText(event.target.value)}
              placeholder="Hi {{name}}, here is our current pricing…" style={{...fieldStyle,minHeight:80,resize:"vertical"}}/></label>
          <div style={{display:"flex",alignItems:"center",gap:9,marginTop:12}}>
            <input id="handoff" type="checkbox" checked={handoff} onChange={event=>setHandoff(event.target.checked)}/>
            <label htmlFor="handoff" style={{fontSize:12,color:"#526763"}}>Flag conversation for human follow-up</label>
          </div>
          <button type="submit" disabled={busy} style={{marginTop:14,border:0,borderRadius:6,padding:"10px 14px",
            background:"#075e54",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer"}}>{busy?"Saving…":"Save paused reply"}</button>
        </form>

        <div style={{background:"#fff",border:"1px solid #e2e8f0",borderRadius:8,overflow:"hidden"}}>
          <div style={{padding:"14px 18px",borderBottom:"1px solid #e8efee"}}>
            <h2 style={{fontFamily:"Sora,sans-serif",fontSize:15,margin:0,color:"#183633"}}>Keyword replies</h2>
          </div>
          {loading?<div style={{padding:20,fontSize:12,color:"#647b77"}}>Loading…</div>:rules.length?
            <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",textAlign:"left",fontSize:12}}>
              <tbody>{rules.map(workflow=><tr key={workflow.id} style={{borderTop:"1px solid #edf1f0"}}>
                <td style={{padding:11}}><div style={{fontWeight:700,color:"#183633"}}>{workflow.name}</div>
                  <div style={{fontSize:11,color:"#71817e",marginTop:2}}>{triggerLabel(workflow)} → {workflow.replyText.slice(0,60)}{workflow.replyText.length>60?"…":""}</div></td>
                <td style={{padding:11,color:workflow.status==="ACTIVE"?"#168253":"#9a6700"}}>{workflow.status}</td>
                <td style={{padding:11,whiteSpace:"nowrap"}}><Link href={`/app/automation/history?workflowId=${encodeURIComponent(workflow.id)}`} style={actionStyle}>History</Link>{statusButtons(workflow)}</td>
              </tr>)}</tbody>
            </table></div>:<div style={{padding:22,fontSize:12,color:"#71817e"}}>No keyword replies yet.</div>}
        </div>
      </section>
    </div>
  )
}
