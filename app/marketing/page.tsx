"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"

export default function MarketingPage() {
  const router = useRouter()

  useEffect(() => {
    // Canonical URL for marketing is the root domain "/"
    router.replace("/")
  }, [router])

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
