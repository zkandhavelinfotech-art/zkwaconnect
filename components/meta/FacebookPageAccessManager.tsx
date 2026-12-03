"use client"
import { useCallback, useEffect, useState } from "react"

type ManagedPage = {
  id: string
  name: string
  category: string
  link: string
  isPublished: boolean
  tasks: string[]
  hasFullControl: boolean
  instagram?: { id: string; username?: string } | null
  approvalUrl: string
}

type BusinessPortfolio = {
  businessId: string
  businessName: string
  ownedPages: { id: string; name: string; category?: string; link?: string }[]
  clientPages: { id: string; name: string; category?: string; link?: string }[]
}

type ResponseData = {
  connected: boolean
  managedPages: ManagedPage[]
  businessPortfolios: BusinessPortfolio[]
  businessId: string | null
  message?: string
}

const cardStyle: React.CSSProperties = {
  background: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: "20px 22px",
  boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
}

const headStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 700,
  fontFamily: "Sora, sans-serif",
  color: "#0f172a",
  margin: "0 0 12px",
  display: "flex",
  alignItems: "center",
  gap: 8,
}

export function FacebookPageAccessManager() {
  const [data, setData] = useState<ResponseData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  // Request Access state
  const [targetPageInput, setTargetPageInput] = useState("")
  const [selectedBusinessId, setSelectedBusinessId] = useState("")
  const [requesting, setRequesting] = useState(false)
  const [copiedId, setCopiedId] = useState(false)
  const [agencyAccessLevel, setAgencyAccessLevel] = useState<"full" | "partial">("full")
  const [requestResult, setRequestResult] = useState<{
    ok: boolean
    message: string
    pageId?: string
    pageName?: string
    approvalUrl?: string
    profileAccessUrl?: string
    partnerDirectUrl?: string
    createPageUrl?: string
    isProfileNotPage?: boolean
    limitReached?: boolean
  } | null>(null)

  // Direct Partner Assignment state
  const [partnerPageInput, setPartnerPageInput] = useState("")
  const [partnerBizId, setPartnerBizId] = useState("")
  const [partnerTasks, setPartnerTasks] = useState<string[]>(["ADVERTISE", "MESSAGING", "CREATE_CONTENT", "MODERATE", "ANALYZE"])
  const [assigningPartner, setAssigningPartner] = useState(false)
  const [assignResult, setAssignResult] = useState<{
    ok: boolean
    message: string
    pageId?: string
    pageName?: string
    directPartnerUrl?: string
    newPagesExperienceUrl?: string
    needsManualAssignment?: boolean
  } | null>(null)

  // Automated Zero-Copy Agency Assignment state
  const [autoAssigningAgency, setAutoAssigningAgency] = useState(false)
  const [autoAssignResult, setAutoAssignResult] = useState<any>(null)

  // In-App Create Page state
  const [newPageName, setNewPageName] = useState("")
  const [newPageCategory, setNewPageCategory] = useState("EDUCATION")
  const [newPageAbout, setNewPageAbout] = useState("")
  const [creatingPage, setCreatingPage] = useState(false)
  const [createPageResult, setCreatePageResult] = useState<any>(null)

  // In-App Claim / Give Access to Page state
  const [claimPageId, setClaimPageId] = useState("")
  const [claimingPage, setClaimingPage] = useState(false)
  const [claimPageResult, setClaimPageResult] = useState<any>(null)

  const loadPages = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/meta/facebook-pages", { cache: "no-store" })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error || "Failed to load Facebook Pages.")
      setData(body)
      const primaryBizId = body.businessPortfolios?.[0]?.businessId || body.businessId || ""
      if (primaryBizId) {
        setSelectedBusinessId(primaryBizId)
        setPartnerBizId(primaryBizId)
      }
      if (body.managedPages?.[0]?.id) {
        setPartnerPageInput(body.managedPages[0].id)
      }
      if (body.businessPortfolios?.[0]?.businessName) {
        setNewPageName(body.businessPortfolios[0].businessName)
        setNewPageAbout(`Official Facebook Page for ${body.businessPortfolios[0].businessName}`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading pages")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadPages()
  }, [loadPages])

  async function handleRequestAccess(e: React.FormEvent) {
    e.preventDefault()
    if (!targetPageInput.trim()) return
    setRequesting(true)
    setRequestResult(null)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/meta/facebook-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_page_access",
          pageId: targetPageInput.trim(),
          businessId: selectedBusinessId || undefined,
        }),
      })
      const body = await res.json()
      if (!res.ok && res.status !== 422) {
        throw new Error(body.error || "Request failed.")
      }
      setRequestResult({
        ok: Boolean(body.ok),
        message: body.message || body.error,
        pageId: body.pageId,
        pageName: body.pageName,
        approvalUrl: body.approvalUrl,
        profileAccessUrl: body.profileAccessUrl,
        partnerDirectUrl: body.partnerDirectUrl,
        createPageUrl: body.createPageUrl,
        isProfileNotPage: Boolean(body.isProfileNotPage),
        limitReached: Boolean(body.limitReached),
      })
      if (body.ok) {
        setNotice(body.message)
        await loadPages()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request page access.")
    } finally {
      setRequesting(false)
    }
  }

  async function handleAssignPartner(e?: React.FormEvent) {
    if (e) e.preventDefault()
    const pageTarget = partnerPageInput.trim() || targetPageInput.trim() || data?.managedPages?.[0]?.id || ""
    const partnerId = partnerBizId.trim() || selectedBusinessId || data?.businessId || ""
    setAssigningPartner(true)
    setAssignResult(null)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/meta/facebook-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_partner",
          pageId: pageTarget,
          partnerBusinessId: partnerId,
          permittedTasks: partnerTasks,
        }),
      })
      const body = await res.json()
      setAssignResult({
        ok: Boolean(body.ok),
        message: body.message || body.error || "Partner operation completed.",
        pageId: body.pageId,
        pageName: body.pageName,
        directPartnerUrl: body.directPartnerUrl,
        newPagesExperienceUrl: body.newPagesExperienceUrl,
        needsManualAssignment: Boolean(body.needsManualAssignment),
      })
      if (body.ok) {
        setNotice(body.message)
        await loadPages()
      }
    } catch (err) {
      setAssignResult({
        ok: false,
        message: err instanceof Error ? err.message : "Partner assignment request failed.",
      })
    } finally {
      setAssigningPartner(false)
    }
  }

  async function handleCreatePageInApp() {
    if (!newPageName.trim()) {
      setError("Please provide a name for the Facebook Page.")
      return
    }
    setCreatingPage(true)
    setError("")
    setNotice("")
    setCreatePageResult(null)
    try {
      const res = await fetch("/api/meta/facebook-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_page",
          name: newPageName.trim(),
          category: newPageCategory,
          about: newPageAbout.trim(),
          businessId: selectedBusinessId || data?.businessId || "",
        }),
      })
      const body = await res.json()
      if (!res.ok || !body.ok) {
        throw new Error(body.error || "Failed to create Facebook Page.")
      }
      setCreatePageResult(body)
      setNotice(body.message || `Facebook Page "${newPageName}" created successfully!`)
      await loadPages()
    } catch (err: any) {
      setError(err.message || "Failed to create Facebook Page.")
    } finally {
      setCreatingPage(false)
    }
  }

  async function handleClaimPageInApp() {
    const pageToClaim = claimPageId.trim() || targetPageInput.trim() || data?.managedPages?.[0]?.id || ""
    if (!pageToClaim) {
      setError("Please select or enter a Facebook Page ID to add to your portfolio.")
      return
    }
    setClaimingPage(true)
    setError("")
    setNotice("")
    setClaimPageResult(null)
    try {
      const res = await fetch("/api/meta/facebook-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "claim_page",
          pageId: pageToClaim,
          businessId: selectedBusinessId || data?.businessId || "",
        }),
      })
      const body = await res.json()
      if (!res.ok || !body.ok) {
        throw new Error(body.error || "Failed to add Facebook Page to business portfolio.")
      }
      setClaimPageResult(body)
      setNotice(body.message || `Facebook Page added to portfolio successfully!`)
      await loadPages()
    } catch (err: any) {
      setError(err.message || "Failed to add Facebook Page to business portfolio.")
    } finally {
      setClaimingPage(false)
    }
  }

  async function handleAutoAssignAgency() {
    setAutoAssigningAgency(true)
    setError("")
    setNotice("")
    try {
      const res = await fetch("/api/meta/facebook-pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_partner",
          pageId: partnerPageInput.trim() || targetPageInput.trim() || data?.managedPages?.[0]?.id || "",
          businessId: selectedBusinessId || data?.businessId || "",
          partnerBusinessId: partnerBizId.trim(),
          permittedTasks: agencyAccessLevel === "full" ? ["MANAGE", "CREATE_CONTENT", "MODERATE", "MESSAGING", "ADVERTISE", "ANALYZE"] : ["ADVERTISE", "ANALYZE"],
        }),
      })
      const body = await res.json()
      if (!res.ok || !body.ok) throw new Error(body.error || "Failed to assign the selected partner.")
      setAutoAssignResult(body)
      setNotice(body.message || `✓ Agency Partner (246511357935583) successfully updated with ${agencyAccessLevel === "full" ? "Full Control" : "Partial Access"}!`)
      await loadPages()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to auto-assign agency partner.")
    } finally {
      setAutoAssigningAgency(false)
    }
  }

  if (loading && !data) {
    return <div style={{ padding: 24, textAlign: "center", color: "#64748b" }}>Loading Facebook Pages from Meta…</div>
  }

  return (
    <div style={{ display: "grid", gap: 18, fontFamily: "DM Sans, system-ui, sans-serif" }}>
      {/* Title & Action Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: "#0f172a", fontFamily: "Sora, sans-serif" }}>
            Facebook Page Access & Automation
          </h2>
          <p style={{ fontSize: 12, color: "#64748b", margin: "4px 0 0" }}>
            Connect pages you directly manage without requests, or send automated access requests into your Business Portfolio.
          </p>
        </div>
        <button
          type="button"
          onClick={loadPages}
          disabled={loading}
          style={{
            background: "#fff",
            border: "1.5px solid #cbd5e1",
            borderRadius: 8,
            padding: "8px 14px",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
            color: "#334155",
          }}
        >
          {loading ? "Refreshing…" : "↻ Refresh Pages"}
        </button>
      </div>

      {error && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", padding: 12, borderRadius: 8, color: "#991b1b", fontSize: 13 }}>
          {error}
        </div>
      )}

      {notice && (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", padding: 12, borderRadius: 8, color: "#166534", fontSize: 13 }}>
          {notice}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))", gap: 16 }}>
        {/* Section 1: Pages You Manage (Instant Access - No Request Needed!) */}
        <div style={{ ...cardStyle, borderTop: "3px solid #16a34a" }}>
          <div style={headStyle}>
            <span>✅</span> Pages You Manage (Instant Access &mdash; No Approval Needed)
          </div>
          <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 12px", lineHeight: 1.5 }}>
            Because your Facebook login has admin privileges on these Pages, they are instantly accessible without sending approval requests:
          </p>

          {data?.managedPages && data.managedPages.length > 0 ? (
            <div style={{ display: "grid", gap: 10 }}>
              {data.managedPages.map(page => (
                <div
                  key={page.id}
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: 8,
                    padding: 12,
                    background: "#f8fafc",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div>
                      <strong style={{ fontSize: 14, color: "#0f172a" }}>{page.name}</strong>
                      <div style={{ fontSize: 11, color: "#64748b", fontFamily: "monospace", marginTop: 2 }}>
                        Page ID: {page.id} · {page.category}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "3px 8px",
                        borderRadius: 20,
                        background: "#dcfce7",
                        color: "#15803d",
                      }}
                    >
                      DIRECT ADMIN ✓
                    </span>
                  </div>

                  {page.instagram && (
                    <div style={{ fontSize: 11, color: "#0284c7", marginTop: 6 }}>
                      📸 Linked Instagram: <strong>@{page.instagram.username || page.instagram.id}</strong>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <a
                      href={page.link}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#1877F2",
                        textDecoration: "none",
                      }}
                    >
                      Open Page on Facebook ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: "16px 0", color: "#64748b", fontSize: 13 }}>
              No Facebook Pages directly found on this Facebook login. If your client owns the Page, use the <strong>Automated Request Access Tool</strong> below or have them add you under Page Access.
            </div>
          )}
        </div>

        {/* Section 2: Automated Request Access Tool */}
        <div style={{ ...cardStyle, borderTop: "3px solid #1877F2" }}>
          <div style={headStyle}>
            <span>🚀</span> Automated Page Access Request Tool
          </div>
          <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 10px", lineHeight: 1.5 }}>
            Don&apos;t have access yet? Enter your client&apos;s Facebook Page ID or URL to dispatch an official partner request directly from your Business Portfolio:
          </p>

          {/* Quick Page Selector Chips */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
            <button
              type="button"
              onClick={() => setTargetPageInput("https://www.facebook.com/Recruitmenttrainingacademy")}
              style={{
                background: targetPageInput.includes("Recruitmenttrainingacademy") ? "#1877F2" : "#f8fafc",
                color: targetPageInput.includes("Recruitmenttrainingacademy") ? "#fff" : "#334155",
                border: "1px solid #cbd5e1",
                borderRadius: 16,
                padding: "4px 12px",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              🔗 FB URL (Recruitmenttrainingacademy)
            </button>
          </div>

          <form onSubmit={handleRequestAccess} style={{ display: "grid", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#64748b", marginBottom: 4 }}>
                Target Business Portfolio
              </label>
              <select
                value={selectedBusinessId}
                onChange={e => setSelectedBusinessId(e.target.value)}
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  border: "1.5px solid #cbd5e1",
                  borderRadius: 8,
                  padding: "8px 10px",
                  fontSize: 12,
                  background: "#fff",
                }}
              >
                {data?.businessPortfolios.map(b => (
                  <option key={b.businessId} value={b.businessId}>
                    {b.businessName} (ID: {b.businessId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <label style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>
                  Facebook Page ID or Page URL
                </label>
                <span style={{ fontSize: 10, color: "#16a34a", fontWeight: 700 }}>
                  ✓ Auto-resolves URLs &amp; vanity names to numeric ID
                </span>
              </div>
              <input
                value={targetPageInput}
                onChange={e => setTargetPageInput(e.target.value)}
                placeholder="e.g. 1466798486509943 or facebook.com/your-page"
                required
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  border: "1.5px solid #cbd5e1",
                  borderRadius: 8,
                  padding: "8px 12px",
                  fontSize: 13,
                }}
              />
            </div>

            <button
              type="submit"
              disabled={requesting || !targetPageInput.trim()}
              style={{
                background: "#1877F2",
                color: "#fff",
                border: 0,
                borderRadius: 8,
                padding: "10px 14px",
                fontSize: 12,
                fontWeight: 700,
                cursor: requesting ? "not-allowed" : "pointer",
                opacity: requesting || !targetPageInput.trim() ? 0.7 : 1,
              }}
            >
              {requesting ? "Resolving Page & Sending API Request…" : "🚀 Send Automated Access Request"}
            </button>
          </form>

          {/* Request Result / 1-Click Approve Link */}
          {requestResult && (
            <div
              style={{
                marginTop: 14,
                padding: 14,
                borderRadius: 8,
                fontSize: 12,
                lineHeight: 1.5,
                background: requestResult.ok ? "#f0fdf4" : requestResult.limitReached ? "#fffbeb" : "#fef2f2",
                border: `1px solid ${requestResult.ok ? "#bbf7d0" : requestResult.limitReached ? "#fde68a" : "#fecaca"}`,
                color: requestResult.ok ? "#15803d" : requestResult.limitReached ? "#92400e" : "#991b1b",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                <span>{requestResult.ok ? "✓" : requestResult.limitReached ? "⏳" : "✕"}</span>
                <span>{requestResult.message}</span>
              </div>

              {requestResult.pageId && (
                <div style={{ marginTop: 8, background: "#fff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0", color: "#334155" }}>
                  <div><strong>Discovered Page:</strong> {requestResult.pageName || "Facebook Page"}</div>
                  <div style={{ fontFamily: "monospace", fontSize: 11, marginTop: 2 }}>
                    <strong>Numeric Page ID:</strong> {requestResult.pageId}
                  </div>
                </div>
              )}

              {/* Action Buttons to Approve */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                {requestResult.createPageUrl && (
                  <a
                    href={requestResult.createPageUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "#15803d",
                      color: "#fff",
                      padding: "7px 14px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Open Meta Business Suite &rarr; Pages (Add / Create Page) ↗
                  </a>
                )}
                {requestResult.approvalUrl && (
                  <a
                    href={requestResult.approvalUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: requestResult.ok ? "#15803d" : "#b45309",
                      color: "#fff",
                      padding: "6px 12px",
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Open Page Access Settings to Approve ↗
                  </a>
                )}
                {requestResult.profileAccessUrl && (
                  <a
                    href={requestResult.profileAccessUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "#1e293b",
                      color: "#fff",
                      padding: "6px 12px",
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Open New Pages Profile Access ↗
                  </a>
                )}
                {requestResult.partnerDirectUrl && (
                  <a
                    href={requestResult.partnerDirectUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      background: "#1877F2",
                      color: "#fff",
                      padding: "6px 12px",
                      borderRadius: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    View in Business Suite Pages ↗
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Automated Client Facebook Page ➔ Settings ➔ Page Access ➔ Partners ➔ Assign Partner */}
        <div style={{ ...cardStyle, gridColumn: "1 / -1", background: "#f8fafc", border: "1.5px solid #0284c7" }}>
          <div style={{ ...headStyle, color: "#0369a1", justifyContent: "space-between", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 18 }}>🤝</span>
              <span>Facebook Page &amp; Partner Assignment Center</span>
            </div>
            <span style={{ fontSize: 11, background: "#e0f2fe", color: "#0369a1", padding: "3px 10px", borderRadius: 12, fontWeight: 700 }}>
              Your Business ID: {data?.businessId || selectedBusinessId || "Connected Portfolio"}
            </span>
          </div>

          {/* Critical Meta Explanation Alert */}
          <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", padding: 12, borderRadius: 8, marginBottom: 14, fontSize: 12, lineHeight: 1.6, color: "#1e3a8a" }}>
            <strong>💡 Important Meta Rule &mdash; Why Meta says &ldquo;Partner business ID cannot be your own&rdquo;:</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              <li>
                <strong>You are already the Owner:</strong> Your Business Portfolio is <strong>{data?.businessPortfolios?.[0]?.businessName || "Your Portfolio"} (ID: {data?.businessId || selectedBusinessId || "Connected"})</strong>. Because you own this portfolio, Meta rejects adding this portfolio ID as a partner to itself.
              </li>
              <li>
                <strong>Direct Assets (No Partner Needed):</strong> If you want to connect a Facebook Page to your portfolio, you simply claim it under <strong>Accounts &rarr; Pages</strong> in Meta Business Suite.
              </li>
              <li>
                <strong>Agency Partner ID:</strong> If you want to grant partner access to the ZKWAConnect Agency (<em>Zkandhavel Infotech Private Limited</em>), use the <strong>Agency Partner ID: <code>246511357935583</code></strong>.
              </li>
            </ul>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14 }}>
            {/* IN-APP TOOL 1: CREATE FACEBOOK PAGE HERE */}
            <div style={{ background: "#fff", border: "1.5px solid #86efac", borderRadius: 10, padding: 16 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: "#14532d", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                <span>✨</span> 1. Create Facebook Page Here (In-App)
              </div>
              <p style={{ fontSize: 11.5, color: "#475569", lineHeight: 1.5, margin: "0 0 10px" }}>
                Create a Facebook Page directly via Meta Graph API without leaving ZKWAConnect:
              </p>

              <div style={{ display: "grid", gap: 8, marginBottom: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 3 }}>
                    Page Name:
                  </label>
                  <input
                    type="text"
                    value={newPageName}
                    onChange={e => setNewPageName(e.target.value)}
                    placeholder="e.g. Recruitment Training Academy"
                    style={{ width: "100%", border: "1px solid #cbd5e1", borderRadius: 6, padding: "6px 8px", fontSize: 12, boxSizing: "border-box" }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 3 }}>
                      Category:
                    </label>
                    <select
                      value={newPageCategory}
                      onChange={e => setNewPageCategory(e.target.value)}
                      style={{ width: "100%", border: "1px solid #cbd5e1", borderRadius: 6, padding: "6px 8px", fontSize: 11.5, boxSizing: "border-box" }}
                    >
                      <option value="EDUCATION">Education</option>
                      <option value="CONSULTING_AGENCY">Consulting Agency</option>
                      <option value="COMMUNITY">Community</option>
                      <option value="BUSINESS_SERVICE">Business Service</option>
                      <option value="INTERNET_COMPANY">Internet Company</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 3 }}>
                      Target Portfolio:
                    </label>
                    <input
                      type="text"
                      disabled
                      value={selectedBusinessId || data?.businessId || ""}
                      style={{ width: "100%", border: "1px solid #e2e8f0", background: "#f8fafc", borderRadius: 6, padding: "6px 8px", fontSize: 11.5, boxSizing: "border-box", color: "#64748b" }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 3 }}>
                    About / Bio:
                  </label>
                  <input
                    type="text"
                    value={newPageAbout}
                    onChange={e => setNewPageAbout(e.target.value)}
                    placeholder="e.g. Official Facebook Page for your business"
                    style={{ width: "100%", border: "1px solid #cbd5e1", borderRadius: 6, padding: "6px 8px", fontSize: 12, boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreatePageInApp}
                disabled={creatingPage || !newPageName.trim()}
                style={{
                  width: "100%",
                  background: creatingPage ? "#94a3b8" : "#15803d",
                  color: "#fff",
                  border: 0,
                  borderRadius: 6,
                  padding: "9px 12px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: creatingPage ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  boxShadow: "0 2px 4px rgba(21, 128, 61, 0.2)",
                }}
              >
                <span>{creatingPage ? "⏳" : "✨"}</span>
                <span>{creatingPage ? "Creating Page via Meta API…" : "Create Facebook Page In-App (1-Click)"}</span>
              </button>

              {createPageResult && (
                <div style={{ marginTop: 10, background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 6, padding: "8px 10px", fontSize: 11.5, color: "#166534" }}>
                  <strong>✓ Page Created:</strong> {createPageResult.pageName} (ID: <code>{createPageResult.pageId}</code>)
                  {createPageResult.claimedIntoBusiness && <div style={{ marginTop: 2, color: "#15803d" }}>✓ Automatically linked to Business Portfolio!</div>}
                </div>
              )}
            </div>

            {/* IN-APP TOOL 2: GIVE ACCESS / CLAIM PAGE HERE */}
            <div style={{ background: "#fff", border: "1.5px solid #93c5fd", borderRadius: 10, padding: 16 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: "#1e40af", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
                <span>🏢</span> 2. Give Access / Claim Page to Portfolio (In-App)
              </div>
              <p style={{ fontSize: 11.5, color: "#475569", lineHeight: 1.5, margin: "0 0 10px" }}>
                Add your Facebook Page directly into Portfolio <strong>{selectedBusinessId || data?.businessId || ""}</strong> without partner requests:
              </p>

              <div style={{ display: "grid", gap: 8, marginBottom: 10 }}>
                {data?.managedPages && data.managedPages.length > 0 && (
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 3 }}>
                      Select Page You Manage:
                    </label>
                    <select
                      value={claimPageId}
                      onChange={e => setClaimPageId(e.target.value)}
                      style={{ width: "100%", border: "1px solid #cbd5e1", borderRadius: 6, padding: "6px 8px", fontSize: 12, boxSizing: "border-box" }}
                    >
                      <option value="">-- Choose from your managed pages --</option>
                      {data.managedPages.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name} (ID: {p.id})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#334155", marginBottom: 3 }}>
                    Or Enter Page ID / URL to Claim:
                  </label>
                  <input
                    type="text"
                    value={claimPageId}
                    onChange={e => setClaimPageId(e.target.value)}
                    placeholder="e.g. 1466798486509943 or Facebook Page ID"
                    style={{ width: "100%", border: "1px solid #cbd5e1", borderRadius: 6, padding: "6px 8px", fontSize: 12, boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleClaimPageInApp}
                disabled={claimingPage || !claimPageId.trim()}
                style={{
                  width: "100%",
                  background: claimingPage ? "#94a3b8" : "#2563eb",
                  color: "#fff",
                  border: 0,
                  borderRadius: 6,
                  padding: "9px 12px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: claimingPage ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  boxShadow: "0 2px 4px rgba(37, 99, 235, 0.2)",
                }}
              >
                <span>{claimingPage ? "⏳" : "🔗"}</span>
                <span>{claimingPage ? "Claiming Page via Meta API…" : "Add Page to Business Portfolio In-App (1-Click)"}</span>
              </button>

              {claimPageResult && (
                <div style={{ marginTop: 10, background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 6, padding: "8px 10px", fontSize: 11.5, color: "#166534" }}>
                  <strong>✓ Page Added:</strong> {claimPageResult.message}
                </div>
              )}
            </div>

            {/* IN-APP TOOL 3: ASSIGN AGENCY PARTNER HERE */}
            <div style={{ background: "#fff", border: "1.5px solid #a855f7", borderRadius: 10, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: "#7e22ce", display: "flex", alignItems: "center", gap: 6 }}>
                  <span>🤝</span> 3. Assign Agency Partner Here (Zero Redirects)
                </div>
                <span style={{ fontSize: 10, fontWeight: 800, background: "#7e22ce", color: "#fff", padding: "2px 8px", borderRadius: 10 }}>
                  IN-APP 1-CLICK
                </span>
              </div>
              <p style={{ fontSize: 11.5, color: "#475569", lineHeight: 1.5, margin: "0 0 10px" }}>
                Grant ZKWAConnect Agency (<strong>Zkandhavel Infotech Private Limited</strong>) partner access directly in Meta:
              </p>

              <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: agencyAccessLevel === "full" ? "#f3e8ff" : "#fff",
                    color: agencyAccessLevel === "full" ? "#6b21a8" : "#475569",
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: `1px solid ${agencyAccessLevel === "full" ? "#d8b4fe" : "#cbd5e1"}`,
                  }}
                >
                  <input
                    type="radio"
                    name="fbAgencyAccessLevel"
                    checked={agencyAccessLevel === "full"}
                    onChange={() => setAgencyAccessLevel("full")}
                  />
                  <span>🌟 Full Access (Full Control)</span>
                </label>

                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    background: agencyAccessLevel === "partial" ? "#fef3c7" : "#fff",
                    color: agencyAccessLevel === "partial" ? "#92400e" : "#475569",
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: `1px solid ${agencyAccessLevel === "partial" ? "#fde68a" : "#cbd5e1"}`,
                  }}
                >
                  <input
                    type="radio"
                    name="fbAgencyAccessLevel"
                    checked={agencyAccessLevel === "partial"}
                    onChange={() => setAgencyAccessLevel("partial")}
                  />
                  <span>🔹 Partial Access</span>
                </label>
              </div>

              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 6, padding: "6px 10px", fontSize: 11, color: "#475569", marginBottom: 10 }}>
                Agency Partner ID: <strong>246511357935583</strong> &bull; Zkandhavel Infotech Private Limited
              </div>

              <button
                type="button"
                onClick={handleAutoAssignAgency}
                disabled={autoAssigningAgency}
                style={{
                  width: "100%",
                  background: autoAssigningAgency ? "#94a3b8" : "#7e22ce",
                  color: "#fff",
                  border: 0,
                  borderRadius: 6,
                  padding: "9px 14px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: autoAssigningAgency ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  boxShadow: "0 2px 6px rgba(126, 34, 206, 0.25)",
                }}
              >
                <span>{autoAssigningAgency ? "⏳" : "⚡"}</span>
                <span>{autoAssigningAgency ? "Assigning Agency via API…" : "Assign Agency Partner In-App (No Redirects)"}</span>
              </button>

              {autoAssignResult && (
                <div style={{ marginTop: 10, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 6, padding: "8px 12px", fontSize: 11, color: "#166534" }}>
                  <div><strong>✓ Result:</strong> {autoAssignResult.message}</div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Notice about WhatsApp Cloud API */}
          <div style={{ marginTop: 14, background: "#ecfdf5", border: "1px solid #a7f3d0", padding: "10px 14px", borderRadius: 8, fontSize: 12, color: "#065f46", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 18 }}>💡</span>
            <div>
              <strong>Good News for WhatsApp Business:</strong> A Facebook Page is <strong>NOT required</strong> to send and receive WhatsApp messages! Your WhatsApp Cloud API gateway operates directly on your verified WhatsApp Business Account (WABA) under Business Portfolio <strong>{data?.businessId || selectedBusinessId || "Connected Portfolio"}</strong>.
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

