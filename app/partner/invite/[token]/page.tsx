"use client"
import { useState } from "react"
import { useParams } from "next/navigation"

export default function PartnerInvitePage() {
  const params = useParams<{ token: string }>(); const [message, setMessage] = useState("Sign in with the invited email address, then accept your agency invitation."); const [busy, setBusy] = useState(false)
  async function accept() { setBusy(true); try { const response = await fetch("/api/partner/team/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: params.token }) }); const body = await response.json(); setMessage(response.ok ? "Invitation accepted. Opening your agency workspace…" : body.error || "Could not accept invitation."); if (response.ok) setTimeout(() => { window.location.href = "/partner" }, 800) } catch { setMessage("Could not reach the server.") } finally { setBusy(false) } }
  const returnTo = encodeURIComponent(`/partner/invite/${params.token}`)
  return <main style={{ maxWidth: 520, margin: "12vh auto", padding: 24, fontFamily: "system-ui", color: "#0f172a" }}><h1>Agency team invitation</h1><p style={{ color: "#475569" }}>{message}</p><button disabled={busy} onClick={accept} style={{ border: 0, borderRadius: 7, padding: "11px 16px", background: "#075e54", color: "white", fontWeight: 700 }}>{busy ? "Accepting…" : "Accept invitation"}</button><p style={{ fontSize: 12, marginTop: 16 }}><a href={`/login?from=${returnTo}`}>Sign in</a> if you are not already signed in.</p></main>
}
