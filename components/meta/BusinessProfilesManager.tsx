"use client"
import { useCallback, useEffect, useState } from "react"

type ProfileData = {
  ok: boolean
  selectedBusinessId: string
  businessPortfolios: {
    id: string
    name: string
    verificationStatus: string
    isSelected: boolean
  }[]
  businessPortfolio: {
    id: string
    name: string
    verificationStatus?: string
    url: string
    pagesSettingsUrl: string
    instagramSettingsUrl: string
    peopleSettingsUrl: string
  }
  adAccounts: {
    id: string
    name: string
    accountId?: string
    status: string
    currency: string
    timezone: string
    amountSpent: string
  }[]
  wabas: {
    id: string
    name: string
    currency?: string
    timezone_id?: string
    account_review_status?: string
    phoneNumbers: {
      id: string
      display_phone_number?: string
      verified_name?: string
      quality_rating?: string
      code_verification_status?: string
      messaging_limit_tier?: string
    }[]
  }[]
  permissions: {
    granted: string[]
    declined: string[]
    missing: string[]
    checks: { scope: string; purpose: string; granted: boolean }[]
    allGranted: boolean
  }
  primaryUser: {
    id: string
    name: string
    email: string
    role: string
  } | null
  businessUsers: { id: string; name: string; email: string; role: string }[]
  ownedPages: {
    id: string
    name: string
    category: string
    link?: string
    verification_status?: string
    instagram?: { id: string; username?: string }
  }[]
  clientPages: any[]
  instagramAccounts: { id: string; username: string }[]
  userManagedPages: { id: string; name: string; category: string; link?: string; instagram?: { id: string; username?: string } }[]
  hasProfiles: boolean
}

