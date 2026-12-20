"use client"
import { useEffect, useState } from "react"
import { OnboardingShell, Notice, Card, primaryButton } from "@/components/onboarding/OnboardingShell"

type SetupStatus = {
  metaConnected: boolean
  wabaCreated: boolean
  phoneRegistered: boolean
  phoneVerified: boolean
  completedAt: string | null
  waba: { name: string; wabaId: string } | null
  phone: { phoneNumber: string } | null
  onboardingChecklist: {
    stages: { key: string; title: string; detail: string; status: "verified" | "failed" | "pending" | "not-started" }[]
    verifiedCount: number
    summaryStatus: "green" | "red" | "orange"
  }
}

export default function OnboardingCompletePage() {
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    fetch("/api/onboarding/status")
      .then(async response => {
        const body = await response.json()
        if (!response.ok) throw new Error(body.error || "Could not load setup status.")
        if (active) setStatus(body)
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not load setup status.") })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const complete = Boolean(status?.onboardingChecklist && status.onboardingChecklist.verifiedCount === status.onboardingChecklist.stages.length)
  const nextPath = !status?.metaConnected ? "/onboarding/meta-connect"
    : "/onboarding"

  return (
    <OnboardingShell step={3} title={complete ? "WhatsApp setup is complete" : "Finish connecting WhatsApp"}
      description={complete ? "All nine WhatsApp setup checks have verified evidence." : "Complete each WhatsApp setup check before treating the workspace as live."}
      badges={complete ? ["Official WhatsApp Business API", "Business number verified"] : []}
      aside={complete ? <Card title="What to do next">
        <div style={{display:"grid",gap:10}}>
          {[["/app/settings?whatsappTest=1","💬","Send a test message","Confirm Meta accepts a message from your connected number"],
            ["/app/templates","📋","Sync message templates","Refresh approved templates from Meta"],
            ["/app/automation","⚡","Build a chatbot","Auto-reply with menus, questions and handoff"],
            ["/app/contacts","👥","Import opted-in contacts","Import only contacts who agreed to receive WhatsApp messages"],
            ["/app/settings","⚙️","Complete your profile","Add About, address, website and category"]].map(([href,icon,title,body])=>
            <a key={href} href={href} style={{display:"flex",gap:12,alignItems:"flex-start",textDecoration:"none",color:"#0f172a",
              padding:12,border:"1px solid #e2e8f0",borderRadius:10}}>
              <span style={{fontSize:20}}>{icon}</span>
              <span><span style={{display:"block",fontSize:13,fontWeight:700}}>{title}</span>
                <span style={{display:"block",fontSize:12,color:"#64748b"}}>{body}</span></span>
            </a>)}
        </div>
      </Card> : undefined}>
      {error && <Notice>{error}</Notice>}
      {loading ? <p style={{fontSize:13,color:"#64748b"}}>Checking setup status…</p> : status && <>
        {complete ? <Notice tone="success">Meta authorization, business assets, phone, template sync, webhook receipt, and test message delivery are verified.</Notice>
          : <Notice tone="info">Setup is not complete yet. Continue from the first unfinished step.</Notice>}
        <div style={{border:"1px solid #e0e9e8",borderRadius:7,overflow:"hidden",marginBottom:22}}>
          {status.onboardingChecklist.stages.map((item,index) => {
            const verified = item.status === "verified"
            const failed = item.status === "failed"
            return (
            <div key={item.key} style={{display:"flex",alignItems:"center",gap:12,padding:"14px 16px",
              borderTop:index ? "1px solid #e8efee" : 0}}>
              <span aria-hidden="true" style={{width:22,height:22,borderRadius:"50%",display:"grid",placeItems:"center",
                background:verified ? "#e4f5ed" : failed ? "#fee2e2" : "#ffedd5",color:verified ? "#168253" : failed ? "#b91c1c" : "#c2410c",fontSize:12,fontWeight:800}}>
                {verified ? "✓" : failed ? "×" : "·"}
              </span>
              <div style={{flex:1}}>
                <div style={{fontSize:13,fontWeight:700,color:"#294440"}}>{item.title}</div>
                <div style={{fontSize:12,color:"#72827f",marginTop:3}}>{item.detail}</div>
              </div>
              <span style={{fontSize:11,fontWeight:700,color:verified ? "#168253" : failed ? "#b91c1c" : "#c2410c"}}>
                {verified ? "Verified" : failed ? "Failed" : item.status === "pending" ? "Awaiting evidence" : "Not started"}
              </span>
            </div>
          )})}
        </div>
        {complete ? (
          <a href="/app/inbox" style={primaryButton}>Open your WhatsApp inbox →</a>
        ) : (
          <a href={nextPath} style={primaryButton}>Continue setup →</a>
        )}
      </>}
    </OnboardingShell>
  )
}
