"use client"

import { useEffect, useState } from "react"

export default function CandidateDocumentUploadPage({ params }: { params: Promise<{ token: string }> }) {
  const [token, setToken] = useState("")
  const [business, setBusiness] = useState("Homecare Service Agency")
  const [files, setFiles] = useState<FileList | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => { void params.then(value => setToken(value.token)) }, [params])
  useEffect(() => {
    if (!token) return
    fetch(`/api/public/candidate-documents/${encodeURIComponent(token)}`).then(async response => {
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "This link is not available.")
      setBusiness(body.businessName || "Homecare Service Agency")
    }).catch(reason => setError(reason instanceof Error ? reason.message : "This link is not available."))
  }, [token])

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(""); setNotice("")
    if (!files?.length) { setError("Choose at least one document."); return }
    const form = new FormData()
    Array.from(files).forEach(file => form.append("files", file))
    setBusy(true)
    try {
      const response = await fetch(`/api/public/candidate-documents/${encodeURIComponent(token)}`, { method: "POST", body: form })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Upload failed.")
      setNotice("Your documents were uploaded securely. You can close this page.")
      setFiles(null)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Upload failed.") }
    finally { setBusy(false) }
  }

  return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f1f5f4", padding: 20, fontFamily: "system-ui,sans-serif" }}>
    <section style={{ width: "100%", maxWidth: 520, background: "#fff", border: "1px solid #dbe5e2", borderRadius: 14, padding: 26, boxShadow: "0 12px 32px #0f172a12" }}>
      <div style={{ color: "#08786b", fontSize: 11, fontWeight: 800, letterSpacing: ".08em" }}>PRIVATE CANDIDATE DOCUMENT UPLOAD</div>
      <h1 style={{ color: "#183633", fontSize: 23, margin: "9px 0" }}>{business}</h1>
      <p style={{ color: "#526763", fontSize: 13, lineHeight: 1.6 }}>Upload only the documents requested by the agency. This single-use link expires after 48 hours. Accepted formats: PDF, JPG or PNG; up to 8 files and 10 MB total.</p>
      {error && <p role="alert" style={{ padding: 10, borderRadius: 7, background: "#fff1f0", color: "#9f2d22", fontSize: 12 }}>{error}</p>}
      {notice ? <p role="status" style={{ padding: 10, borderRadius: 7, background: "#eaf8f1", color: "#176b4b", fontSize: 13 }}>{notice}</p> : <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
        <label style={{ color: "#183633", fontWeight: 700, fontSize: 12 }}>Documents
          <input type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={event => setFiles(event.target.files)} style={{ display: "block", width: "100%", marginTop: 8, fontSize: 12 }} />
        </label>
        <button disabled={busy || !token || Boolean(error)} style={{ border: 0, borderRadius: 8, padding: 12, background: "#075e54", color: "#fff", fontWeight: 800, cursor: "pointer" }}>{busy ? "Uploading…" : "Upload documents"}</button>
      </form>}
      <p style={{ color: "#84938f", fontSize: 11, marginTop: 16 }}>Files are private and visible to authorized staff in this agency workspace. Do not upload unrelated medical or financial documents.</p>
    </section>
  </main>
}
