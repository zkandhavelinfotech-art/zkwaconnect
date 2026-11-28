"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

export default function RootPage() {
  const router = useRouter()
  const [hasSession, setHasSession] = useState<boolean | null>(null)

  useEffect(() => {
    const has = document.cookie.split(";").some(c => c.trim().startsWith("zkwaconnect_session="))
    if (has) {
      router.replace("/app/dashboard")
    } else {
      setHasSession(false)
    }
  }, [router])

  // While checking session cookie on first load
  if (hasSession === null) {
    return (
      <div style={{ minHeight:"100vh", display:"flex", alignItems:"center",
        justifyContent:"center", background:"#075E54" }}>
        <div style={{ textAlign:"center" }}>
          <div style={{ width:64, height:64, borderRadius:14,
            background:"linear-gradient(145deg,#128C7E,#075E54)",
            border:"2px solid rgba(255,255,255,.2)",
            display:"flex", alignItems:"center", justifyContent:"center",
            margin:"0 auto 12px" }}>
            <span style={{ fontFamily:"Arial", fontWeight:900, fontSize:26 }}>
              <span style={{ color:"#fff" }}>Z</span>
              <span style={{ color:"#25D366" }}>K</span>
            </span>
          </div>
          <div style={{ color:"rgba(255,255,255,.6)", fontSize:13 }}>Loading ZKWAConnect…</div>
        </div>
      </div>
    )
  }

  // Unauthenticated visitors stay directly at "/" with the full marketing landing page.
  // No URL redirect to /marketing, no sidebar, clean full-screen experience.
  return (
    <div style={{ margin:0, padding:0, background:"#075E54", minHeight:"100vh", width:"100vw", overflow:"hidden" }}>
      <iframe
        src="/marketing/index.html"
        style={{ width:"100vw", height:"100vh", border:"none", display:"block", margin:0, padding:0 }}
        title="ZKWAConnect — WhatsApp Business API Platform"
      />
    </div>
  )
}