export function BusinessProfilesManager() {
  const [data, setData] = useState<ProfileData | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<"auto" | "adaccounts" | "permissions" | "manual">("auto")
  const [error, setError] = useState("")
  const [successMsg, setSuccessMsg] = useState("")

  // Dynamic actions state
  const [busyAction, setBusyAction] = useState("")
  const [selectedBizId, setSelectedBizId] = useState("")

  // Manual Tab state
  const [manualInput, setManualInput] = useState("")

  const loadData = useCallback(async (bizId?: string) => {
    setLoading(true)
    setError("")
    try {
      const url = bizId ? `/api/meta/profiles?businessId=${encodeURIComponent(bizId)}` : "/api/meta/profiles"
      const res = await fetch(url, { cache: "no-store" })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Failed to load profiles")
      setData(json)
      if (json.selectedBusinessId) {
        setSelectedBizId(json.selectedBusinessId)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading profiles")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  function handleBusinessSwitch(bizId: string) {
    setSelectedBizId(bizId)
    loadData(bizId)
  }

  // Action: Assign User Access
  async function handleAssignAccess(pageId: string, userId?: string) {
    setBusyAction(`assign-${pageId}`)
    setError("")
    setSuccessMsg("")
    try {
      const res = await fetch("/api/meta/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_access",
          pageId,
          businessId: selectedBizId || data?.businessPortfolio?.id,
          businessUserId: userId || data?.primaryUser?.id,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Failed to assign access")
      setSuccessMsg(json.message)
      await loadData(selectedBizId)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign access")
    } finally {
      setBusyAction("")
    }
  }

  // Action: Claim / Add Page to Business Portfolio
  async function handleClaimPage(pageId: string) {
    setBusyAction(`claim-${pageId}`)
    setError("")
    setSuccessMsg("")
    try {
      const res = await fetch("/api/meta/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "claim_page",
          pageId,
          businessId: selectedBizId || data?.businessPortfolio?.id,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Failed to add page")
      setSuccessMsg(json.message)
      await loadData(selectedBizId)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add page")
    } finally {
      setBusyAction("")
    }
  }

  // Action: Create Page In-App
  async function handleQuickCreatePage(pageName?: string) {
    setBusyAction("quick-create-page")
    setError("")
    setSuccessMsg("")
    const name = (pageName || data?.businessPortfolio.name || "Business Page").trim()
    try {
      const res = await fetch("/api/meta/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_page",
          name,
          category: "EDUCATION",
          about: `Official Facebook Page for ${name}`,
          businessId: selectedBizId || data?.businessPortfolio?.id,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Failed to create page")
      setSuccessMsg(json.message)
      await loadData(selectedBizId)
    } catch (err: any) {
      setError(err.message || "Failed to create page")
    } finally {
      setBusyAction("")
    }
  }

  // Action: Manual Resolve & Link
  async function handleManualLink(e: React.FormEvent) {
    e.preventDefault()
    if (!manualInput.trim()) return
    setBusyAction("manual-link")
    setError("")
    setSuccessMsg("")
    try {
      const res = await fetch("/api/meta/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "manual_resolve_and_link",
          input: manualInput.trim(),
          businessId: selectedBizId || data?.businessPortfolio?.id,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Manual link failed")
      setSuccessMsg(json.message)
      await loadData(selectedBizId)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Manual link failed")
    } finally {
      setBusyAction("")
    }
  }

  if (loading && !data) {
    return <div style={{ padding: 24, textAlign: "center", color: "#64748b" }}>Loading Meta Graph API Assets…</div>
  }

  const primaryPage = data?.ownedPages?.[0] || null

  return (
    <div style={{ display: "grid", gap: 18, fontFamily: "DM Sans, system-ui, sans-serif" }}>
      {/* Header & Dynamic Portfolio Selector */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 14 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: "#1877F2" }}>
            Meta Graph API v25.0 Live Discovery Center
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: "#0f172a", margin: "4px 0 0", fontFamily: "Sora, sans-serif" }}>
            🏢 Business Portfolio: {data?.businessPortfolio?.name || "Connected Portfolio"}
          </h2>
          <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0" }}>
            Dynamically discovered assets under Portfolio ID <code>{data?.businessPortfolio?.id || selectedBizId || "Not Selected"}</code>.
          </p>
        </div>

        {/* Dynamic Business Switcher */}
        {data?.businessPortfolios && data.businessPortfolios.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: "6px 12px" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>Portfolio:</span>
            <select
              value={selectedBizId}
              onChange={e => handleBusinessSwitch(e.target.value)}
              style={{
                border: 0,
                background: "transparent",
                fontSize: 12.5,
                fontWeight: 700,
                color: "#1877F2",
                outline: "none",
                cursor: "pointer",
              }}
            >
              {data.businessPortfolios.map(b => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.id})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Tab Switcher */}
      <div style={{ display: "inline-flex", background: "#e2e8f0", padding: 3, borderRadius: 8, gap: 2, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => setActiveTab("auto")}
          style={{
            padding: "7px 16px",
            border: 0,
            borderRadius: 6,
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            background: activeTab === "auto" ? "#1877F2" : "transparent",
            color: activeTab === "auto" ? "#fff" : "#334155",
          }}
        >
          📄 Pages &amp; Profiles ({data?.ownedPages?.length || 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("adaccounts")}
          style={{
            padding: "7px 16px",
            border: 0,
            borderRadius: 6,
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            background: activeTab === "adaccounts" ? "#1877F2" : "transparent",
            color: activeTab === "adaccounts" ? "#fff" : "#334155",
          }}
        >
          🎯 Ad Accounts ({data?.adAccounts?.length || 0})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("permissions")}
          style={{
            padding: "7px 16px",
            border: 0,
            borderRadius: 6,
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            background: activeTab === "permissions" ? "#1877F2" : "transparent",
            color: activeTab === "permissions" ? "#fff" : "#334155",
          }}
        >
          🛡️ Permissions &amp; Scopes ({data?.permissions?.granted?.length || 0} Granted)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("manual")}
          style={{
            padding: "7px 16px",
            border: 0,
            borderRadius: 6,
            fontSize: 12,
            fontWeight: 800,
            cursor: "pointer",
            background: activeTab === "manual" ? "#1877F2" : "transparent",
            color: activeTab === "manual" ? "#fff" : "#334155",
          }}
        >
          🔗 1-Click Page Linker
        </button>
      </div>

      {error && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", padding: "12px 16px", borderRadius: 8, color: "#991b1b", fontSize: 13 }}>
          {error}
        </div>
      )}

      {successMsg && (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "12px 16px", borderRadius: 8, color: "#166534", fontSize: 13 }}>
          {successMsg}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 1: PAGES & PROFILES                                         */}
      {/* ============================================================== */}
      {activeTab === "auto" && (
        <div style={{ display: "grid", gap: 16 }}>
          {/* Section: Official Owned Pages */}
          <div style={{ background: "#fff", border: "1.5px solid #10b981", borderRadius: 12, padding: 20, boxShadow: "0 2px 8px rgba(16,185,129,0.06)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", color: "#059669" }}>
                  Official Owned Facebook Page
                </div>
                <h3 style={{ fontSize: 16, fontWeight: 800, margin: "2px 0 0", color: "#0f172a" }}>
                  {primaryPage ? `✅ ${primaryPage.name} (Official Page)` : "No Owned Pages In This Portfolio"}
                </h3>
              </div>
              {primaryPage && (
                <span style={{ background: "#dcfce7", color: "#166534", padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
                  ✓ Portfolio Owned
                </span>
              )}
            </div>

            {primaryPage ? (
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16, display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
                      {primaryPage.name}
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                      Official Page ID: <code style={{ fontFamily: "monospace", fontWeight: 700, color: "#0f172a" }}>{primaryPage.id}</code> &bull; Category: <strong>{primaryPage.category}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: "#15803d", marginTop: 4, fontWeight: 600 }}>
                      ✓ Connected to Portfolio <code>{data?.businessPortfolio?.id}</code>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      disabled={busyAction === `assign-${primaryPage.id}`}
                      onClick={() => handleAssignAccess(primaryPage.id)}
                      style={{
                        background: "#059669",
                        color: "#fff",
                        border: 0,
                        borderRadius: 6,
                        padding: "8px 14px",
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      {busyAction === `assign-${primaryPage.id}` ? "Assigning Access…" : "⚡ Assign Yourself Full Access"}
                    </button>
                    <a
                      href={`https://www.facebook.com/${primaryPage.id}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        background: "#fff",
                        color: "#334155",
                        border: "1px solid #cbd5e1",
                        borderRadius: 6,
                        padding: "8px 12px",
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: "none",
                      }}
                    >
                      View Page ↗
                    </a>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ padding: 16, background: "#f8fafc", borderRadius: 8, textAlign: "center", color: "#64748b", fontSize: 13 }}>
                No Facebook Page is owned by Portfolio <code>{data?.businessPortfolio?.id}</code> yet. Use <strong>1-Click Page Linker</strong> or click below to create one:
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    disabled={busyAction === "quick-create-page"}
                    onClick={() => handleQuickCreatePage()}
                    style={{
                      background: "#1877F2",
                      color: "#fff",
                      border: 0,
                      borderRadius: 6,
                      padding: "8px 16px",
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {busyAction === "quick-create-page" ? "Creating…" : `✨ Create Official Page for ${data?.businessPortfolio?.name || "Business"}`}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section: Discovered Pages from Facebook User Account */}
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0, color: "#0f172a" }}>
                🌐 Pages from Your Facebook Account ({data?.userManagedPages?.length || 0})
              </h3>
              <button
                type="button"
                onClick={() => loadData(selectedBizId)}
                disabled={loading}
                style={{
                  background: "#f1f5f9",
                  border: "1px solid #cbd5e1",
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#475569",
                  cursor: "pointer",
                }}
              >
                ↻ Refresh List
              </button>
            </div>
            {data?.userManagedPages && data.userManagedPages.length > 0 ? (
              <div style={{ display: "grid", gap: 10 }}>
                {data.userManagedPages.map(page => (
                  <div key={page.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 14px", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>{page.name}</div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>ID: <code>{page.id}</code> &bull; Category: {page.category}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        disabled={busyAction === `claim-${page.id}`}
                        onClick={() => handleClaimPage(page.id)}
                        style={{
                          background: "#1877F2",
                          color: "#fff",
                          border: 0,
                          borderRadius: 6,
                          padding: "6px 12px",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {busyAction === `claim-${page.id}` ? "Adding…" : "➕ Link to Portfolio"}
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `assign-${page.id}`}
                        onClick={() => handleAssignAccess(page.id)}
                        style={{
                          background: "#059669",
                          color: "#fff",
                          border: 0,
                          borderRadius: 6,
                          padding: "6px 12px",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        ⚡ Assign Access
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "16px 12px", color: "#64748b", fontSize: 12.5, background: "#f8fafc", borderRadius: 8, border: "1px dashed #cbd5e1" }}>
                <span>No separate standalone personal pages found on this Facebook login. Your portfolio-owned assets are listed above, or you can create a new official page in 1 click using the button above.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: AD ACCOUNTS                                             */}
      {/* ============================================================== */}
      {activeTab === "adaccounts" && (
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "#0f172a" }}>
                🎯 Connected Meta Ad Accounts ({data?.adAccounts?.length || 0})
              </h3>
              <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
                Dynamically discovered Ad Accounts for Click-to-WhatsApp (CTWA) and lead generation campaigns.
              </p>
            </div>
            <a
              href="https://adsmanager.facebook.com"
              target="_blank"
              rel="noreferrer"
              style={{
                background: "#1877F2",
                color: "#fff",
                padding: "7px 14px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Open Meta Ads Manager ↗
            </a>
          </div>

          {data?.adAccounts && data.adAccounts.length > 0 ? (
            <div style={{ display: "grid", gap: 12 }}>
              {data.adAccounts.map(ad => (
                <div key={ad.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, padding: "14px 16px", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a" }}>{ad.name}</div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
                      Account ID: <code style={{ fontWeight: 700 }}>{ad.id}</code> &bull; Currency: <strong>{ad.currency}</strong> &bull; Timezone: {ad.timezone}
                    </div>
                    <div style={{ fontSize: 12, color: "#0f172a", marginTop: 4 }}>
                      Total Spend: <strong>{ad.currency} {ad.amountSpent}</strong>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{
                      background: ad.status === "ACTIVE" ? "#dcfce7" : "#fee2e2",
                      color: ad.status === "ACTIVE" ? "#166534" : "#991b1b",
                      padding: "4px 10px",
                      borderRadius: 12,
                      fontSize: 11,
                      fontWeight: 800,
                    }}>
                      {ad.status}
                    </span>
                    <a
                      href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${ad.accountId || ad.id.replace(/\D/g, "")}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        color: "#334155",
                        padding: "6px 12px",
                        borderRadius: 6,
                        fontSize: 11.5,
                        fontWeight: 700,
                        textDecoration: "none",
                      }}
                    >
                      Manage Campaigns ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: 24, textAlign: "center", color: "#64748b", background: "#f8fafc", borderRadius: 8, fontSize: 13 }}>
              No Meta Ad Accounts found under this profile. Create an Ad Account in Meta Business Suite to run Click-to-WhatsApp campaigns.
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: ACCESS PERMISSIONS & TOKEN SCOPES                       */}
      {/* ============================================================== */}
      {activeTab === "permissions" && (
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "#0f172a" }}>
                🛡️ Meta Authorization Permissions &amp; Scopes
              </h3>
              <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
                Live validation of token permissions directly from Meta Graph API <code>GET /me/permissions</code>.
              </p>
            </div>
            <a
              href="/onboarding"
              style={{
                background: data?.permissions?.allGranted ? "#059669" : "#1877F2",
                color: "#fff",
                padding: "7px 14px",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              {data?.permissions?.allGranted ? "✓ Re-Verify Scopes" : "⚡ Reconnect with All Scopes"}
            </a>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            {data?.permissions?.checks?.map(p => (
              <div key={p.scope} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: p.granted ? "#f0fdf4" : "#fffbeb", border: `1px solid ${p.granted ? "#bbf7d0" : "#fde68a"}`, borderRadius: 8, padding: "10px 14px", flexWrap: "wrap", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a", fontFamily: "monospace" }}>
                    {p.scope}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>{p.purpose}</div>
                </div>
                <span style={{
                  background: p.granted ? "#dcfce7" : "#fee2e2",
                  color: p.granted ? "#166534" : "#991b1b",
                  padding: "4px 10px",
                  borderRadius: 12,
                  fontSize: 11,
                  fontWeight: 800,
                }}>
                  {p.granted ? "✓ GRANTED" : "⚠️ MISSING"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 4: 1-CLICK PAGE LINKER                                     */}
      {/* ============================================================== */}
      {activeTab === "manual" && (
        <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 6px", color: "#0f172a" }}>
            🔗 1-Click Facebook Page Linker
          </h3>
          <p style={{ fontSize: 12, color: "#64748b", lineHeight: 1.5, margin: "0 0 16px" }}>
            Enter your Facebook Page URL, vanity name, or numeric Page ID to link it into Portfolio <code>{data?.businessPortfolio?.id}</code>.
          </p>

          <form onSubmit={handleManualLink} style={{ display: "grid", gap: 14, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 18 }}>
            {/* Quick Fill Pills from Discovered Pages */}
            {data?.userManagedPages && data.userManagedPages.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#475569" }}>Discovered Pages:</span>
                {data.userManagedPages.slice(0, 5).map(up => (
                  <button
                    key={up.id}
                    type="button"
                    onClick={() => setManualInput(up.id)}
                    style={{
                      background: "#fff",
                      border: "1px solid #cbd5e1",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {up.name} ({up.id})
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: "grid", gap: 6 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: "#334155" }}>
                Facebook Page URL or Numeric ID:
              </label>
              <input
                type="text"
                required
                value={manualInput}
                onChange={e => setManualInput(e.target.value)}
                placeholder="e.g. 1466798486509943 or facebook.com/your-business"
                style={{ width: "100%", boxSizing: "border-box", border: "1px solid #cbd5e1", borderRadius: 6, padding: "9px 12px", fontSize: 13 }}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontSize: 11, color: "#64748b" }}>
                Target Business Portfolio: <strong>{data?.businessPortfolio?.name}</strong> (<code>{data?.businessPortfolio?.id}</code>)
              </span>
              <button
                type="submit"
                disabled={busyAction === "manual-link" || !manualInput.trim()}
                style={{
                  background: "#1877F2",
                  color: "#fff",
                  border: 0,
                  borderRadius: 6,
                  padding: "9px 18px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {busyAction === "manual-link" ? "Linking & Assigning Access…" : "🔗 Link & Assign Access to Portfolio"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
