"use client"

import { useEffect, useState } from "react"

type Account = { id: string; pageId: string | null; pageName: string | null; username: string; pictureUrl: string | null; status: string; connectionType: string }
type Available = { pageId: string; pageName: string; username: string | null; pictureUrl: string | null }
type Data = { accounts: Account[]; available: Available[]; error: string | null; instagramLoginReady?: boolean }

export function InstagramConnect() {
  const [data, setData] = useState<Data | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState("")

  const load = () => fetch("/api/instagram", { cache: "no-store" }).then(response => response.json()).then(body => setData(body.accounts ? body : { accounts: [], available: [], error: body.error }))
  useEffect(() => {
    void load()
    const params = new URLSearchParams(window.location.search)
    if (params.get("instagram") === "connected") setMessage("Instagram account connected. New DMs will appear in your inbox.")
    if (params.get("instagram_error")) setMessage(`Instagram connection failed: ${params.get("instagram_error")}`)
    if (params.get("instagram_warning")) setMessage("Account connected, but Meta could not confirm the account webhook subscription. Check Instagram webhook setup in Meta Developer settings.")
  }, [])

  async function act(method: string, body?: unknown, query = "") {
    setBusy(query || JSON.stringify(body)); setMessage("")
    const response = await fetch(`/api/instagram${query}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined })
    const result = await response.json()
    setMessage(result.message || result.error); setBusy(""); void load()
  }

  const avatar = (url: string | null) => url ? <img src={url} alt="" width={36} height={36} style={{ borderRadius: "50%" }} />
    : <span style={{ width: 36, height: 36, borderRadius: "50%", background: "linear-gradient(45deg,#f58529,#dd2a7b,#8134af)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#fff" }}>IG</span>

  return <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 20, marginTop: 18 }}>
    <h2 style={{ fontFamily: "Sora,sans-serif", fontSize: 16, margin: "0 0 4px", color: "#102a2a" }}>Instagram inbox</h2>
    <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px" }}>Connect a professional Instagram account directly, or connect one linked to a Facebook Page. Reply to Instagram DMs from the same inbox as WhatsApp.</p>
    {message && <div role="status" style={{ fontSize: 13, background: "#f1f5f9", borderRadius: 6, padding: "8px 10px", marginBottom: 10 }}>{message}</div>}
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
      {data?.instagramLoginReady && <a href="/api/instagram/oauth/start?returnTo=/app/meta-account" style={{ display: "inline-block", borderRadius: 6, padding: "7px 11px", background: "#fce7f3", color: "#9d174d", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>Connect Instagram without a Facebook Page</a>}
      <a href="/api/meta/oauth/start?capability=instagram&returnTo=/app/meta-account" style={{ display: "inline-block", borderRadius: 6, padding: "7px 11px", background: "#f5f3ff", color: "#6d28d9", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>Grant Facebook Page Instagram permissions</a>
    </div>
    {!data ? <p style={{ fontSize: 12, color: "#64748b" }}>Loading Instagram accounts...</p> : <>
      {data.accounts.map(account => <div key={account.id} style={{ display: "flex", gap: 10, alignItems: "center", border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, marginBottom: 8 }}>
        {avatar(account.pictureUrl)}<div style={{ flex: 1 }}><div style={{ fontWeight: 700 }}>@{account.username}</div><div style={{ fontSize: 12, color: "#64748b" }}>{account.connectionType === "INSTAGRAM_LOGIN" ? "Connected directly with Instagram Login" : `Facebook Page: ${account.pageName || "Linked Page"}`}</div></div>
        {account.status === "CONNECTED" ? <><span style={{ fontSize: 12, color: "#166534", fontWeight: 700 }}>Connected</span>
          <button disabled={Boolean(busy)} onClick={() => window.confirm(`Disconnect @${account.username}?`) && act("DELETE", undefined, `?id=${account.id}`)} style={{ border: "1px solid #cbd5d3", background: "#fff", borderRadius: 6, padding: "6px 10px", fontSize: 12, color: "#b91c1c", cursor: "pointer" }}>Disconnect</button></>
          : account.pageId ? <button disabled={Boolean(busy)} onClick={() => act("POST", { pageId: account.pageId })} style={{ border: 0, background: "#075e54", color: "#fff", borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>Reconnect</button>
            : <a href="/api/instagram/oauth/start?returnTo=/app/meta-account" style={{ color: "#9d174d", fontSize: 12, fontWeight: 700 }}>Reconnect Instagram</a>}
      </div>)}
      {data.available.map(page => <div key={page.pageId} style={{ display: "flex", gap: 10, alignItems: "center", border: "1px dashed #cbd5d3", borderRadius: 8, padding: 10, marginBottom: 8 }}>
        {avatar(page.pictureUrl)}<div style={{ flex: 1 }}><div style={{ fontWeight: 700 }}>@{page.username || "instagram"}</div><div style={{ fontSize: 12, color: "#64748b" }}>Facebook Page: {page.pageName}</div></div>
        <button disabled={Boolean(busy)} onClick={() => act("POST", { pageId: page.pageId })} style={{ border: 0, background: "#075e54", color: "#fff", borderRadius: 6, padding: "7px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{busy ? "Connecting..." : "Connect Page-linked account"}</button>
      </div>)}
      {data.error && <p style={{ fontSize: 12, color: "#92400e" }}>{data.error}</p>}
      {!data.instagramLoginReady && <p style={{ fontSize: 12, color: "#64748b" }}>Direct Instagram Login is not configured on this server yet. Set INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET after enabling Instagram API with Instagram Login in Meta.</p>}
      {!data.accounts.length && !data.available.length && <p style={{ fontSize: 12, color: "#64748b" }}>No Instagram account is connected. Use Instagram Login above or connect a professional account through its Facebook Page.</p>}
    </>}
  </section>
}
