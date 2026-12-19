"use client"

import React, { useState, useEffect, useCallback } from "react"
import { VERTICALS, type Vertical } from "@/lib/meta/profile"
import ZeroDowntimeMigrationWizard from "./ZeroDowntimeMigrationWizard"


type OnboardingState = {
  ok: boolean
  status: "NOT_STARTED" | "INITIATED" | "META_AUTH_PENDING" | "BUSINESS_SELECTION" | "WABA_CREATION_PENDING" | "PHONE_NUMBER_PENDING" | "OTP_VERIFICATION_PENDING" | "REGISTRATION_PENDING" | "DISPLAY_NAME_PENDING" | "CONNECTED" | "ACTION_REQUIRED" | "FAILED" | "MANUAL_REVIEW" | "SUSPENDED"
  primaryAccount: {
    id: string
    wabaId: string
    name: string
    businessId: string | null
    currency: string
    timezone: string
    status: string
    phone: {
      id: string
      phoneNumberId: string
      phoneNumber: string
      displayName: string | null
      status: string
      verificationStatus: string | null
      qualityRating: string | null
      isDefault?: boolean
    } | null
  } | null
  accounts: {
    id: string
    wabaId: string
    name: string
    status: string
    phoneNumbers: {
      id: string
      phoneNumberId: string
      phoneNumber: string
      displayName: string | null
      status: string
      isDefault?: boolean
    }[]
  }[]
  health: {
    apiConnection: string
    metaAuthorization: "Verified" | "Not connected" | "Invalid"
    metaAuthorizationDetail: string
    metaAssetAccessVerified: boolean
    wabaAccessDetail: string
    webhook: string
    webhookSubscribed: boolean
    webhookDeliveryVerified: boolean
    numberRegistration: string
    phoneVerificationVerified: boolean
    phoneRegistrationVerified: boolean
    qualityRating: string
    messagingLimit: string
    callingEnabled: boolean
    lastSyncedAt: string | null
    lastWebhookEventAt?: string | null
    lastWebhookEventType?: string | null
  }
  metaAssets?: {
    wabaCount: number
    phonesCount: number
    instagramAccountsCount: number
    hasPagesConnected: boolean
    facebookPagesCount?: number
  }
}

type HubTab = "overview" | "profile" | "pin" | "test" | "greentick" | "migration" | "logs" | "danger"

export function WhatsAppOnboardingManagementModule() {
  const [data, setData] = useState<OnboardingState | null>(null)
  const [activeTab, setActiveTab] = useState<HubTab>(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("whatsappTest") === "1") return "test"
    return "overview"
  })
  const [showMigrationWizard, setShowMigrationWizard] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [showPreflight, setShowPreflight] = useState(false)
  const [showDisconnectModal, setShowDisconnectModal] = useState(false)
  const [showAddPhoneModal, setShowAddPhoneModal] = useState(false)
  const [readiness, setReadiness] = useState<any>(null)
  const [metaConfig, setMetaConfig] = useState<any>(null)
  const [settingDefault, setSettingDefault] = useState<string | null>(null)

  // In-App Direct Add Phone state
  const [addPhoneTab, setAddPhoneTab] = useState<"direct" | "embedded" | "meta">("direct")
  const [directPhoneForm, setDirectPhoneForm] = useState({
    wabaId: "",
    phoneNumber: "",
    displayName: "",
    pin: "123456",
    phoneNumberId: "",
    countryCode: "91",
  })
  const [addingPhone, setAddingPhone] = useState(false)

  // In-App Delete Confirmation states
  const [phoneToDelete, setPhoneToDelete] = useState<{ id: string; phoneNumber: string; displayName?: string | null } | null>(null)
  const [deletingPhone, setDeletingPhone] = useState(false)
  const [wabaToDelete, setWabaToDelete] = useState<{ id: string; wabaId: string; name: string } | null>(null)
  const [deletingWaba, setDeletingWaba] = useState(false)

  // Developer App & Permissions Inspector state
  const [showPermissionsInspector, setShowPermissionsInspector] = useState(false)
  const [permissionsData, setPermissionsData] = useState<any>(null)
  const [permissionsLoading, setPermissionsLoading] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<"permissions" | "api_test" | "roles">("permissions")
  const [newRoleUserId, setNewRoleUserId] = useState("")
  const [newRoleType, setNewRoleType] = useState<"testers" | "developers" | "administrators">("testers")
  const [roleSubmitting, setRoleSubmitting] = useState(false)
  const [roleActionResult, setRoleActionResult] = useState<any>(null)
  const [apiTesting, setApiTesting] = useState(false)
  const [apiTestResult, setApiTestResult] = useState<any>(null)

  // Profile Form state
  const [profileForm, setProfileForm] = useState({
    about: "",
    address: "",
    description: "",
    email: "",
    website1: "",
    website2: "",
    vertical: "OTHER" as Vertical,
  })

  // PIN Form state
  const [pinInput, setPinInput] = useState("123456")

  // Live Outbound Test state
  const [testRecipient, setTestRecipient] = useState("")
  const [testText, setTestText] = useState("Hello from ZKWAConnect! Your WhatsApp Business API connection is verified and active. 🚀")
  const [testResult, setTestResult] = useState<any>(null)
  const [testMode, setTestMode] = useState<"template" | "text">("template")
  const [availableTemplates, setAvailableTemplates] = useState<any[]>([])
  const [selectedTemplateName, setSelectedTemplateName] = useState("")
  const [templateParamsInput, setTemplateParamsInput] = useState("")
  const [templateParamsArray, setTemplateParamsArray] = useState<string[]>([])
  const [windowExpiredNotice, setWindowExpiredNotice] = useState(false)
  const [testErrorDetail, setTestErrorDetail] = useState<{ title?: string; message: string; action?: string; code?: number } | null>(null)

  // Audit Logs & Diagnostics state
  const [auditLogs, setAuditLogs] = useState<any[]>([])
  const [logsLoading, setLogsLoading] = useState(false)
  const [lifecycle, setLifecycle] = useState<any>(null)
  const [retrying, setRetrying] = useState(false)
  const [retryResult, setRetryResult] = useState<any>(null)

  const loadAuditLogs = useCallback(async () => {
    try {
      setLogsLoading(true)
      const res = await fetch("/api/whatsapp/onboarding/logs")
      const json = await res.json()
      if (res.ok) {
        if (json.auditLogs) setAuditLogs(json.auditLogs)
        if (json.lifecycle) setLifecycle(json.lifecycle)
      }
    } catch {}
    finally {
      setLogsLoading(false)
    }
  }, [])

  const handleRetryDiagnostics = async () => {
    const wabaId = data?.primaryAccount?.wabaId || data?.primaryAccount?.id
    if (!wabaId) return
    try {
      setRetrying(true)
      setErrorMessage(null)
      setActionMessage(null)
      const res = await fetch(`/api/whatsapp/accounts/${wabaId}/retry`, { method: "POST" })
      const json = await res.json()
      if (res.ok) {
        setRetryResult(json)
        setActionMessage(json.message || "Diagnostics completed successfully.")
        refreshAccounts()
        loadAuditLogs()
      } else {
        setErrorMessage(json.error || "Retry diagnostics detected issues.")
        setRetryResult(json)
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Network error running diagnostics.")
    } finally {
      setRetrying(false)
    }
  }

  const handleSetDefaultPhone = async (phoneNumberId: string) => {
    try {
      setSettingDefault(phoneNumberId)
      setErrorMessage(null)
      setActionMessage(null)
      const res = await fetch("/api/whatsapp/accounts/default-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumberId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Failed to set default phone number.")
      setActionMessage(`⭐ ${json.message}`)
      await refreshAccounts()
    } catch (err: any) {
      setErrorMessage(err?.message || "Could not set default phone number.")
    } finally {
      setSettingDefault(null)
    }
  }

  const handleDirectAddPhone = async (e: React.FormEvent) => {
    e.preventDefault()
    const targetWabaId = directPhoneForm.wabaId || data?.primaryAccount?.wabaId || data?.primaryAccount?.id
    if (!targetWabaId) {
      setErrorMessage("No target WhatsApp Business Account found in workspace.")
      return
    }
    if (!directPhoneForm.phoneNumber || directPhoneForm.phoneNumber.trim().length < 8) {
      setErrorMessage("Please enter a valid WhatsApp phone number.")
      return
    }
    try {
      setAddingPhone(true)
      setErrorMessage(null)
      setActionMessage(null)
      const res = await fetch(`/api/whatsapp/accounts/${targetWabaId}/phone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: directPhoneForm.phoneNumber,
          displayName: directPhoneForm.displayName || "WhatsApp Business",
          pin: directPhoneForm.pin || "123456",
          phoneNumberId: directPhoneForm.phoneNumberId || undefined,
          countryCode: directPhoneForm.countryCode || "91",
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json.error || "Failed to register phone number.")
      }
      setActionMessage(`✓ ${json.message || "Phone number registered and added to workspace successfully!"}`)
      setShowAddPhoneModal(false)
      setDirectPhoneForm({
        wabaId: "",
        phoneNumber: "",
        displayName: "",
        pin: "123456",
        phoneNumberId: "",
        countryCode: "91",
      })
      await refreshAccounts()
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to register phone number.")
    } finally {
      setAddingPhone(false)
    }
  }

  const handleDeletePhone = async () => {
    if (!phoneToDelete) return
    try {
      setDeletingPhone(true)
      setErrorMessage(null)
      setActionMessage(null)
      const res = await fetch(`/api/whatsapp/accounts/phone/${phoneToDelete.id}?force=true`, {
        method: "DELETE",
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json.error || "Failed to delete phone number.")
      }
      setActionMessage(`✓ ${json.message || "Phone number removed from workspace successfully."}`)
      setPhoneToDelete(null)
      await refreshAccounts()
    } catch (err: any) {
      setErrorMessage(err.message || "Could not delete phone number.")
    } finally {
      setDeletingPhone(false)
    }
  }

  const handleDeleteWaba = async () => {
    if (!wabaToDelete) return
    try {
      setDeletingWaba(true)
      setErrorMessage(null)
      setActionMessage(null)
      const res = await fetch(`/api/whatsapp/accounts/${wabaToDelete.id}?force=true`, {
        method: "DELETE",
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json.error || "Failed to delete account.")
      }
      setActionMessage(`✓ ${json.message || "Account removed from workspace successfully."}`)
      setWabaToDelete(null)
      await refreshAccounts()
    } catch (err: any) {
      setErrorMessage(err.message || "Could not delete account.")
    } finally {
      setDeletingWaba(false)
    }
  }

  const loadPermissionsInspector = useCallback(async () => {
    try {
      setPermissionsLoading(true)
      const res = await fetch("/api/meta/permissions-request")
      const json = await res.json()
      if (res.ok) {
        setPermissionsData(json)
      }
    } catch {}
    finally {
      setPermissionsLoading(false)
    }
  }, [])

  const handleGrantRole = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRoleUserId.trim()) return
    try {
      setRoleSubmitting(true)
      setRoleActionResult(null)
      const res = await fetch("/api/meta/permissions-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "grant_role",
          userId: newRoleUserId.trim(),
          role: newRoleType,
        }),
      })
      const json = await res.json()
      setRoleActionResult(json)
      if (res.ok && json.ok) {
        setNewRoleUserId("")
        loadPermissionsInspector()
      }
    } catch (err: any) {
      setRoleActionResult({ ok: false, error: err.message || "Failed to grant role." })
    } finally {
      setRoleSubmitting(false)
    }
  }

  const handleRunApiTest = async () => {
    try {
      setApiTesting(true)
      setApiTestResult(null)
      const res = await fetch("/api/meta/permissions-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_api" }),
      })
      const json = await res.json()
      setApiTestResult(json)
    } catch (err: any) {
      setApiTestResult({ ok: false, error: err.message || "Handshake failed." })
    } finally {
      setApiTesting(false)
    }
  }

  // Support Ticket Modal state
  const [showSupportModal, setShowSupportModal] = useState(false)
  const [ticketForm, setTicketForm] = useState({ subject: "", description: "", priority: "HIGH" as "NORMAL" | "HIGH" | "URGENT" })
  const [ticketSubmitting, setTicketSubmitting] = useState(false)

  // Green Tick (Official Business Account) state
  const [greenTickData, setGreenTickData] = useState<any>(null)
  const [greenTickLoading, setGreenTickLoading] = useState(false)
  const [obaForm, setObaForm] = useState({
    brandWebsite: "",
    pressLink1: "",
    pressLink2: "",
    businessRegistrationNumber: "",
    commercialSummary: "",
  })
  const [obaSubmitting, setObaSubmitting] = useState(false)

  // Twilio Gateway state
  const [twilioGateway, setTwilioGateway] = useState<any>(null)

  const loadGreenTickInfo = useCallback(async (phoneId: string) => {
    try {
      setGreenTickLoading(true)
      const [gtRes, twilioRes] = await Promise.all([
        fetch(`/api/whatsapp/accounts/${phoneId}/green-tick`),
        fetch(`/api/whatsapp/gateway/twilio`),
      ])
      const gtJson = await gtRes.json()
      if (gtRes.ok) setGreenTickData(gtJson)
      const twilioJson = await twilioRes.json()
      if (twilioRes.ok) setTwilioGateway(twilioJson)
    } catch {}
    finally {
      setGreenTickLoading(false)
    }
  }, [])

  const handleSubmitSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setTicketSubmitting(true)
      setErrorMessage(null)
      const res = await fetch("/api/whatsapp/onboarding/support-ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: ticketForm.subject,
          description: ticketForm.description,
          priority: ticketForm.priority,
          wabaId: data?.primaryAccount?.wabaId,
          phoneNumber: data?.primaryAccount?.phone?.phoneNumber,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setActionMessage(json.message || "Support ticket created successfully.")
        setShowSupportModal(false)
        setTicketForm({ subject: "", description: "", priority: "HIGH" })
        loadAuditLogs()
      } else {
        setErrorMessage(json.error || "Failed to submit ticket.")
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to submit ticket.")
    } finally {
      setTicketSubmitting(false)
    }
  }

  const handleApplyGreenTick = async (e: React.FormEvent) => {
    e.preventDefault()
    const phoneId = data?.primaryAccount?.phone?.id
    if (!phoneId) return
    try {
      setObaSubmitting(true)
      setErrorMessage(null)
      const res = await fetch(`/api/whatsapp/accounts/${phoneId}/green-tick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandWebsite: obaForm.brandWebsite,
          pressLinks: [obaForm.pressLink1, obaForm.pressLink2].filter(Boolean),
          businessRegistrationNumber: obaForm.businessRegistrationNumber,
          commercialSummary: obaForm.commercialSummary,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setActionMessage(json.message || "Green Tick application submitted!")
        loadGreenTickInfo(phoneId)
        loadAuditLogs()
      } else {
        setErrorMessage(json.error || "Failed to submit Green Tick application.")
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to submit Green Tick application.")
    } finally {
      setObaSubmitting(false)
    }
  }

  const handleAssignNumberRole = async (phoneId: string, role: string) => {
    try {
      setBusy(true)
      setErrorMessage(null)
      const res = await fetch(`/api/whatsapp/accounts/${phoneId}/number-role`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      })
      const json = await res.json()
      if (res.ok) {
        setActionMessage(json.message || "Number role updated.")
        refreshAccounts()
      } else {
        setErrorMessage(json.error || "Failed to assign role.")
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to assign role.")
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (activeTab === "greentick" && data?.primaryAccount?.phone?.id) {
      loadGreenTickInfo(data.primaryAccount.phone.id)
    }
  }, [activeTab, data?.primaryAccount?.phone?.id, loadGreenTickInfo])

  useEffect(() => {
    if (activeTab === "logs") {
      loadAuditLogs()
    }
  }, [activeTab, loadAuditLogs])

  useEffect(() => {
    if (activeTab === "test") {
      fetch("/api/templates")
        .then(res => res.json())
        .then(templateData => {
          const list = (templateData.templates || []).filter((t: any) =>
            (t.status === "APPROVED" || t.status === "approved") &&
            (!data?.primaryAccount?.wabaId || t.wabaId === data.primaryAccount.wabaId)
          )
          setAvailableTemplates(list)
          if (list.length && !selectedTemplateName) setSelectedTemplateName(list[0].name)
          if (!list.some((template: any) => template.name === selectedTemplateName)) {
            setSelectedTemplateName(list[0]?.name || "")
          }
        })
        .catch(() => {})
    }
  }, [activeTab, data?.primaryAccount?.wabaId])

  // 1. Fetch current WhatsApp connection & health
  const refreshAccounts = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch("/api/whatsapp/accounts", { cache: "no-store" })
      const json = await res.json()
      if (res.ok) {
        setData(json)
      } else {
        setErrorMessage(json.error || "Could not load WhatsApp account state.")
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to contact accounts API.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshAccounts()
  }, [refreshAccounts])

  // 2. Fetch Business Profile when tab opens
  const loadProfile = useCallback(async (phoneId: string) => {
    try {
      const res = await fetch(`/api/whatsapp/accounts/${phoneId}/profile`)
      const json = await res.json()
      if (res.ok && json.profile) {
        const p = json.profile
        setProfileForm({
          about: p.about || "",
          address: p.address || "",
          description: p.description || "",
          email: p.email || "",
          website1: p.websites?.[0] || "",
          website2: p.websites?.[1] || "",
          vertical: (p.vertical in VERTICALS ? p.vertical : "OTHER") as Vertical,
        })
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (activeTab === "profile" && data?.primaryAccount?.phone?.id) {
      loadProfile(data.primaryAccount.phone.id)
    }
  }, [activeTab, data?.primaryAccount?.phone?.id, loadProfile])

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showPreflight) setShowPreflight(false)
        if (showAddPhoneModal) setShowAddPhoneModal(false)
        if (showDisconnectModal) setShowDisconnectModal(false)
        if (showSupportModal) setShowSupportModal(false)
        if (phoneToDelete) setPhoneToDelete(null)
        if (wabaToDelete) setWabaToDelete(null)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [showPreflight, showAddPhoneModal, showDisconnectModal, showSupportModal, phoneToDelete, wabaToDelete])

  // 3. Load Meta SDK & Config
  useEffect(() => {
    fetch("/api/whatsapp/onboarding/config")
      .then(res => res.json())
      .then(cfg => {
        setMetaConfig(cfg)
        if (cfg.appId && typeof window !== "undefined") {
          window.fbAsyncInit = function () {
            window.FB?.init({
              appId: cfg.appId,
              cookie: true,
              xfbml: true,
              version: "v25.0",
            })
          }
          if (!document.getElementById("facebook-jssdk")) {
            const js = document.createElement("script")
            js.id = "facebook-jssdk"
            js.src = "https://connect.facebook.net/en_US/sdk.js"
            document.body.appendChild(js)
          }
        }
      })
      .catch(() => {})
  }, [])

  // 4. Initiate Onboarding Pre-Flight
  const handleStartOnboarding = async () => {
    setBusy(true)
    setErrorMessage(null)
    setActionMessage(null)
    try {
      const res = await fetch("/api/whatsapp/onboarding/initiate", { method: "POST" })
      const json = await res.json()
      if (res.ok) {
        setReadiness(json.readiness)
        setShowPreflight(true)
      } else {
        setErrorMessage(json.error || "Could not initialize onboarding session.")
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Initiation error.")
    } finally {
      setBusy(false)
    }
  }

  // 5. Run Embedded Signup only with a valid config on HTTPS. Otherwise this
  // button opens scoped OAuth for an existing WABA and labels that limitation.
  const launchMetaEmbeddedSignup = () => {
    setShowPreflight(false)
    setBusy(true)

    const rawConfigId = metaConfig?.configId || ""
    const hasValidConfigId = /^\d{5,25}$/.test(rawConfigId) && !/your-|replace-|example|changeme/i.test(rawConfigId)
    const isHttps = typeof window !== "undefined" && window.location.protocol === "https:"

    // Helper: Launch server-side Meta OAuth Popup Dialog
    // Meta strictly enforces HTTPS for client-side window.FB.login(), but fully supports
    // top-level OAuth popup dialogs from http://localhost!
    const launchOAuthPopup = () => {
      setActionMessage("Opening WhatsApp-only Facebook authorization for an existing WABA…")
      const popupListener = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return
        if (event.data?.type === "zk-meta-oauth") {
          window.removeEventListener("message", popupListener)
          if (event.data.ok) {
            setActionMessage("✓ Meta authorization completed! Synchronizing WhatsApp accounts…")
            refreshAccounts()
          } else {
            setErrorMessage(event.data.reason || event.data.error || "Meta authorization was not completed.")
          }
          setBusy(false)
        }
      }
      window.addEventListener("message", popupListener)

      const width = 640
      const height = 750
      const left = window.screenX + Math.max(0, (window.outerWidth - width) / 2)
      const top = window.screenY + Math.max(0, (window.outerHeight - height) / 2)

      const popupUrl = "/api/meta/oauth/start?popup=1&capability=whatsapp&returnTo=/app/settings"
      const popupWin = window.open(
        popupUrl,
        "zk_meta_oauth_popup",
        `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,status=yes,resizable=yes`
      )

      if (!popupWin || popupWin.closed || typeof popupWin.closed === "undefined") {
        setBusy(false)
        setErrorMessage("Popup was blocked by your browser. Please allow popups for localhost or click the authorization link directly.")
        return
      }

      const checkClosedTimer = setInterval(() => {
        if (popupWin.closed) {
          clearInterval(checkClosedTimer)
          window.removeEventListener("message", popupListener)
          setBusy(false)
          refreshAccounts()
        }
      }, 1000)
    }

    // Do not use ordinary OAuth as a substitute for Embedded Signup. OAuth can
    // connect an existing WABA, but cannot create/select a new WABA in this step.
    if (!hasValidConfigId) {
      setActionMessage("Embedded Signup is not configured. Connecting an existing WhatsApp Business Account with WhatsApp-only permissions.")
      launchOAuthPopup()
      return
    }

    // Meta's Embedded Signup SDK requires HTTPS.
    if (!isHttps) {
      setBusy(false)
      setErrorMessage("New-business Embedded Signup requires HTTPS. Open the app through the configured HTTPS staging URL or run the approved tunnel; this local HTTP page can only connect an existing WABA.")
      return
    }

    // Do not silently fall back to a different login journey if the SDK failed.
    if (!window.FB) {
      setBusy(false)
      setErrorMessage("Meta's Embedded Signup script did not load. Check the browser connection or content blocker, then retry.")
      return
    }

    setActionMessage("Opening Meta Embedded Signup v4 dialog…")

    let capturedWabaId: string | null = null
    let capturedPhoneId: string | null = null

    // Listen for Meta Embedded Signup v4 postMessage events (FINISH / CANCEL)
    const sessionInfoListener = (event: MessageEvent) => {
      if (event.origin !== "https://www.facebook.com" && event.origin !== "https://web.facebook.com") return
      try {
        const rawData = typeof event.data === "string" ? JSON.parse(event.data) : event.data
        if (rawData?.type === "WA_EMBEDDED_SIGNUP") {
          if (rawData.event === "FINISH" && rawData.data) {
            capturedWabaId = rawData.data.waba_id || rawData.data.wabaId || null
            capturedPhoneId = rawData.data.phone_number_id || rawData.data.phoneNumberId || null
          }
        }
      } catch {}
    }

    window.addEventListener("message", sessionInfoListener)

    const loginOptions = {
      config_id: rawConfigId,
      response_type: "code",
      override_default_response_type: true,
      extras: { setup: {} },
    }

    // Launch Embedded Signup; SDK failure remains visible instead of changing flows.
    try {
      window.FB.login(
        (response: any) => {
          window.removeEventListener("message", sessionInfoListener)
          if (response.authResponse?.code) {
            setActionMessage("Meta authorization received! Finalizing WABA & Phone ID setup…")
            fetch("/api/whatsapp/onboarding/callback", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                code: response.authResponse.code,
                wabaId: capturedWabaId,
                phoneNumberId: capturedPhoneId,
              }),
            })
              .then(res => res.json())
              .then(callbackResult => {
                if (callbackResult.ok) {
                  setActionMessage(callbackResult.message || "✓ WhatsApp Number connected successfully!")
                  refreshAccounts()
                } else {
                  setErrorMessage(callbackResult.error || "Callback registration note.")
                  refreshAccounts()
                }
              })
              .catch(err => {
                setErrorMessage("Callback network error: " + err.message)
              })
              .finally(() => {
                setBusy(false)
              })
          } else if (response.status === "connected") {
            setActionMessage("Session confirmed. Syncing WhatsApp assets…")
            refreshAccounts()
            setBusy(false)
          } else {
            setBusy(false)
            setActionMessage(null)
            setErrorMessage("Meta onboarding was cancelled or closed before completing.")
          }
        },
        loginOptions
      )
    } catch (fbLoginErr) {
      console.warn("FB.login failed on this origin. Falling back to secure OAuth dialog popup.", fbLoginErr)
      window.removeEventListener("message", sessionInfoListener)
      setErrorMessage("Meta Embedded Signup could not start. Retry from a supported HTTPS origin; connect an existing WABA from the WhatsApp account connection flow.")
      setBusy(false)
    }
  }

  // 6. 1-Click Status Refresh
  const handleRefreshStatus = async () => {
    if (!data?.primaryAccount?.id) return
    setBusy(true)
    setActionMessage("Refreshing live WhatsApp Cloud API health…")
    try {
      const res = await fetch(`/api/whatsapp/accounts/${data.primaryAccount.id}/status`)
      const json = await res.json()
      if (res.ok) {
        setActionMessage("✓ Health status refreshed with latest Meta metrics.")
        refreshAccounts()
      } else {
        setErrorMessage(json.error || "Could not refresh status.")
      }
    } catch (err: any) {
      setErrorMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  // 7. 1-Click Automated Diagnostics Retry
  const handleRetry = async () => {
    if (!data?.primaryAccount?.id) return
    setBusy(true)
    setActionMessage("Executing automated retry diagnostics on WABA & phone…")
    try {
      const res = await fetch(`/api/whatsapp/accounts/${data.primaryAccount.id}/retry`, { method: "POST" })
      const json = await res.json()
      if (res.ok) {
        setActionMessage(json.message || "✓ Retry completed successfully!")
        refreshAccounts()
      } else {
        setErrorMessage(json.error || "Retry failed.")
      }
    } catch (err: any) {
      setErrorMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  // 8. Save Business Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!data?.primaryAccount?.phone?.id) return
    setBusy(true)
    setErrorMessage(null)
    setActionMessage(null)
    try {
      const res = await fetch(`/api/whatsapp/accounts/${data.primaryAccount.phone.id}/profile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          about: profileForm.about,
          address: profileForm.address,
          description: profileForm.description,
          email: profileForm.email,
          websites: [profileForm.website1, profileForm.website2].filter(Boolean),
          vertical: profileForm.vertical,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setActionMessage(json.message || "✓ Business Profile saved directly to Meta!")
      } else {
        setErrorMessage(json.error || "Could not save profile.")
      }
    } catch (err: any) {
      setErrorMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  // 9. Update Two-Step PIN
  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!data?.primaryAccount?.phone?.id) return
    setBusy(true)
    setErrorMessage(null)
    setActionMessage(null)
    try {
      const res = await fetch(`/api/whatsapp/accounts/${data.primaryAccount.phone.id}/pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput }),
      })
      const json = await res.json()
      if (res.ok) {
        setActionMessage(json.message || "✓ Two-Step PIN updated successfully!")
      } else {
        setErrorMessage(json.error || "Could not update PIN.")
      }
    } catch (err: any) {
      setErrorMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  // 10. Send Live Test Message with 24-Hour Rule Guard
  const currentSelectedTemplate = availableTemplates.find(t => t.name === selectedTemplateName) || null
  const currentTemplateBody: string = currentSelectedTemplate?.content || (currentSelectedTemplate?.components?.find((c: any) => c.type === "BODY")?.text) || ""
  const currentTemplateVars: number[] = Array.from(new Set(Array.from(currentTemplateBody.matchAll(/\{\{(\d+)\}\}/g), (m: any) => Number(m[1])))).sort((a: number, b: number) => a - b)

  const getPlaceholderForVar = (num: number, body: string) => {
    try {
      const regex = new RegExp(`([^\\n]{0,35})\\{\\{${num}\\}\\}([^\\n]{0,35})`, "i")
      const match = body.match(regex)
      if (match) {
        const context = (match[1] + match[2]).toLowerCase()
        if (context.includes("tap") || context.includes("join") || context.includes("link") || context.includes("group") || context.includes("url") || context.includes("community")) {
          return "e.g. https://chat.whatsapp.com/invite_code"
        }
        if (context.includes("date") || context.includes("time")) {
          return "e.g. 25/11/2026 at 5:00 PM"
        }
        if (context.includes("session") || context.includes("batch") || context.includes("masterclass") || context.includes("course") || context.includes("program")) {
          return "e.g. Fresher RTA"
        }
      }
    } catch { /* fallback */ }
    return num === 1 ? "e.g. Swaminathan (Candidate Name)" : `Value for {{${num}}}`
  }

  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!data?.primaryAccount?.phone?.id) return
    setBusy(true)
    setTestResult(null)
    setErrorMessage(null)
    setTestErrorDetail(null)
    setWindowExpiredNotice(false)
    try {
      const parsedParams = currentTemplateVars.length > 0
        ? currentTemplateVars.map(v => (templateParamsArray[v - 1] || "").trim())
        : templateParamsInput
            .split(",")
            .map(p => p.trim())
            .filter(Boolean)

      const res = await fetch(`/api/whatsapp/accounts/${data.primaryAccount.phone.id}/test-message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientPhone: testRecipient,
          mode: testMode,
          messageText: testText,
          templateName: testMode === "template" ? selectedTemplateName : undefined,
          templateLanguage: currentSelectedTemplate?.language || "en",
          templateParams: testMode === "template" && parsedParams.length > 0 ? parsedParams : undefined,
        }),
      })
      const json = await res.json()
      if (res.ok) {
        setTestResult(json)
        setTestErrorDetail(null)
        setActionMessage(json.message || `✓ Test message sent to ${json.recipient}! Message ID: ${json.messageId}`)
      } else {
        if (json.isWindowExpired || json.code === 131047) {
          setWindowExpiredNotice(true)
          setTestMode("template")
          setErrorMessage(json.error || "Meta 24-Hour window expired. Auto-switched to Approved Template mode.")
          setTestErrorDetail(null)
        } else {
          setErrorMessage(json.error || "Failed to send test message.")
          setTestErrorDetail({
            title: json.title || (json.code === 1 ? "Meta Cloud API Gateway Notice (Meta Code 1)" : "Meta API Error"),
            message: json.error || "An unknown error has occurred.",
            action: json.action || (json.code === 1 ? "Add a credit/debit card under Meta WhatsApp Manager > Payment Settings, or complete the 1-click AiSensy release request under Settings > Meta Account." : undefined),
            code: json.code,
          })
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message)
      setTestErrorDetail({
        title: "Client Network Error",
        message: err.message || "Failed to communicate with the local server.",
      })
    } finally {
      setBusy(false)
    }
  }

  // 11. Safe Disconnect
  const handleDisconnect = async () => {
    if (!data?.primaryAccount?.id) return
    setBusy(true)
    setShowDisconnectModal(false)
    try {
      const res = await fetch(`/api/whatsapp/accounts/${data.primaryAccount.id}/disconnect`, { method: "POST" })
      const json = await res.json()
      if (res.ok) {
        setActionMessage("✓ WhatsApp account disconnected safely. Conversation history & templates are preserved.")
        refreshAccounts()
      } else {
        setErrorMessage(json.error || "Could not disconnect account.")
      }
    } catch (err: any) {
      setErrorMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  const isConnected = data?.status === "CONNECTED" && Boolean(data?.primaryAccount?.phone?.phoneNumber)
  const phone = data?.primaryAccount?.phone
  const metaAuthorized = data?.health.metaAuthorization === "Verified"
  const wabaAccessVerified = Boolean(data?.health.metaAssetAccessVerified)
  const webhookSubscribed = Boolean(data?.health.webhookSubscribed)
  const webhookDeliveryVerified = Boolean(data?.health.webhookDeliveryVerified)
  const pagesConnected = Boolean(data?.metaAssets?.hasPagesConnected)
  const liveSetupVerified = metaAuthorized && wabaAccessVerified
  const onboardingStages = [
    { verified: metaAuthorized, started: data?.health.metaAuthorization !== "Not connected" },
    { verified: Boolean(data?.primaryAccount?.businessId && wabaAccessVerified), started: Boolean(data?.primaryAccount?.businessId) },
    { verified: Boolean(data?.primaryAccount?.wabaId && wabaAccessVerified), started: Boolean(data?.primaryAccount?.wabaId) },
    { verified: Boolean(data?.health.phoneVerificationVerified), started: Boolean(phone) },
    { verified: Boolean(data?.health.phoneRegistrationVerified), started: Boolean(phone) },
    { verified: wabaAccessVerified, started: Boolean(data?.primaryAccount?.wabaId) },
    { verified: Boolean(data?.primaryAccount?.wabaId && wabaAccessVerified), started: Boolean(data?.primaryAccount?.wabaId) },
    { verified: Boolean(data?.health.phoneRegistrationVerified && wabaAccessVerified), started: Boolean(phone) },
    { verified: pagesConnected, started: Boolean(data?.metaAssets?.facebookPagesCount || data?.metaAssets?.instagramAccountsCount) },
  ].map(stage => ({ ...stage, status: stage.verified ? "verified" as const : stage.started ? "needs-attention" as const : "not-started" as const }))
  const onboardingStepsComplete = onboardingStages.filter(stage => stage.verified).length
  const hasUnverifiedStartedStage = onboardingStages.some(stage => stage.status === "needs-attention")
  const summaryColor = onboardingStepsComplete === 9 ? "green" : hasUnverifiedStartedStage ? "red" : "orange"

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* NOTICES */}
      {actionMessage && (
        <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "12px 16px", color: "#166534", fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{actionMessage}</span>
          <button type="button" onClick={() => setActionMessage(null)} style={{ background: "transparent", border: 0, color: "#166534", cursor: "pointer", fontWeight: 800 }}>×</button>
        </div>
      )}

      {errorMessage && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "12px 16px", color: "#991b1b", fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>⚠️ {errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} style={{ background: "transparent", border: 0, color: "#991b1b", cursor: "pointer", fontWeight: 800 }}>×</button>
        </div>
      )}

      {/* ENTERPRISE MANAGEMENT HUB CONTAINER */}
      <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 14, overflow: "hidden", boxShadow: "0 4px 20px rgba(0,0,0,0.03)" }}>
        {/* HERO TITLE & CONTROLS */}
        <div style={{ padding: "20px 24px", background: liveSetupVerified ? "linear-gradient(180deg, #f0fdf4 0%, #ffffff 100%)" : "#ffffff", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <span style={{ fontSize: 20 }}>📱</span>
              <h2 style={{ fontFamily: "Sora, sans-serif", fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                WhatsApp Business API Hub
              </h2>
              <span style={{ background: liveSetupVerified ? "#dcfce7" : "#fef2f2", color: liveSetupVerified ? "#15803d" : "#b91c1c", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 800, textTransform: "uppercase" }}>
                {liveSetupVerified ? "Meta access verified" : isConnected ? "Meta access needs attention" : "Setup required"}
              </span>
            </div>
            <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
              Official Meta Cloud API Management &amp; Self-Service Operations
            </p>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {isConnected ? (
              <>
                <button
                  type="button"
                  onClick={handleRefreshStatus}
                  disabled={busy}
                  style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: busy ? "not-allowed" : "pointer" }}
                >
                  🔄 Refresh Status
                </button>
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={busy}
                  style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 700, color: "#0f172a", cursor: busy ? "not-allowed" : "pointer" }}
                >
                  ⚡ Diagnostics Retry
                </button>
                <button
                  type="button"
                  onClick={() => setShowSupportModal(true)}
                  style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
                >
                  🤝 Assisted Setup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPermissionsInspector(true)
                    loadPermissionsInspector()
                  }}
                  style={{
                    background: "#ede9fe",
                    border: "1px solid #c4b5fd",
                    borderRadius: 8,
                    padding: "7px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#5b21b6",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  🛡️ Permissions Inspector
                </button>
              </>
            ) : (
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowPermissionsInspector(true)
                    loadPermissionsInspector()
                  }}
                  style={{
                    background: "#ede9fe",
                    border: "1px solid #c4b5fd",
                    borderRadius: 8,
                    padding: "8px 14px",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#5b21b6",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  🛡️ Permissions Inspector
                </button>
                <button
                  type="button"
                  onClick={handleStartOnboarding}
                  disabled={busy}
                  style={{ background: "#16a34a", color: "#ffffff", border: 0, borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 800, cursor: busy ? "not-allowed" : "pointer", boxShadow: "0 4px 14px rgba(22,163,74,0.3)" }}
                >
                  {busy ? "Connecting…" : "🚀 Connect WhatsApp Number"}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* NAVIGATION TABS */}
        {isConnected && (
          <div style={{ display: "flex", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", padding: "0 18px", overflowX: "auto" }}>
            <TabButton active={activeTab === "overview"} onClick={() => setActiveTab("overview")} label="📊 Connection & Health" />
            <TabButton active={activeTab === "profile"} onClick={() => setActiveTab("profile")} label="📝 Business Profile" />
            <TabButton active={activeTab === "pin"} onClick={() => setActiveTab("pin")} label="🔐 Numbers & 2-Step PIN" />
            <TabButton active={activeTab === "test"} onClick={() => setActiveTab("test")} label="💬 Live Messaging Test" />
            <TabButton active={activeTab === "greentick"} onClick={() => setActiveTab("greentick")} label="🛡️ Green Tick & Multi-Number" />
            <TabButton active={activeTab === "migration"} onClick={() => setActiveTab("migration")} label="🔄 Zero-Downtime Migration" />
            <TabButton active={activeTab === "logs"} onClick={() => setActiveTab("logs")} label="📋 Audit Logs & Diagnostics" />
            <TabButton active={activeTab === "danger"} onClick={() => setActiveTab("danger")} label="⚙️ Account Management" />
          </div>
        )}

        {/* TAB CONTENTS */}
        <div style={{ padding: 24 }}>
          {/* NOT CONNECTED: INTERACTIVE PRE-ONBOARDING COMMAND CENTER */}
          {!isConnected && (
            <div style={{ background: "#ffffff", border: "1.5px solid #e2e8f0", borderRadius: 14, padding: 32, boxShadow: "0 4px 20px rgba(0,0,0,0.03)" }}>
              <div style={{ maxWidth: 720, margin: "0 auto", textAlign: "center" }}>
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "4px 12px", borderRadius: 20, fontSize: 12, fontWeight: 800, color: "#166534", marginBottom: 16 }}>
                  <span>✓</span> Official Meta Cloud API Tech Provider Engine (v25.0)
                </div>

                <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 22, fontWeight: 800, color: "#0f172a", margin: "0 0 8px" }}>
                  Connect your WhatsApp Business Account
                </h3>
                <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 28px", lineHeight: 1.6 }}>
                  Connect an existing Meta Business Portfolio or create a brand new WABA in minutes. Your number will be verified and provisioned on Meta Cloud API instantly.
                </p>

                {/* 3-STEP VISUAL ONBOARDING GUIDE */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, textAlign: "left", marginBottom: 28 }}>
                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16 }}>
                    <div style={{ width: 26, height: 26, borderRadius: "50%", background: "#1877f2", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 850, marginBottom: 10 }}>1</div>
                    <div style={{ fontWeight: 800, fontSize: 13, color: "#0f172a", marginBottom: 4 }}>Meta Login</div>
                    <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>Log in with your Facebook account and select or create your Business Portfolio.</div>
                  </div>

                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16 }}>
                    <div style={{ width: 26, height: 26, borderRadius: "50%", background: "#16a34a", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 850, marginBottom: 10 }}>2</div>
                    <div style={{ fontWeight: 800, fontSize: 13, color: "#0f172a", marginBottom: 4 }}>Phone &amp; OTP</div>
                    <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>Enter your physical SIM or virtual number and verify the 6-digit SMS/Voice OTP.</div>
                  </div>

                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16 }}>
                    <div style={{ width: 26, height: 26, borderRadius: "50%", background: "#0284c7", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 850, marginBottom: 10 }}>3</div>
                    <div style={{ fontWeight: 800, fontSize: 13, color: "#0f172a", marginBottom: 4 }}>Live Messaging</div>
                    <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>2-Step PIN provisioned automatically. Start sending broadcasts &amp; templates!</div>
                  </div>
                </div>

                {/* PRIMARY ACTIONS */}
                <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
                  <button
                    type="button"
                    onClick={handleStartOnboarding}
                    disabled={busy}
                    style={{
                      background: "#1877f2",
                      color: "#ffffff",
                      border: 0,
                      borderRadius: 8,
                      padding: "13px 28px",
                      fontSize: 14,
                      fontWeight: 800,
                      cursor: busy ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 10,
                      boxShadow: "0 6px 18px rgba(24,119,242,0.3)",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span style={{ fontSize: 16, fontWeight: 900 }}>f</span> Continue with Facebook (Meta Login)
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowMigrationWizard(v => !v)}
                    style={{
                      background: showMigrationWizard ? "#0f172a" : "#065f46",
                      color: "#ffffff",
                      border: 0,
                      borderRadius: 8,
                      padding: "13px 22px",
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      boxShadow: "0 6px 18px rgba(6,95,70,0.25)",
                    }}
                  >
                    🔄 {showMigrationWizard ? "Hide Migration Wizard" : "Zero-Downtime BSP Migration"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSupportModal(true)}
                    style={{
                      background: "#f1f5f9",
                      border: "1.5px solid #cbd5e1",
                      borderRadius: 8,
                      padding: "12px 20px",
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#334155",
                      cursor: "pointer",
                    }}
                  >
                    🤝 Request Assisted Setup
                  </button>
                </div>

                {showMigrationWizard && (
                  <div style={{ marginTop: 24, textAlign: "left" }}>
                    <ZeroDowntimeMigrationWizard onMigrationSuccess={() => { setShowMigrationWizard(false); refreshAccounts(); }} />
                  </div>
                )}

                {/* TRUST & SECURITY BADGES */}
                <div style={{ fontSize: 11, color: "#94a3b8", display: "flex", justifyContent: "center", gap: 16, flexWrap: "wrap", marginTop: showMigrationWizard ? 20 : 0 }}>
                  <span>🔒 End-to-End Encrypted</span>
                  <span>⚡ Official Meta Embedded Signup v4</span>
                  <span>🛡️ Zero Password Sharing</span>
                  <span>🏢 Multi-Tenant Isolation</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW & HEALTH */}
          {isConnected && activeTab === "overview" && (
            <div style={{ display: "grid", gap: 20 }}>
              {/* HERO NUMBER & IDENTIFIERS */}
              <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16, borderBottom: "1px solid #f1f5f9", paddingBottom: 16, marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>
                      Connected WhatsApp Business Number
                    </div>
                    <div style={{ fontFamily: "Sora, sans-serif", fontSize: 24, fontWeight: 900, color: "#0f172a", display: "flex", alignItems: "center", gap: 10 }}>
                      <span>{phone?.phoneNumber}</span>
                      <span style={{ fontSize: 13, color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "2px 8px", borderRadius: 6, fontWeight: 700 }}>
                        ✓ Verified
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                      Display Name: <strong>{phone?.displayName || data?.primaryAccount?.name}</strong>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 14px", minWidth: 160 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>WABA ID</div>
                        <button
                          type="button"
                          onClick={() => {
                            if (data?.primaryAccount?.wabaId) {
                              navigator.clipboard.writeText(data.primaryAccount.wabaId)
                              setActionMessage("WABA ID copied to clipboard!")
                            }
                          }}
                          style={{ border: 0, background: "transparent", color: "#2563eb", fontSize: 10, cursor: "pointer", fontWeight: 700 }}
                        >
                          Copy
                        </button>
                      </div>
                      <code style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>{data?.primaryAccount?.wabaId}</code>
                    </div>
                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 14px", minWidth: 160 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>Phone Number ID</div>
                        <button
                          type="button"
                          onClick={() => {
                            if (phone?.phoneNumberId) {
                              navigator.clipboard.writeText(phone.phoneNumberId)
                              setActionMessage("Phone Number ID copied to clipboard!")
                            }
                          }}
                          style={{ border: 0, background: "transparent", color: "#2563eb", fontSize: 10, cursor: "pointer", fontWeight: 700 }}
                        >
                          Copy
                        </button>
                      </div>
                      <code style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>{phone?.phoneNumberId}</code>
                    </div>
                  </div>
                </div>

                {/* TRI-PARTITE HEALTH MONITOR */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                  <HealthBox label="Meta Authorization" value={data?.health.metaAuthorization || "Not checked"} good={metaAuthorized} />
                  <HealthBox label="WhatsApp API Access" value={data?.health.apiConnection || "Not checked"} good={wabaAccessVerified} />
                  <HealthBox label="Webhook Status" value={data?.health.webhook || "Not checked"} good={webhookDeliveryVerified} />
                  <HealthBox label="Phone Registration" value={data?.health.numberRegistration || "Not checked"} good={Boolean(data?.health.phoneRegistrationVerified)} />
                  <HealthBox label="Quality Rating" value={phone?.qualityRating || "GREEN"} />
                  <HealthBox label="Messaging Tier" value={data?.health.messagingLimit || "TIER_250"} />
                </div>

                {/* ZKCOMMERCE & META CATALOG INTEGRATION CARD */}
                <div style={{ marginTop: 14, background: "linear-gradient(135deg, #f0fdf4 0%, #eff6ff 100%)", border: "1.5px solid #86efac", borderRadius: 10, padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 18 }}>🛍️</span>
                      <strong style={{ fontSize: 13, color: "#166534" }}>ZKCommerce Meta Catalog &amp; Cart Engine</strong>
                      <span style={{ background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 10, fontSize: 10, fontWeight: 800 }}>ACTIVE</span>
                    </div>
                    <div style={{ fontSize: 12, color: "#334155", marginTop: 4 }}>
                      Send Single &amp; Multi-Product cards, receive WhatsApp carts, and dispatch instant UPI / Razorpay payment links.
                    </div>
                  </div>
                  <a
                    href="/app/commerce#catalog"
                    style={{
                      background: "#075e54",
                      color: "#fff",
                      textDecoration: "none",
                      padding: "8px 14px",
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    Manage Facebook Catalog →
                  </a>
                </div>
              </div>

              {/* 9-STAGE ONBOARDING LIFECYCLE STEPPER */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#334155", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                      9-Stage Onboarding Stepper Status
                    </div>
                    <span style={{ fontSize: 10, fontWeight: 800, background: summaryColor === "green" ? "#dcfce7" : summaryColor === "red" ? "#fef2f2" : "#fff7ed", color: summaryColor === "green" ? "#166534" : summaryColor === "red" ? "#b91c1c" : "#c2410c", padding: "2px 8px", borderRadius: 10, border: `1px solid ${summaryColor === "green" ? "#86efac" : summaryColor === "red" ? "#fca5a5" : "#fdba74"}` }}>
                      {onboardingStepsComplete}/9 STAGES VERIFIED
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "#64748b" }}>
                    Full End-to-End Meta Graph API v25.0 Gateway Lifecycle
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                  <StepItem
                    stepNumber={1}
                    status={onboardingStages[0].status}
                    title="Meta Authorization"
                    subtitle={metaAuthorized ? "Meta accepted the saved authorization" : data?.health.metaAuthorizationDetail || "Connect and verify Meta"}
                  />
                  <StepItem
                    stepNumber={2}
                    status={onboardingStages[1].status}
                    title="Business Portfolio"
                    subtitle={data?.primaryAccount?.businessId ? wabaAccessVerified ? `Portfolio ${data.primaryAccount.businessId} verified` : `Portfolio ${data.primaryAccount.businessId} selected; access not verified` : "Select a Business Portfolio"}
                  />
                  <StepItem
                    stepNumber={3}
                    status={onboardingStages[2].status}
                    title="WABA Created"
                    subtitle={data?.primaryAccount?.wabaId ? `WABA: ${data.primaryAccount.wabaId}` : "Container Provisioned"}
                  />
                  <StepItem
                    stepNumber={4}
                    status={onboardingStages[3].status}
                    title="Phone Verified"
                    subtitle={data?.health.phoneVerificationVerified ? "Meta confirms the phone number is verified" : "Phone verification is not confirmed by Meta"}
                  />
                  <StepItem
                    stepNumber={5}
                    status={onboardingStages[4].status}
                    title="Number Registered"
                    subtitle={data?.health.phoneRegistrationVerified ? "Meta confirms the number is registered" : "Number registration is not confirmed by Meta"}
                  />
                  <StepItem
                    stepNumber={6}
                    status={onboardingStages[5].status}
                    title="API Access"
                    subtitle={wabaAccessVerified ? webhookDeliveryVerified ? "WABA access verified; webhook receiving events" : webhookSubscribed ? "WABA access verified; webhook subscribed, delivery not yet observed" : "WABA access verified; webhook not subscribed" : data?.health.wabaAccessDetail || "Meta access to this WABA is not verified"}
                  />
                  <StepItem
                    stepNumber={7}
                    status={onboardingStages[6].status}
                    title="Whatsapp Account"
                    subtitle={data?.primaryAccount?.name ? `${data.primaryAccount.name} (${data.primaryAccount.currency || "INR"})` : "WABA Profile Synchronized"}
                    onClick={() => setActiveTab("profile")}
                  />
                  <StepItem
                    stepNumber={8}
                    status={onboardingStages[7].status}
                    title="Message Accounts"
                    subtitle={`${data?.health.messagingLimit || "TIER_250"} • ${data?.accounts?.reduce((acc, a) => acc + (a.phoneNumbers?.length || 0), 0) || 1} Channel(s)`}
                    onClick={() => setActiveTab("test")}
                  />
                  <StepItem
                    stepNumber={9}
                    status={onboardingStages[8].status}
                    title="Facebook & Instagram Assets"
                    subtitle={pagesConnected ? `${data?.metaAssets?.instagramAccountsCount || 0} connected Instagram account(s)` : "No connected Facebook Page or Instagram account recorded"}
                    href="/app/meta-account"
                  />
                </div>
              </div>

              {/* STAGES 7, 8, 9 DEEP INTEGRATION QUICK-ACCESS */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
                {/* 7. WhatsApp Account Overview Card */}
                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 16 }}>💼</span>
                      <strong style={{ fontSize: 12.5, color: "#0f172a" }}>7. WhatsApp Business Account</strong>
                      <span style={{ fontSize: 9.5, fontWeight: 800, background: "#dcfce7", color: "#166534", padding: "1px 6px", borderRadius: 4 }}>
                        {data?.primaryAccount?.status || "CONNECTED"}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                      Name: <strong>{data?.primaryAccount?.name || "Official WABA"}</strong> &bull; Currency: <strong>{data?.primaryAccount?.currency || "INR"}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("profile")}
                    style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, color: "#334155", cursor: "pointer" }}
                  >
                    Edit Profile →
                  </button>
                </div>

                {/* 8. Message Accounts & Outbound Channels Card */}
                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 16 }}>💬</span>
                      <strong style={{ fontSize: 12.5, color: "#0f172a" }}>8. Message Accounts &amp; Channels</strong>
                      <span style={{ fontSize: 9.5, fontWeight: 800, background: "#dbeafe", color: "#1e40af", padding: "1px 6px", borderRadius: 4 }}>
                        {data?.health.messagingLimit || "TIER_250"}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                      Active Lines: <strong>{data?.accounts?.reduce((acc, a) => acc + (a.phoneNumbers?.length || 0), 0) || 1}</strong> &bull; Quality: <strong style={{ color: phone?.qualityRating === "GREEN" ? "#16a34a" : "#64748b" }}>{phone?.qualityRating || "GREEN"}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("test")}
                    style={{ background: "#059669", border: 0, borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, color: "#fff", cursor: "pointer" }}
                  >
                    Test Dispatch →
                  </button>
                </div>

                {/* 9. Facebook & Instagram Pages Card */}
                <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 16 }}>🌐</span>
                      <strong style={{ fontSize: 12.5, color: "#0f172a" }}>9. Facebook &amp; Instagram Pages</strong>
                      <span style={{ fontSize: 9.5, fontWeight: 800, background: "#f3e8ff", color: "#6b21a8", padding: "1px 6px", borderRadius: 4 }}>
                        OMNICHANNEL
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                      Pages &amp; Instagram Profiles for Click-to-WhatsApp Ads and unified social inbox.
                    </div>
                  </div>
                  <a
                    href="/app/meta-account"
                    style={{ background: "#1877F2", border: 0, borderRadius: 6, padding: "5px 10px", fontSize: 11, fontWeight: 700, color: "#fff", textDecoration: "none", display: "inline-block" }}
                  >
                    Manage Pages →
                  </a>
                </div>
              </div>

              {/* CONNECTED PHONE NUMBERS & WORKSPACE DEFAULT SWITCHER */}
              <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <h4 style={{ fontFamily: "Sora, sans-serif", fontSize: 15, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                      📱 Connected Phone Numbers &amp; Workspace Active Sender
                    </h4>
                    <p style={{ fontSize: 12, color: "#64748b", margin: "2px 0 0" }}>
                      Select which verified WhatsApp number is the default outbound sender across Live Chat, Campaigns, and Broadcasts.
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 800, background: "#f1f5f9", color: "#475569", padding: "4px 10px", borderRadius: 20 }}>
                      {data?.accounts?.reduce((acc, a) => acc + (a.phoneNumbers?.length || 0), 0) || 1} Phone Number(s) Total
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddPhoneModal(true)}
                      style={{
                        background: "#075e54",
                        color: "#fff",
                        border: 0,
                        borderRadius: 6,
                        padding: "6px 14px",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      ➕ Add Phone Number
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 10 }}>
                  {data?.accounts?.flatMap(a =>
                    a.phoneNumbers.map(p => {
                      const isDefaultNumber = Boolean(p.isDefault || p.phoneNumberId === phone?.phoneNumberId)
                      return (
                        <div
                          key={p.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            background: isDefaultNumber ? "#f0fdf4" : "#f8fafc",
                            border: `1.5px solid ${isDefaultNumber ? "#86efac" : "#e2e8f0"}`,
                            borderRadius: 10,
                            padding: "12px 16px",
                            flexWrap: "wrap",
                            gap: 12,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <div
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 8,
                                background: isDefaultNumber ? "#16a34a" : "#cbd5e1",
                                color: "#fff",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 16,
                              }}
                            >
                              📱
                            </div>
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <strong style={{ fontSize: 14, color: "#0f172a" }}>{p.phoneNumber}</strong>
                                {isDefaultNumber && (
                                  <span style={{ fontSize: 10, fontWeight: 800, background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 10, border: "1px solid #86efac" }}>
                                    ⭐ DEFAULT OUTBOUND SENDER
                                  </span>
                                )}
                                <span style={{ fontSize: 10, fontWeight: 700, color: p.status === "CONNECTED" ? "#16a34a" : "#ca8a04" }}>
                                  ● {p.status}
                                </span>
                              </div>
                              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                                Display: <strong>{p.displayName || "Recruitment Training Academy"}</strong> &bull; WABA: <code>{a.wabaId}</code> &bull; Phone ID: <code>{p.phoneNumberId}</code>
                              </div>
                            </div>
                          </div>

                          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                            {isDefaultNumber ? (
                              <span style={{ fontSize: 12, fontWeight: 800, color: "#166534", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <span>✓</span> Active Sender
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSetDefaultPhone(p.phoneNumberId)}
                                disabled={Boolean(settingDefault)}
                                style={{
                                  background: "#ffffff",
                                  border: "1.5px solid #cbd5e1",
                                  borderRadius: 8,
                                  padding: "6px 14px",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: "#334155",
                                  cursor: settingDefault ? "not-allowed" : "pointer",
                                }}
                              >
                                {settingDefault === p.phoneNumberId ? "Setting…" : "⭐ Set as Workspace Default"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPhoneToDelete({ id: p.id, phoneNumber: p.phoneNumber, displayName: p.displayName })}
                              style={{
                                background: "#fee2e2",
                                color: "#dc2626",
                                border: "1px solid #fca5a5",
                                borderRadius: 8,
                                padding: "6px 10px",
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                              title="Delete phone number from workspace"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: BUSINESS PROFILE */}
          {isConnected && activeTab === "profile" && (
            <form onSubmit={handleSaveProfile} style={{ display: "grid", gap: 16 }}>
              <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: 12 }}>
                <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 15, fontWeight: 800, margin: "0 0 4px", color: "#0f172a" }}>
                  Official WhatsApp Business Profile
                </h3>
                <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
                  What your customers see when they view your profile on WhatsApp. Saved directly to Meta Cloud API.
                </p>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
                <div>
                  <label style={formLabel}>About (Status text, max 139 chars)</label>
                  <input
                    type="text"
                    maxLength={139}
                    value={profileForm.about}
                    onChange={e => setProfileForm({ ...profileForm, about: e.target.value })}
                    placeholder="e.g. Official WhatsApp for Support & Updates"
                    style={formInput}
                  />
                </div>

                <div>
                  <label style={formLabel}>Business Category / Vertical</label>
                  <select
                    value={profileForm.vertical}
                    onChange={e => setProfileForm({ ...profileForm, vertical: e.target.value as Vertical })}
                    style={formInput}
                  >
                    {Object.entries(VERTICALS).map(([key, label]) => (
                      <option key={key} value={key}>{String(label)}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label style={formLabel}>Business Description (Max 512 chars)</label>
                <textarea
                  rows={3}
                  maxLength={512}
                  value={profileForm.description}
                  onChange={e => setProfileForm({ ...profileForm, description: e.target.value })}
                  placeholder="Describe your company, products, or working hours…"
                  style={formInput}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
                <div>
                  <label style={formLabel}>Support Email Address</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={e => setProfileForm({ ...profileForm, email: e.target.value })}
                    placeholder="support@company.com"
                    style={formInput}
                  />
                </div>

                <div>
                  <label style={formLabel}>Physical Business Address</label>
                  <input
                    type="text"
                    value={profileForm.address}
                    onChange={e => setProfileForm({ ...profileForm, address: e.target.value })}
                    placeholder="Corporate office address"
                    style={formInput}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
                <div>
                  <label style={formLabel}>Website URL 1</label>
                  <input
                    type="url"
                    value={profileForm.website1}
                    onChange={e => setProfileForm({ ...profileForm, website1: e.target.value })}
                    placeholder="https://company.com"
                    style={formInput}
                  />
                </div>

                <div>
                  <label style={formLabel}>Website URL 2 (Optional)</label>
                  <input
                    type="url"
                    value={profileForm.website2}
                    onChange={e => setProfileForm({ ...profileForm, website2: e.target.value })}
                    placeholder="https://support.company.com"
                    style={formInput}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
                <button
                  type="submit"
                  disabled={busy}
                  style={{ background: "#16a34a", color: "#fff", border: 0, borderRadius: 8, padding: "10px 20px", fontSize: 13, fontWeight: 800, cursor: busy ? "not-allowed" : "pointer" }}
                >
                  {busy ? "Saving to Meta…" : "Save Profile to Meta"}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: NUMBERS & 2-STEP PIN */}
          {isConnected && activeTab === "pin" && (
            <div style={{ display: "grid", gap: 20 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <div>
                    <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 15, fontWeight: 800, margin: "0 0 4px", color: "#0f172a" }}>
                      Connected Phone Numbers
                    </h3>
                    <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
                      Active phone numbers provisioned on the Meta Cloud API under this workspace.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddPhoneModal(true)}
                    style={{
                      background: "#075e54",
                      color: "#fff",
                      border: 0,
                      borderRadius: 8,
                      padding: "8px 14px",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    ➕ Add Phone Number
                  </button>
                </div>

                <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, overflow: "hidden" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                    <thead style={{ background: "#f8fafc", color: "#64748b" }}>
                      <tr>
                        <th style={{ padding: "10px 14px" }}>Phone Number</th>
                        <th style={{ padding: "10px 14px" }}>Phone Number ID</th>
                        <th style={{ padding: "10px 14px" }}>Display Name</th>
                        <th style={{ padding: "10px 14px" }}>Status</th>
                        <th style={{ padding: "10px 14px" }}>Quality</th>
                        <th style={{ padding: "10px 14px", textAlign: "right" }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.accounts.flatMap(a => a.phoneNumbers).map(p => (
                        <tr key={p.id} style={{ borderTop: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "12px 14px", fontWeight: 700, color: "#0f172a" }}>{p.phoneNumber}</td>
                          <td style={{ padding: "12px 14px" }}><code>{p.phoneNumberId}</code></td>
                          <td style={{ padding: "12px 14px" }}>{p.displayName || "—"}</td>
                          <td style={{ padding: "12px 14px" }}>
                            <span style={{ background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 10, fontSize: 10, fontWeight: 800 }}>
                              {p.status}
                            </span>
                          </td>
                          <td style={{ padding: "12px 14px" }}>{data.health.qualityRating || "GREEN"}</td>
                          <td style={{ padding: "12px 14px", textAlign: "right" }}>
                            <button
                              type="button"
                              onClick={() => setPhoneToDelete({ id: p.id, phoneNumber: p.phoneNumber, displayName: p.displayName })}
                              style={{
                                background: "#fee2e2",
                                color: "#dc2626",
                                border: "1px solid #fca5a5",
                                borderRadius: 6,
                                padding: "4px 10px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                              title="Delete phone number from workspace"
                            >
                              🗑️ Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* TWO-STEP PIN FORM */}
              <form onSubmit={handleUpdatePin} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 18 }}>
                <h4 style={{ fontFamily: "Sora, sans-serif", fontSize: 14, fontWeight: 800, margin: "0 0 4px", color: "#0f172a" }}>
                  Two-Step Verification 6-Digit PIN
                </h4>
                <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px" }}>
                  Meta Cloud API requires a 6-digit PIN to secure the phone number against hijacking.
                </p>

                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    type="password"
                    maxLength={6}
                    value={pinInput}
                    onChange={e => setPinInput(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    style={{ ...formInput, width: 140, letterSpacing: "0.2em", fontSize: 16, textAlign: "center", fontWeight: 800 }}
                  />
                  <button
                    type="submit"
                    disabled={busy || pinInput.length !== 6}
                    style={{ background: "#0f172a", color: "#fff", border: 0, borderRadius: 8, padding: "9px 16px", fontSize: 12, fontWeight: 800, cursor: busy ? "not-allowed" : "pointer" }}
                  >
                    {busy ? "Updating…" : "Update PIN on Meta"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 4: LIVE MESSAGING TEST WITH 24-HOUR RULE GUARD */}
          {isConnected && activeTab === "test" && (
            <form onSubmit={handleSendTestMessage} style={{ display: "grid", gap: 16 }}>
              <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: 12 }}>
                <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 15, fontWeight: 800, margin: "0 0 4px", color: "#0f172a" }}>
                  Live Outbound Test Messenger
                </h3>
                <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
                  Send a live test message from your connected WhatsApp number ({phone?.phoneNumber}) to any recipient to verify connectivity.
                </p>
              </div>

              {/* 24-Hour Rule Guard Mode Switcher */}
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 8 }}>
                  Dispatch Mode & 24-Hour Rule Guard
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => { setTestMode("template"); setWindowExpiredNotice(false); }}
                    style={{
                      flex: 1,
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: testMode === "template" ? "2px solid #16a34a" : "1px solid #cbd5e1",
                      background: testMode === "template" ? "#f0fdf4" : "#fff",
                      color: testMode === "template" ? "#166534" : "#475569",
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div>📋 Approved Template (Safe Re-Engagement)</div>
                    <div style={{ fontSize: 10, fontWeight: 400, color: "#64748b", marginTop: 2 }}>
                      Guaranteed delivery even if 24h customer window is closed
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestMode("text")}
                    style={{
                      flex: 1,
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: testMode === "text" ? "2px solid #2563eb" : "1px solid #cbd5e1",
                      background: testMode === "text" ? "#eff6ff" : "#fff",
                      color: testMode === "text" ? "#1e40af" : "#475569",
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div>💬 Free-Form Text</div>
                    <div style={{ fontSize: 10, fontWeight: 400, color: "#64748b", marginTop: 2 }}>
                      Requires customer to have messaged you within the last 24h
                    </div>
                  </button>
                </div>
              </div>

              {windowExpiredNotice && (
                <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", fontSize: 12, color: "#991b1b" }}>
                  <strong>⚠️ 24-Hour Customer Window Expired:</strong> Meta Cloud API rejected free-form text with code <code>#131047</code>. We have automatically switched you to <strong>Approved Template</strong> dispatch mode to re-open the window safely.
                </div>
              )}

              <div>
                <label style={formLabel}>Recipient WhatsApp Number (with country code)</label>
                <input
                  type="text"
                  required
                  value={testRecipient}
                  onChange={e => setTestRecipient(e.target.value)}
                  placeholder="e.g. +91 98765 43210"
                  style={formInput}
                />
              </div>

              {testMode === "template" ? (
                <>
                  <div>
                    <label style={formLabel}>{availableTemplates.length > 0 ? "Select Approved Meta Template" : "Approved Meta Template Name"}</label>
                    {availableTemplates.length > 0 ? (
                      <select
                        value={selectedTemplateName}
                        onChange={e => setSelectedTemplateName(e.target.value)}
                        style={formInput}
                      >
                        {availableTemplates.map(t => (
                          <option key={t.id || t.name} value={t.name}>
                            {t.name} ({t.language || "en"} - {t.category || "UTILITY"})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div style={{ display: "flex", gap: 8 }}>
                        <input
                          type="text"
                          value={selectedTemplateName}
                          onChange={e => setSelectedTemplateName(e.target.value)}
                          placeholder="Enter the exact name of an approved Meta template"
                          style={formInput}
                        />
                      </div>
                    )}
                    <span style={{ fontSize: 11, color: "#64748b", display: "block", marginTop: 4 }}>
                      {availableTemplates.length > 0
                        ? "Only templates approved by Meta are listed."
                        : "No synced approved templates were found. Enter an exact template name approved for this WhatsApp account; unapproved templates cannot be sent."}
                    </span>
                  </div>

                  {currentTemplateVars.length > 0 ? (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <label style={{ ...formLabel, margin: 0 }}>
                          Template Body Variables ({currentTemplateVars.length} required by Meta)
                        </label>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: "#047857", background: "#d1fae5", padding: "2px 8px", borderRadius: 12 }}>
                          {currentTemplateVars.length} Positional Parameter{currentTemplateVars.length > 1 ? "s" : ""}
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 8 }}>
                        {currentTemplateVars.map((varNum) => (
                          <div key={varNum}>
                            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#475569", display: "block", marginBottom: 4 }}>
                              Variable &#123;&#123;{varNum}&#125;&#125;:
                            </span>
                            <input
                              type="text"
                              value={templateParamsArray[varNum - 1] || ""}
                              onChange={e => {
                                const updated = [...templateParamsArray]
                                updated[varNum - 1] = e.target.value
                                setTemplateParamsArray(updated)
                                setTemplateParamsInput(updated.filter(Boolean).join(", "))
                              }}
                              placeholder={getPlaceholderForVar(varNum, currentTemplateBody)}
                              style={formInput}
                            />
                          </div>
                        ))}
                      </div>

                      {/* Fallback raw comma-separated input for power users */}
                      <details style={{ marginTop: 4, marginBottom: 8 }}>
                        <summary style={{ fontSize: 11, color: "#64748b", cursor: "pointer", fontWeight: 600 }}>
                          Or edit as comma-separated text
                        </summary>
                        <input
                          type="text"
                          value={templateParamsInput}
                          onChange={e => {
                            setTemplateParamsInput(e.target.value)
                            const splitted = e.target.value.split(",").map(s => s.trim())
                            setTemplateParamsArray(splitted)
                          }}
                          placeholder="e.g. Freelancer Swaminathan, RTA Community"
                          style={{ ...formInput, marginTop: 6 }}
                        />
                      </details>
                    </div>
                  ) : (
                    <div>
                      <label style={formLabel}>Template Body Parameters (comma-separated, optional)</label>
                      <input
                        type="text"
                        value={templateParamsInput}
                        onChange={e => {
                          setTemplateParamsInput(e.target.value)
                          const splitted = e.target.value.split(",").map(s => s.trim())
                          setTemplateParamsArray(splitted)
                        }}
                        placeholder="e.g. Swaminathan, ZKCommerce"
                        style={formInput}
                      />
                      <span style={{ fontSize: 11, color: "#64748b", display: "block", marginTop: 4 }}>
                        {currentTemplateBody ? "This template does not contain positional {{1}} variables." : "Replaces variables {{1}}, {{2}} in the template body in order."}
                      </span>
                    </div>
                  )}

                  {/* Live WhatsApp Message Preview Bubble */}
                  <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 10, padding: 12, marginTop: 4 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#1e293b", display: "flex", alignItems: "center", gap: 5 }}>
                        <span>💬</span> Live WhatsApp Message Preview ({currentSelectedTemplate?.language || "en"}):
                      </span>
                      {selectedTemplateName && (
                        <span style={{ fontSize: 10, color: "#64748b", fontFamily: "monospace" }}>
                          {selectedTemplateName}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        background: "#e7fed8",
                        border: "1px solid #bbf7d0",
                        borderRadius: "10px 10px 10px 2px",
                        padding: "10px 14px",
                        fontSize: 12.5,
                        color: "#0f172a",
                        whiteSpace: "pre-wrap",
                        lineHeight: 1.5,
                        boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
                        maxHeight: 160,
                        overflowY: "auto",
                      }}
                    >
                      {currentTemplateBody ? (
                        currentTemplateBody.replace(/\{\{(\d+)\}\}/g, (match: string, num: string) => {
                          const val = templateParamsArray[Number(num) - 1]
                          return val && val.trim() ? val.trim() : match
                        })
                      ) : (
                        <span style={{ color: "#64748b", fontStyle: "italic" }}>
                          {selectedTemplateName
                            ? `Template "${selectedTemplateName}" body will appear here.`
                            : "Select a template above to preview body text."}
                        </span>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label style={formLabel}>Message Text (24h Service Window Only)</label>
                  <textarea
                    rows={3}
                    value={testText}
                    onChange={e => setTestText(e.target.value)}
                    style={formInput}
                  />
                  <span style={{ fontSize: 11, color: "#b45309", display: "block", marginTop: 4 }}>
                    ⚠️ Free-form messages will fail with error #131047 if the recipient has not messaged you in the last 24 hours.
                  </span>
                </div>
              )}

              {testResult && (
                <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: 12, fontSize: 12, color: "#166534" }}>
                  <strong>✓ Meta Message Dispatched:</strong> ID <code>{testResult.messageId}</code> to {testResult.recipient}. Check recipient WhatsApp!
                </div>
              )}

              {testErrorDetail && (
                <div style={{ background: "#fef2f2", border: "1.5px solid #f87171", borderRadius: 10, padding: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 18 }}>⚠️</span>
                      <strong style={{ fontSize: 13, color: "#991b1b" }}>{testErrorDetail.title || "Meta Error Notice"}</strong>
                      {testErrorDetail.code && (
                        <span style={{ fontSize: 10.5, fontWeight: 800, background: "#fee2e2", color: "#991b1b", padding: "1px 6px", borderRadius: 4 }}>
                          Code {testErrorDetail.code}
                        </span>
                      )}
                    </div>
                    <button type="button" onClick={() => setTestErrorDetail(null)} style={{ background: "transparent", border: 0, color: "#991b1b", cursor: "pointer", fontWeight: 800 }}>×</button>
                  </div>
                  <p style={{ margin: "4px 0 8px", fontSize: 12, color: "#7f1d1d", lineHeight: 1.5 }}>
                    {testErrorDetail.message}
                  </p>
                  {testErrorDetail.action && (
                    <div style={{ background: "#fff", border: "1px solid #fecaca", borderRadius: 6, padding: "8px 12px", fontSize: 11.5, color: "#450a0a", marginBottom: 10 }}>
                      <strong>Required Action:</strong> {testErrorDetail.action}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <a
                      href={data?.primaryAccount?.businessId ? `https://business.facebook.com/latest/whatsapp_manager/payment_settings?business_id=${data.primaryAccount.businessId}` : "https://business.facebook.com/latest/whatsapp_manager/payment_settings"}
                      target="_blank"
                      rel="noreferrer"
                      style={{ background: "#dc2626", color: "#fff", textDecoration: "none", padding: "6px 12px", borderRadius: 6, fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <span>💳 Add Card in WhatsApp Manager ↗</span>
                    </a>
                    <a
                      href="/app/meta-account"
                      style={{ background: "#0f172a", color: "#fff", textDecoration: "none", padding: "6px 12px", borderRadius: 6, fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <span>Fix Access &amp; AiSensy Release →</span>
                    </a>
                  </div>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                {!testRecipient ? (
                  <span style={{ fontSize: 11, color: "#dc2626", fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                    <span>⚠️</span> Please enter a recipient WhatsApp number above to enable dispatch.
                  </span>
                ) : (
                  <span style={{ fontSize: 11, color: "#64748b" }}>
                    Ready to dispatch to <strong>{testRecipient}</strong>
                  </span>
                )}

                <button
                  type="submit"
                  disabled={busy || !testRecipient || (testMode === "template" && !selectedTemplateName)}
                  style={{
                    background: (busy || !testRecipient || (testMode === "template" && !selectedTemplateName)) ? "#cbd5e1" : "#25D366",
                    color: (busy || !testRecipient || (testMode === "template" && !selectedTemplateName)) ? "#64748b" : "#052e2b",
                    border: 0,
                    borderRadius: 8,
                    padding: "10px 20px",
                    fontSize: 13,
                    fontWeight: 850,
                    cursor: (busy || !testRecipient || (testMode === "template" && !selectedTemplateName)) ? "not-allowed" : "pointer",
                    boxShadow: (busy || !testRecipient) ? "none" : "0 2px 4px rgba(37, 211, 102, 0.25)",
                  }}
                >
                  {busy ? "Sending…" : testMode === "template" ? "🚀 Dispatch Approved Template" : "💬 Send Free-Form Message"}
                </button>
              </div>
            </form>
          )}

          {/* TAB 5: GREEN TICK & MULTI-NUMBER ROUTING */}
          {isConnected && activeTab === "greentick" && (
            <div style={{ display: "grid", gap: 20 }}>
              {/* OBA HERO BANNER */}
              <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, borderBottom: "1px solid #f1f5f9", paddingBottom: 16, marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>Meta Official Business Account (OBA)</div>
                    <div style={{ fontFamily: "Sora, sans-serif", fontSize: 18, fontWeight: 800, color: "#0f172a", display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                      <span>{phone?.displayName || "Your Business"}</span>
                      {greenTickData?.isOfficialBusinessAccount ? (
                        <span style={{ fontSize: 12, color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "3px 10px", borderRadius: 20, fontWeight: 800, display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <span style={{ fontSize: 14 }}>✓</span> Official Green Tick Verified
                        </span>
                      ) : greenTickData?.applicationStatus === "UNDER_REVIEW" ? (
                        <span style={{ fontSize: 12, color: "#d97706", background: "#fffbeb", border: "1px solid #fde68a", padding: "3px 10px", borderRadius: 20, fontWeight: 800 }}>
                          ⏳ Application Under Review by Meta
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: "#475569", background: "#f8fafc", border: "1px solid #cbd5e1", padding: "3px 10px", borderRadius: 20, fontWeight: 700 }}>
                          Standard WhatsApp Business Account
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", background: "#f8fafc", padding: "6px 12px", borderRadius: 8, border: "1px solid #e2e8f0" }}>
                    Messaging Tier: <strong style={{ color: "#0f172a" }}>{greenTickData?.messagingLimitTier || data?.health?.messagingLimit || "TIER_10K"}</strong>
                  </div>
                </div>

                {/* 4 ELIGIBILITY CRITERIA CARDS */}
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Official Meta Green Tick Eligibility Criteria
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10 }}>
                    {greenTickData?.checklist?.map((c: any) => (
                      <div key={c.id} style={{ background: c.passed ? "#f0fdf4" : "#f8fafc", border: `1px solid ${c.passed ? "#bbf7d0" : "#e2e8f0"}`, borderRadius: 8, padding: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                          <span style={{ color: c.passed ? "#16a34a" : "#94a3b8", fontWeight: 800 }}>{c.passed ? "✓" : "○"}</span>
                          <span style={{ fontSize: 12, fontWeight: 800, color: c.passed ? "#166534" : "#334155" }}>{c.title}</span>
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>{c.description}</div>
                      </div>
                    )) || (
                      <div style={{ color: "#94a3b8", fontSize: 12 }}>Checking eligibility criteria…</div>
                    )}
                  </div>
                </div>

                {/* GREEN TICK APPLICATION FORM */}
                {!greenTickData?.isOfficialBusinessAccount && greenTickData?.applicationStatus !== "UNDER_REVIEW" && (
                  <form onSubmit={handleApplyGreenTick} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 18 }}>
                    <div style={{ fontWeight: 800, fontSize: 14, color: "#0f172a", marginBottom: 6 }}>
                      Apply for Official Business Account (Green Tick)
                    </div>
                    <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px", lineHeight: 1.5 }}>
                      Meta reviews brand notability based on organic news mentions, website presence, and verified business registration.
                    </p>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 12 }}>
                      <div>
                        <label style={formLabel}>Official Brand Website URL *</label>
                        <input
                          type="url"
                          required
                          placeholder="https://example.com"
                          value={obaForm.brandWebsite}
                          onChange={e => setObaForm({ ...obaForm, brandWebsite: e.target.value })}
                          style={formInput}
                        />
                      </div>
                      <div>
                        <label style={formLabel}>Business Registration Number (CIN/GST/PAN) *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. 33AAAAA0000A1Z5"
                          value={obaForm.businessRegistrationNumber}
                          onChange={e => setObaForm({ ...obaForm, businessRegistrationNumber: e.target.value })}
                          style={formInput}
                        />
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 12 }}>
                      <div>
                        <label style={formLabel}>News Article / Press Link 1 *</label>
                        <input
                          type="url"
                          required
                          placeholder="https://thehindu.com/article..."
                          value={obaForm.pressLink1}
                          onChange={e => setObaForm({ ...obaForm, pressLink1: e.target.value })}
                          style={formInput}
                        />
                      </div>
                      <div>
                        <label style={formLabel}>News Article / Press Link 2 *</label>
                        <input
                          type="url"
                          required
                          placeholder="https://economictimes.indiatimes.com/..."
                          value={obaForm.pressLink2}
                          onChange={e => setObaForm({ ...obaForm, pressLink2: e.target.value })}
                          style={formInput}
                        />
                      </div>
                    </div>

                    <div style={{ marginBottom: 14 }}>
                      <label style={formLabel}>Brand Summary &amp; Market Presence</label>
                      <textarea
                        rows={2}
                        required
                        placeholder="Brief overview of your company, products, and customer base for Meta reviewers…"
                        value={obaForm.commercialSummary}
                        onChange={e => setObaForm({ ...obaForm, commercialSummary: e.target.value })}
                        style={formInput}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={obaSubmitting}
                      style={{ background: "#16a34a", color: "#fff", border: 0, borderRadius: 8, padding: "9px 20px", fontSize: 13, fontWeight: 800, cursor: obaSubmitting ? "not-allowed" : "pointer" }}
                    >
                      {obaSubmitting ? "Submitting Application…" : "Submit Green Tick Application →"}
                    </button>
                  </form>
                )}
              </div>

              {/* ENTERPRISE MULTI-NUMBER ROUTING */}
              <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <h4 style={{ fontFamily: "Sora, sans-serif", fontSize: 15, fontWeight: 800, color: "#0f172a", margin: "0 0 4px" }}>
                    Multi-Number Routing &amp; Role Allocation
                  </h4>
                  <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
                    Assign dedicated purposes to each phone number connected under your WhatsApp Business Account.
                  </p>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: "#f8fafc", textAlign: "left", color: "#64748b", borderBottom: "1px solid #e2e8f0" }}>
                        <th style={{ padding: "10px 14px" }}>WhatsApp Number</th>
                        <th style={{ padding: "10px 14px" }}>Display Name</th>
                        <th style={{ padding: "10px 14px" }}>Phone ID</th>
                        <th style={{ padding: "10px 14px" }}>Routing Role</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.accounts.flatMap(acc => acc.phoneNumbers).map(p => (
                        <tr key={p.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "12px 14px", fontWeight: 800, color: "#0f172a" }}>{p.phoneNumber}</td>
                          <td style={{ padding: "12px 14px", color: "#475569" }}>{p.displayName || "Standard"}</td>
                          <td style={{ padding: "12px 14px", color: "#64748b", fontFamily: "monospace" }}>{p.phoneNumberId}</td>
                          <td style={{ padding: "12px 14px" }}>
                            <select
                              defaultValue="GENERAL"
                              onChange={e => handleAssignNumberRole(p.id, e.target.value)}
                              disabled={busy}
                              style={{ border: "1px solid #cbd5e1", borderRadius: 6, padding: "5px 10px", fontSize: 12, background: "#ffffff", color: "#0f172a" }}
                            >
                              <option value="MARKETING_BROADCAST">📣 Marketing Broadcasts</option>
                              <option value="TRANSACTIONAL_OTP">🔐 Transactional OTPs &amp; Alerts</option>
                              <option value="CUSTOMER_SUPPORT">🎧 Customer Support Desk</option>
                              <option value="GENERAL">🌐 General Purpose</option>
                            </select>
                          </td>
                        </tr>
                      )) || (
                        <tr>
                          <td colSpan={4} style={{ padding: 14, textAlign: "center", color: "#94a3b8" }}>No phone numbers loaded.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* TWILIO MULTI-CHANNEL GLOBAL GATEWAY CARD */}
              <div style={{ background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: 12, padding: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 16 }}>🌐</span>
                      <h4 style={{ fontFamily: "Sora, sans-serif", fontSize: 14, fontWeight: 800, color: "#0369a1", margin: 0 }}>
                        Twilio Global Multi-Channel Gateway (Optional Add-on)
                      </h4>
                      <span style={{ fontSize: 11, background: "#e0f2fe", border: "1px solid #7dd3fc", color: "#0284c7", padding: "2px 8px", borderRadius: 12, fontWeight: 700 }}>
                        ₹999/mo Add-on
                      </span>
                    </div>
                    <p style={{ fontSize: 12, color: "#0c4a6e", margin: "6px 0 0", lineHeight: 1.5 }}>
                      Enables secondary high-deliverability SMS and WhatsApp routing fallback when Meta Direct Cloud API encounters international operator restrictions.
                    </p>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: twilioGateway?.enabled ? "#16a34a" : "#64748b" }}>
                    Status: {twilioGateway?.enabled ? "✓ Active (Auto-Failover)" : "Standard Meta Cloud Only"}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: ZERO-DOWNTIME BSP MIGRATION */}
          {isConnected && activeTab === "migration" && (
            <ZeroDowntimeMigrationWizard onMigrationSuccess={refreshAccounts} />
          )}

          {/* TAB 6: AUDIT LOGS & DIAGNOSTICS */}
          {isConnected && activeTab === "logs" && (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f1f5f9", paddingBottom: 12, flexWrap: "wrap", gap: 12 }}>
                <div>
                  <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 15, fontWeight: 800, margin: "0 0 4px", color: "#0f172a" }}>
                    Automated Onboarding Audit Trail &amp; Diagnostics
                  </h3>
                  <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
                    Real-time status changes, webhook delivery events, and Meta Cloud API diagnostics.
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    onClick={loadAuditLogs}
                    disabled={logsLoading}
                    style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
                  >
                    {logsLoading ? "Refreshing…" : "↻ Refresh Logs"}
                  </button>
                  <button
                    type="button"
                    onClick={handleRetryDiagnostics}
                    disabled={retrying || busy}
                    style={{ background: "#0284c7", border: 0, borderRadius: 8, padding: "7px 14px", fontSize: 12, fontWeight: 700, color: "#ffffff", cursor: "pointer" }}
                  >
                    {retrying ? "Running Diagnostics…" : "⚡ Run Self-Healing Diagnostics"}
                  </button>
                </div>
              </div>

              {/* RETRY DIAGNOSTIC RESULTS IF ANY */}
              {retryResult && (
                <div style={{ background: retryResult.fullyResolved ? "#f0fdf4" : "#fffbeb", border: `1px solid ${retryResult.fullyResolved ? "#bbf7d0" : "#fef08a"}`, borderRadius: 10, padding: 14 }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: retryResult.fullyResolved ? "#166534" : "#854d0e", marginBottom: 8 }}>
                    {retryResult.fullyResolved ? "✓ All Diagnostic Checks Passed" : "⚠️ Attention Required in Meta Business Portfolio"}
                  </div>
                  {retryResult.diagnostics && (
                    <div style={{ display: "grid", gap: 6, fontSize: 12 }}>
                      {retryResult.diagnostics.map((d: any, idx: number) => (
                        <div key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                          <span>{d.success ? "✅" : "❌"}</span>
                          <div>
                            <strong>{d.step}:</strong> <span style={{ color: "#475569" }}>{d.detail}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* LOG ENTRIES TABLE / LIST */}
              {logsLoading && auditLogs.length === 0 ? (
                <div style={{ textAlign: "center", padding: "32px 0", color: "#94a3b8", fontSize: 13 }}>
                  Loading onboarding audit trail…
                </div>
              ) : auditLogs.length === 0 ? (
                <div style={{ textAlign: "center", padding: "32px 0", color: "#94a3b8", fontSize: 13, background: "#f8fafc", borderRadius: 10, border: "1px dashed #cbd5e1" }}>
                  No onboarding audit events logged yet. Events will appear here as Meta webhooks and status changes occur.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {auditLogs.map((log: any) => {
                    const isError = log.eventType.includes("ERROR") || log.eventType.includes("FAIL")
                    const isSuccess = log.eventType.includes("SUCCESS") || log.eventType.includes("REGISTERED") || log.eventType.includes("CONNECTED")
                    const badgeBg = isError ? "#fef2f2" : isSuccess ? "#f0fdf4" : "#f0f9ff"
                    const badgeColor = isError ? "#b91c1c" : isSuccess ? "#166534" : "#0369a1"
                    const badgeBorder = isError ? "#fecaca" : isSuccess ? "#bbf7d0" : "#bae6fd"

                    return (
                      <div
                        key={log.id}
                        style={{
                          background: "#ffffff",
                          border: "1px solid #e2e8f0",
                          borderRadius: 8,
                          padding: "12px 16px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: 12,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 260 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                            <span
                              style={{
                                background: badgeBg,
                                color: badgeColor,
                                border: `1px solid ${badgeBorder}`,
                                padding: "2px 8px",
                                borderRadius: 4,
                                fontSize: 10,
                                fontWeight: 800,
                                letterSpacing: "0.03em",
                              }}
                            >
                              {log.eventType}
                            </span>
                            {log.statusTo && (
                              <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                                State: <strong style={{ color: "#334155" }}>{log.statusTo}</strong>
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 13, color: "#1e293b", fontWeight: 500, lineHeight: 1.5 }}>
                            {log.clientMessage}
                          </div>
                          {log.rawError && (
                            <details style={{ marginTop: 6, fontSize: 11, color: "#94a3b8" }}>
                              <summary style={{ cursor: "pointer", color: "#64748b" }}>Raw Diagnostic Error Object</summary>
                              <pre style={{ margin: "4px 0 0", padding: 8, background: "#f8fafc", borderRadius: 4, overflowX: "auto", fontSize: 10, color: "#334155" }}>
                                {JSON.stringify(log.rawError, null, 2)}
                              </pre>
                            </details>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "#94a3b8", whiteSpace: "nowrap" }}>
                          {new Date(log.createdAt).toLocaleString(undefined, {
                            dateStyle: "short",
                            timeStyle: "medium",
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 7: DANGER ZONE & ACCOUNT MANAGEMENT */}
          {isConnected && activeTab === "danger" && (
            <div style={{ display: "grid", gap: 20 }}>
              <div style={{ borderBottom: "1px solid #f1f5f9", paddingBottom: 12 }}>
                <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 15, fontWeight: 800, margin: "0 0 4px", color: "#0f172a" }}>
                  ⚙️ Workspace Accounts &amp; Channel Management
                </h3>
                <p style={{ fontSize: 12, color: "#64748b", margin: 0 }}>
                  Manage WhatsApp Business Accounts connected to this workspace. You can clean up duplicate, stale, or test accounts directly in-app without needing to open Meta Business Suite.
                </p>
              </div>

              {/* LIST OF WABAS IN THIS WORKSPACE */}
              <div>
                <h4 style={{ fontSize: 13, fontWeight: 800, color: "#334155", margin: "0 0 10px" }}>
                  Connected WABA Accounts in this Workspace ({data?.accounts?.length || 0})
                </h4>
                <div style={{ display: "grid", gap: 10 }}>
                  {data?.accounts?.map(acc => {
                    const isPrimary = acc.id === data?.primaryAccount?.id || acc.wabaId === data?.primaryAccount?.wabaId
                    return (
                      <div
                        key={acc.id}
                        style={{
                          background: isPrimary ? "#f0fdf4" : "#ffffff",
                          border: `1.5px solid ${isPrimary ? "#86efac" : "#e2e8f0"}`,
                          borderRadius: 10,
                          padding: 16,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 12,
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 14, color: "#0f172a" }}>{acc.name}</strong>
                            {isPrimary && (
                              <span style={{ fontSize: 10, fontWeight: 800, background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 10, border: "1px solid #86efac" }}>
                                ⭐ PRIMARY WABA
                              </span>
                            )}
                            <span style={{ fontSize: 10, fontWeight: 700, color: acc.status === "CONNECTED" ? "#16a34a" : "#ca8a04" }}>
                              ● {acc.status}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                            WABA ID: <code>{acc.wabaId}</code> &bull; Phone Numbers ({acc.phoneNumbers?.length || 0}):{" "}
                            {acc.phoneNumbers?.map(p => `${p.phoneNumber} (${p.displayName || "Default"})`).join(", ") || "None"}
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <button
                            type="button"
                            onClick={() => setWabaToDelete({ id: acc.id, wabaId: acc.wabaId, name: acc.name })}
                            style={{
                              background: "#fee2e2",
                              color: "#991b1b",
                              border: "1px solid #fecaca",
                              borderRadius: 8,
                              padding: "7px 14px",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                            }}
                          >
                            🗑️ Delete Account from Workspace
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* DISCONNECT BOX */}
              <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: 20 }}>
                <h4 style={{ fontSize: 14, fontWeight: 800, color: "#991b1b", margin: "0 0 6px" }}>
                  Disconnect All WhatsApp Routing
                </h4>
                <p style={{ fontSize: 12, color: "#7f1d1d", margin: "0 0 16px", lineHeight: 1.6 }}>
                  Disconnecting parks the WhatsApp connection. Your historic conversations, contact tags, campaigns, templates, and analytics will remain securely preserved in your workspace.
                </p>
                <button
                  type="button"
                  onClick={() => setShowDisconnectModal(true)}
                  style={{ background: "#dc2626", color: "#fff", border: 0, borderRadius: 8, padding: "9px 18px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                >
                  Disconnect WABA from Workspace
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* PRE-FLIGHT READINESS MODAL - WIDE RESPONSIVE REDESIGN WITH FIXED HEADER & FOOTER */}
      {showPreflight && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPreflight(false)
          }}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15,23,42,0.8)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "20px 16px",
            boxSizing: "border-box",
            overflowY: "auto",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: 16,
              maxWidth: 960,
              width: "100%",
              maxHeight: "calc(100vh - 40px)",
              height: "auto",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 25px 60px -15px rgba(15,23,42,0.45), 0 0 0 1px rgba(15,23,42,0.1)",
              overflow: "hidden",
              position: "relative",
              margin: "auto",
            }}
          >
            {/* PINNED TOP HEADER */}
            <div
              style={{
                padding: "16px 24px",
                borderBottom: "1.5px solid #e2e8f0",
                background: "#ffffff",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexShrink: 0,
                zIndex: 2,
              }}
            >
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 18, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                    📋 WhatsApp Onboarding Readiness Check
                  </h3>
                  <span style={{ fontSize: 11, fontWeight: 700, background: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0", padding: "2px 8px", borderRadius: 12 }}>
                    Pre-Flight Verification
                  </span>
                </div>
                <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#64748b" }}>
                  {readiness?.embeddedSignupReady
                    ? "Check your business details and portfolio access before opening the configured WhatsApp Embedded Signup dialog."
                    : "Embedded Signup is not configured here. Continuing will connect an existing WABA using WhatsApp-only permissions; new WABA creation is unavailable."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreflight(false)}
                aria-label="Close"
                title="Close Window (Esc)"
                style={{
                  background: "#f1f5f9",
                  border: "1.5px solid #cbd5e1",
                  color: "#334155",
                  borderRadius: 8,
                  padding: "6px 12px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  flexShrink: 0,
                  marginLeft: 12,
                }}
              >
                <span>Close</span>
                <span style={{ fontSize: 15, fontWeight: 900 }}>✕</span>
              </button>
            </div>

            {/* SCROLLABLE BODY */}
            <div
              style={{
                flex: "1 1 auto",
                minHeight: 0,
                overflowY: "auto",
                padding: "20px 24px",
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              {/* MOBILE COEXISTENCE & NUMBER MIGRATION NOTICE */}
              <div style={{ background: "#f0f9ff", border: "1.5px solid #7dd3fc", borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 18 }}>📱</span>
                  <strong style={{ fontSize: 13.5, color: "#0369a1" }}>
                    Migrating a number currently on WhatsApp or WhatsApp Business mobile app?
                  </strong>
                </div>
                <p style={{ margin: "0 0 10px", fontSize: 12, color: "#334155", lineHeight: 1.5 }}>
                  Do not delete the mobile account automatically. First check whether Meta supports Business App Coexistence for this customer. If the number belongs to another WABA or BSP, use the migration path; only use Meta-directed deregistration as a last resort with the owner&apos;s approval.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                  <div style={{ background: "#ffffff", padding: "10px 12px", borderRadius: 8, border: "1px solid #bae6fd" }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0284c7", marginBottom: 3 }}>STEP 1: IDENTIFY NUMBER OWNERSHIP</div>
                    <div style={{ fontSize: 11.5, color: "#334155", lineHeight: 1.4 }}>
                      Choose <strong>Coexistence</strong> for Business App, <strong>Migration</strong> for another WABA/BSP, or <strong>New number</strong>. Do not delete the app account as a default action.
                    </div>
                  </div>
                  <div style={{ background: "#ffffff", padding: "10px 12px", borderRadius: 8, border: "1px solid #bae6fd" }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0284c7", marginBottom: 3 }}>STEP 2: GET OWNER AUTHORIZATION</div>
                    <div style={{ fontSize: 11.5, color: "#334155", lineHeight: 1.4 }}>
                      Confirm the customer owns the Business Portfolio/WABA and approves any provider cutover. Previous-provider access is not removed automatically.
                    </div>
                  </div>
                  <div style={{ background: "#ffffff", padding: "10px 12px", borderRadius: 8, border: "1px solid #bae6fd" }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0284c7", marginBottom: 3 }}>STEP 3: COMPLETE META VERIFICATION</div>
                    <div style={{ fontSize: 11.5, color: "#334155", lineHeight: 1.4 }}>
                      For a new or migrated Cloud API number, Meta may require SMS or voice verification and the two-step PIN. This is separate from a WhatsApp login OTP.
                    </div>
                  </div>
                </div>
              </div>

              {/* READINESS CHECKLIST (2-COLUMN GRID) */}
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 10 }}>
                  Pre-Flight Requirements Checklist
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(350px, 1fr))", gap: 12 }}>
                  {readiness?.preflightChecklist?.map((item: any) => (
                    <div
                      key={item.id}
                      style={{
                        display: "flex",
                        gap: 12,
                        alignItems: "flex-start",
                        background: "#f8fafc",
                        padding: "12px 14px",
                        borderRadius: 10,
                        border: "1px solid #e2e8f0",
                      }}
                    >
                      <span
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: item.passed ? "#dcfce7" : "#fef9c3",
                          color: item.passed ? "#15803d" : "#a16207",
                          border: `1.5px solid ${item.passed ? "#86efac" : "#fde047"}`,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 12,
                          fontWeight: 900,
                          flexShrink: 0,
                          marginTop: 1,
                        }}
                      >
                        {item.passed ? "✓" : "!"}
                      </span>
                      <div style={{ flex: 1 }}>
                        <strong style={{ display: "block", fontSize: 13, color: "#0f172a", marginBottom: 2 }}>
                          {item.title}
                        </strong>
                        <span style={{ fontSize: 11.5, color: "#64748b", lineHeight: 1.45 }}>
                          {item.description}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* TRANSPORT MODE STATUS */}
              <div
                style={{
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  borderRadius: 8,
                  padding: "10px 14px",
                  fontSize: 11.5,
                  color: "#1e40af",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 16 }}>🔒</span>
                <span>
                  <strong>Transport Mode:</strong>{" "}
                  {typeof window !== "undefined" && window.location.protocol === "https:"
                    ? "HTTPS Active (Native Meta Embedded SDK)"
                    : "HTTP Localhost (Automated Meta OAuth Dialog Popup enabled)"}
                </span>
              </div>
            </div>

            {/* PINNED BOTTOM FOOTER */}
            <div
              style={{
                padding: "14px 24px",
                borderTop: "1px solid #e2e8f0",
                background: "#f8fafc",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexShrink: 0,
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ fontSize: 12, color: "#64748b", display: "flex", alignItems: "center", gap: 6 }}>
                <span>💡</span>
                <span>Local HTTP can authorize an existing WABA. New-business Embedded Signup requires HTTPS and a real WhatsApp configuration ID.</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setShowPreflight(false)}
                  style={{
                    background: "#ffffff",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 8,
                    padding: "9px 18px",
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#334155",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={launchMetaEmbeddedSignup}
                  style={{
                    background: "#16a34a",
                    border: "1px solid #15803d",
                    borderRadius: 8,
                    padding: "9px 22px",
                    fontSize: 13,
                    fontWeight: 800,
                    color: "#ffffff",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(22, 163, 74, 0.3)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <span>🚀</span>
                  <span>{readiness?.embeddedSignupReady ? "Continue to Embedded Signup →" : "Connect an existing WABA →"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD ADDITIONAL PHONE NUMBER MODAL */}
      {showAddPhoneModal && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15,23,42,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
          <div style={{ background: "#ffffff", borderRadius: 16, maxWidth: 560, width: "100%", padding: 24, boxShadow: "0 20px 40px rgba(0,0,0,0.25)", maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 22 }}>📱</span>
                <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 17, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                  Add &amp; Provision Phone Number
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddPhoneModal(false)}
                style={{ background: "transparent", border: 0, color: "#64748b", fontSize: 20, cursor: "pointer" }}
              >
                ✕
              </button>
            </div>
            <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 16px", lineHeight: 1.5 }}>
              Attach a new phone number to your active WhatsApp Business Account <strong>{data?.primaryAccount?.name}</strong> (<code>{data?.primaryAccount?.wabaId}</code>) without leaving the app.
            </p>

            {/* TAB SELECTOR */}
            <div style={{ display: "flex", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 3, marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => setAddPhoneTab("direct")}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 6,
                  border: 0,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: addPhoneTab === "direct" ? "#ffffff" : "transparent",
                  color: addPhoneTab === "direct" ? "#0f172a" : "#64748b",
                  boxShadow: addPhoneTab === "direct" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
                }}
              >
                ⚡ In-App Registration
              </button>
              <button
                type="button"
                onClick={() => setAddPhoneTab("embedded")}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 6,
                  border: 0,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: addPhoneTab === "embedded" ? "#ffffff" : "transparent",
                  color: addPhoneTab === "embedded" ? "#0f172a" : "#64748b",
                  boxShadow: addPhoneTab === "embedded" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
                }}
              >
                🌐 Meta Embedded Signup
              </button>
              <button
                type="button"
                onClick={() => setAddPhoneTab("meta")}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 6,
                  border: 0,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  background: addPhoneTab === "meta" ? "#ffffff" : "transparent",
                  color: addPhoneTab === "meta" ? "#0f172a" : "#64748b",
                  boxShadow: addPhoneTab === "meta" ? "0 1px 3px rgba(0,0,0,0.1)" : "none",
                }}
              >
                ↗️ Meta WhatsApp Manager
              </button>
            </div>

            {/* TAB 1: IN-APP DIRECT REGISTRATION */}
            {addPhoneTab === "direct" && (
              <form onSubmit={handleDirectAddPhone} style={{ display: "grid", gap: 14 }}>
                {data?.accounts && data.accounts.length > 1 && (
                  <div>
                    <label style={formLabel}>Target WhatsApp Account (WABA)</label>
                    <select
                      value={directPhoneForm.wabaId || data.primaryAccount?.wabaId || ""}
                      onChange={e => setDirectPhoneForm({ ...directPhoneForm, wabaId: e.target.value })}
                      style={formInput}
                    >
                      {data.accounts.map(acc => (
                        <option key={acc.id} value={acc.wabaId}>
                          {acc.name} ({acc.wabaId})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "100px 1fr", gap: 10 }}>
                  <div>
                    <label style={formLabel}>Country Code</label>
                    <input
                      type="text"
                      value={directPhoneForm.countryCode}
                      onChange={e => setDirectPhoneForm({ ...directPhoneForm, countryCode: e.target.value.replace(/\D/g, "") })}
                      placeholder="91"
                      style={formInput}
                    />
                  </div>
                  <div>
                    <label style={formLabel}>Phone Number *</label>
                    <input
                      type="text"
                      required
                      value={directPhoneForm.phoneNumber}
                      onChange={e => setDirectPhoneForm({ ...directPhoneForm, phoneNumber: e.target.value })}
                      placeholder="e.g. 7824055618 or 7358012119"
                      style={formInput}
                    />
                  </div>
                </div>

                <div>
                  <label style={formLabel}>Display Name (Verified WhatsApp Name) *</label>
                  <input
                    type="text"
                    required
                    value={directPhoneForm.displayName}
                    onChange={e => setDirectPhoneForm({ ...directPhoneForm, displayName: e.target.value })}
                    placeholder="e.g. ZKWAConnect Sales or Sai Mangala Care"
                    style={formInput}
                  />
                  <span style={{ fontSize: 10, color: "#64748b", marginTop: 2, display: "block" }}>
                    Must follow Meta Display Name Guidelines (represents your verified business name).
                  </span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 10 }}>
                  <div>
                    <label style={formLabel}>6-Digit PIN *</label>
                    <input
                      type="password"
                      maxLength={6}
                      required
                      value={directPhoneForm.pin}
                      onChange={e => setDirectPhoneForm({ ...directPhoneForm, pin: e.target.value.replace(/\D/g, "") })}
                      placeholder="123456"
                      style={{ ...formInput, textAlign: "center", letterSpacing: "0.2em", fontWeight: 800 }}
                    />
                  </div>
                  <div>
                    <label style={formLabel}>Meta Phone ID (Optional if known)</label>
                    <input
                      type="text"
                      value={directPhoneForm.phoneNumberId}
                      onChange={e => setDirectPhoneForm({ ...directPhoneForm, phoneNumberId: e.target.value })}
                      placeholder="Auto-provisioned on Meta if empty"
                      style={formInput}
                    />
                  </div>
                </div>

                <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 12px", fontSize: 11, color: "#475569", lineHeight: 1.5 }}>
                  💡 <strong>Direct Cloud API Binding:</strong> This sends a registration command straight to Meta Cloud API and provisions the channel inside ZKWAConnect immediately.
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
                  <button
                    type="button"
                    onClick={() => setShowAddPhoneModal(false)}
                    style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={addingPhone}
                    style={{
                      background: "#16a34a",
                      color: "#fff",
                      border: 0,
                      borderRadius: 8,
                      padding: "8px 18px",
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: addingPhone ? "not-allowed" : "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    {addingPhone ? "Registering on Meta…" : "🚀 Register & Connect Number"}
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: GUIDED META EMBEDDED SIGNUP */}
            {addPhoneTab === "embedded" && (
              <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 10, padding: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#166534", marginBottom: 6 }}>
                  Guided Meta Embedded Signup Dialog
                </div>
                <p style={{ fontSize: 12, color: "#334155", margin: "0 0 14px", lineHeight: 1.5 }}>
                  Launch official Meta dialog, enter your new phone number, and verify with SMS/Voice OTP. It will automatically attach to this workspace upon completion.
                </p>
                <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "8px 12px", marginBottom: 16, fontSize: 11, color: "#1e40af", display: "flex", alignItems: "center", gap: 6 }}>
              <span>🔒</span>
              <span>
                <strong>Transport Mode:</strong> {typeof window !== "undefined" && window.location.protocol === "https:" ? "HTTPS Active (Native Meta Embedded SDK)" : "HTTP Localhost (Automated Meta OAuth Dialog Popup enabled)"}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setShowAddPhoneModal(false)}
                    style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddPhoneModal(false)
                      launchMetaEmbeddedSignup()
                    }}
                    style={{
                      background: "#16a34a",
                      color: "#fff",
                      border: 0,
                      borderRadius: 8,
                      padding: "8px 18px",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    ⚡ Launch Meta Dialog →
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: META WHATSAPP MANAGER */}
            {addPhoneTab === "meta" && (
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a", marginBottom: 6 }}>
                  Meta WhatsApp Manager &amp; Sync
                </div>
                <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px", lineHeight: 1.5 }}>
                  If you already added or migrated a phone number in Meta Business Suite, open WhatsApp Manager directly or click Sync to fetch all active numbers.
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <a
                    href={`https://business.facebook.com/latest/whatsapp_manager/phone_numbers?business_id=${data?.primaryAccount?.businessId || "246511357935583"}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                      color: "#2563eb",
                      textDecoration: "none",
                      borderRadius: 8,
                      padding: "8px 14px",
                      fontSize: 12,
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    Open Meta WhatsApp Manager ↗
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      refreshAccounts()
                      setShowAddPhoneModal(false)
                    }}
                    style={{
                      background: "#0f172a",
                      color: "#fff",
                      border: 0,
                      borderRadius: 8,
                      padding: "8px 16px",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    ↻ Sync Numbers into Workspace
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DISCONNECT CONFIRMATION MODAL */}
      {showDisconnectModal && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15,23,42,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
          <div style={{ background: "#ffffff", borderRadius: 14, maxWidth: 440, width: "100%", padding: 24, boxShadow: "0 20px 40px rgba(0,0,0,0.2)", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 17, fontWeight: 800, color: "#991b1b", margin: "0 0 8px" }}>
              Disconnect WhatsApp Account?
            </h3>
            <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px", lineHeight: 1.6 }}>
              Your campaigns, conversation history, templates, and analytics will be preserved. Outbound messaging will pause until you reconnect.
            </p>
            <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "8px 12px", marginBottom: 16, fontSize: 11, color: "#1e40af", display: "flex", alignItems: "center", gap: 6 }}>
              <span>🔒</span>
              <span>
                <strong>Transport Mode:</strong> {typeof window !== "undefined" && window.location.protocol === "https:" ? "HTTPS Active (Native Meta Embedded SDK)" : "HTTP Localhost (Automated Meta OAuth Dialog Popup enabled)"}
              </span>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowDisconnectModal(false)}
                style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                style={{ background: "#dc2626", border: 0, borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 800, color: "#ffffff", cursor: "pointer" }}
              >
                Confirm Disconnect
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WHITE-GLOVE ONBOARDING ASSISTANCE MODAL */}
      {showSupportModal && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15,23,42,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
          <div style={{ background: "#ffffff", borderRadius: 14, maxWidth: 480, width: "100%", padding: 24, boxShadow: "0 20px 40px rgba(0,0,0,0.2)", maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 17, fontWeight: 800, color: "#0f172a", margin: 0 }}>
                🤝 Request Assisted Setup Support
              </h3>
              <button
                type="button"
                onClick={() => setShowSupportModal(false)}
                style={{ background: "transparent", border: 0, color: "#64748b", fontSize: 18, cursor: "pointer" }}
              >
                ✕
              </button>
            </div>
            <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px", lineHeight: 1.5 }}>
              Need help connecting your Meta Business Portfolio or registering your WhatsApp number? Our Super Admin engineers will review your account diagnostics and complete the setup.
            </p>

            <form onSubmit={handleSubmitSupportTicket} style={{ display: "grid", gap: 12 }}>
              <div>
                <label style={formLabel}>Subject</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Assistance verifying phone OTP or WABA ID setup"
                  value={ticketForm.subject}
                  onChange={e => setTicketForm({ ...ticketForm, subject: e.target.value })}
                  style={formInput}
                />
              </div>

              <div>
                <label style={formLabel}>Priority</label>
                <select
                  value={ticketForm.priority}
                  onChange={e => setTicketForm({ ...ticketForm, priority: e.target.value as any })}
                  style={formInput}
                >
                  <option value="NORMAL">Normal Priority</option>
                  <option value="HIGH">High Priority (Within 2 Hours)</option>
                  <option value="URGENT">Urgent Escalation (Immediate)</option>
                </select>
              </div>

              <div>
                <label style={formLabel}>Describe What Happened</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Tell us what step failed or what error appeared during Facebook login…"
                  value={ticketForm.description}
                  onChange={e => setTicketForm({ ...ticketForm, description: e.target.value })}
                  style={formInput}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowSupportModal(false)}
                  style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={ticketSubmitting}
                  style={{ background: "#2563eb", border: 0, borderRadius: 8, padding: "8px 18px", fontSize: 12, fontWeight: 800, color: "#ffffff", cursor: ticketSubmitting ? "not-allowed" : "pointer" }}
                >
                  {ticketSubmitting ? "Submitting Request…" : "Submit Support Request →"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE PHONE NUMBER CONFIRMATION MODAL */}
      {phoneToDelete && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15,23,42,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 110, padding: 20 }}>
          <div style={{ background: "#ffffff", borderRadius: 14, maxWidth: 440, width: "100%", padding: 24, boxShadow: "0 20px 40px rgba(0,0,0,0.25)", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 16, fontWeight: 800, color: "#991b1b", margin: "0 0 8px" }}>
              🗑️ Delete Phone Number from Workspace?
            </h3>
            <p style={{ fontSize: 13, color: "#475569", margin: "0 0 12px", lineHeight: 1.5 }}>
              Are you sure you want to delete phone number <strong>{phoneToDelete.phoneNumber}</strong> ({phoneToDelete.displayName || "Default"}) from this workspace?
            </p>
            <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 10, fontSize: 11, color: "#7f1d1d", marginBottom: 16 }}>
              ⚠️ This will remove the phone routing channel from ZKWAConnect. It does <strong>not</strong> alter your Meta Business Suite configuration.
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setPhoneToDelete(null)}
                style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeletePhone}
                disabled={deletingPhone}
                style={{ background: "#dc2626", border: 0, borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 800, color: "#ffffff", cursor: deletingPhone ? "not-allowed" : "pointer" }}
              >
                {deletingPhone ? "Deleting…" : "Confirm Delete Number"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE WABA ACCOUNT CONFIRMATION MODAL */}
      {wabaToDelete && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15,23,42,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 110, padding: 20 }}>
          <div style={{ background: "#ffffff", borderRadius: 14, maxWidth: 460, width: "100%", padding: 24, boxShadow: "0 20px 40px rgba(0,0,0,0.25)", maxHeight: "90vh", overflowY: "auto" }}>
            <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 16, fontWeight: 800, color: "#991b1b", margin: "0 0 8px" }}>
              🗑️ Delete WhatsApp Account from Workspace?
            </h3>
            <p style={{ fontSize: 13, color: "#475569", margin: "0 0 12px", lineHeight: 1.5 }}>
              Are you sure you want to remove account <strong>{wabaToDelete.name}</strong> (<code>{wabaToDelete.wabaId}</code>) from this workspace?
            </p>
            <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 10, fontSize: 11, color: "#7f1d1d", marginBottom: 16 }}>
              ⚠️ This removes the duplicate or stale account record and its associated phone channels from this tenant workspace. This action does <strong>not</strong> delete the account from Meta Business Suite.
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button
                type="button"
                onClick={() => setWabaToDelete(null)}
                style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 700, color: "#334155", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteWaba}
                disabled={deletingWaba}
                style={{ background: "#dc2626", border: 0, borderRadius: 8, padding: "8px 16px", fontSize: 12, fontWeight: 800, color: "#ffffff", cursor: deletingWaba ? "not-allowed" : "pointer" }}
              >
                {deletingWaba ? "Deleting…" : "Confirm Delete Account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DEVELOPER APP & PERMISSIONS INSPECTOR MODAL */}
      {showPermissionsInspector && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(15,23,42,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20 }}>
          <div style={{ background: "#ffffff", borderRadius: 16, maxWidth: 680, width: "100%", maxHeight: "90vh", display: "flex", flexDirection: "column", boxShadow: "0 25px 50px rgba(0,0,0,0.25)", overflow: "hidden" }}>
            {/* MODAL HEADER */}
            <div style={{ padding: "18px 24px", background: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)", color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 24 }}>🛡️</span>
                <div>
                  <h3 style={{ fontFamily: "Sora, sans-serif", fontSize: 17, fontWeight: 800, margin: 0 }}>
                    Developer App &amp; Permissions Inspector
                  </h3>
                  <div style={{ fontSize: 12, opacity: 0.95, marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ background: "rgba(255,255,255,0.18)", padding: "3px 8px", borderRadius: 6 }}>
                      📱 <strong>App Name:</strong> {permissionsData?.appName || "rtawaba-zkwaconnect"} (ID: <code>{permissionsData?.appId || "1710743377107186"}</code>)
                    </span>
                    <span style={{ background: "rgba(255,255,255,0.18)", padding: "3px 8px", borderRadius: 6 }}>
                      🏢 <strong>Partner Portfolio:</strong> {permissionsData?.businessName || "Zkandhavel Infotech Private Limited"} (ID: <code>{permissionsData?.businessId || "246511357935583"}</code>)
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPermissionsInspector(false)}
                title="Close Inspector (Esc)"
                style={{ background: "rgba(255,255,255,0.2)", border: 0, color: "#fff", borderRadius: 8, padding: "6px 12px", display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13, fontWeight: 800 }}
              >
                <span>Close</span>
                <span style={{ fontSize: 15 }}>✕</span>
              </button>
            </div>

            {/* MODAL TABS */}
            <div style={{ display: "flex", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", padding: "0 18px" }}>
              <TabButton active={inspectorTab === "permissions"} onClick={() => setInspectorTab("permissions")} label="🔑 App Review & Permissions" />
              <TabButton active={inspectorTab === "api_test"} onClick={() => setInspectorTab("api_test")} label="⚡ Live Graph API Handshake" />
              <TabButton active={inspectorTab === "roles"} onClick={() => setInspectorTab("roles")} label="👥 Sandbox Roles & Whitelist" />
            </div>

            {/* MODAL BODY */}
            <div style={{ padding: 20, overflowY: "auto", flex: 1 }}>
              {permissionsLoading ? (
                <div style={{ textAlign: "center", padding: "40px 20px", color: "#64748b" }}>
                  <div style={{ fontSize: 24, marginBottom: 8 }}>🔄</div>
                  <div>Inspecting live Meta Graph API permissions and app configuration…</div>
                </div>
              ) : (
                <>
                  {/* TAB 1: PERMISSIONS & APP REVIEW */}
                  {inspectorTab === "permissions" && (
                    <div style={{ display: "grid", gap: 16 }}>
                      {/* ACCESS TIER BADGE */}
                      <div style={{
                        background: permissionsData?.allAdvancedGranted ? "#f0fdf4" : "#fffbeb",
                        border: `1.5px solid ${permissionsData?.allAdvancedGranted ? "#86efac" : "#fcd34d"}`,
                        borderRadius: 10,
                        padding: 14,
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 12
                      }}>
                        <span style={{ fontSize: 20 }}>{permissionsData?.allAdvancedGranted ? "✅" : "⚠️"}</span>
                        <div>
                          <strong style={{ fontSize: 13, color: permissionsData?.allAdvancedGranted ? "#166534" : "#92400e" }}>
                            {permissionsData?.allAdvancedGranted
                              ? "Full Production Advanced Access Active"
                              : "Standard Access Active (App Review Required for General Public Onboarding)"}
                          </strong>
                          <p style={{ margin: "4px 0 0", fontSize: 11, color: "#475569", lineHeight: 1.5 }}>
                            {permissionsData?.allAdvancedGranted
                              ? "Any client or business can onboard their number without needing manual developer/tester role registration."
                              : "Currently in Standard Access. External clients must be added under the 'Sandbox Roles' tab to send/receive live WhatsApp messages until Advanced Access is approved."}
                          </p>
                        </div>
                      </div>

                      {/* PERMISSIONS TABLE */}
                      <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                          <thead style={{ background: "#f8fafc", color: "#64748b" }}>
                            <tr>
                              <th style={{ padding: "10px 14px" }}>Permission</th>
                              <th style={{ padding: "10px 14px" }}>Access Tier</th>
                              <th style={{ padding: "10px 14px", textAlign: "right" }}>App Review Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {permissionsData?.requiredPermissions?.map((p: any) => (
                              <tr key={p.permission} style={{ borderTop: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "12px 14px" }}>
                                  <strong style={{ color: "#0f172a", display: "block" }}><code>{p.permission}</code></strong>
                                  <span style={{ fontSize: 11, color: "#64748b" }}>{p.description}</span>
                                </td>
                                <td style={{ padding: "12px 14px" }}>
                                  <span style={{
                                    background: p.isAdvancedAccess ? "#dcfce7" : "#fef3c7",
                                    color: p.isAdvancedAccess ? "#166534" : "#92400e",
                                    padding: "3px 8px",
                                    borderRadius: 12,
                                    fontSize: 10,
                                    fontWeight: 800,
                                    textTransform: "uppercase"
                                  }}>
                                    {p.currentTier || "standard_access"}
                                  </span>
                                </td>
                                <td style={{ padding: "12px 14px", textAlign: "right" }}>
                                  <a
                                    href={p.directSubmissionUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{
                                      display: "inline-block",
                                      background: p.isAdvancedAccess ? "#f1f5f9" : "#4f46e5",
                                      color: p.isAdvancedAccess ? "#475569" : "#ffffff",
                                      textDecoration: "none",
                                      padding: "5px 10px",
                                      borderRadius: 6,
                                      fontSize: 11,
                                      fontWeight: 700
                                    }}
                                  >
                                    {p.isAdvancedAccess ? "View Details ↗" : "Request Advanced Access ↗"}
                                  </a>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* QUICK LINKS */}
                      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11 }}>
                        <a href={permissionsData?.links?.appReviewDashboard} target="_blank" rel="noreferrer" style={{ color: "#4f46e5", fontWeight: 700, textDecoration: "none" }}>
                          📋 Meta App Review Dashboard ↗
                        </a>
                        <span style={{ color: "#cbd5e1" }}>•</span>
                        <a href={permissionsData?.links?.permissionsAndFeatures} target="_blank" rel="noreferrer" style={{ color: "#4f46e5", fontWeight: 700, textDecoration: "none" }}>
                          🔑 Permissions &amp; Features Page ↗
                        </a>
                        <span style={{ color: "#cbd5e1" }}>•</span>
                        <a href={permissionsData?.links?.appDashboard} target="_blank" rel="noreferrer" style={{ color: "#4f46e5", fontWeight: 700, textDecoration: "none" }}>
                          ⚙️ Meta App Dashboard ↗
                        </a>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: LIVE GRAPH API HANDSHAKE */}
                  {inspectorTab === "api_test" && (
                    <div style={{ display: "grid", gap: 16 }}>
                      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16 }}>
                        <h4 style={{ fontSize: 13, fontWeight: 800, color: "#0f172a", margin: "0 0 6px" }}>
                          Live Meta Cloud API Connectivity Test
                        </h4>
                        <p style={{ fontSize: 12, color: "#64748b", margin: "0 0 14px", lineHeight: 1.5 }}>
                          Tests bidirectional Graph API communication directly with Meta servers using your App credentials (<code>{permissionsData?.appId}</code>).
                        </p>
                        <button
                          type="button"
                          onClick={handleRunApiTest}
                          disabled={apiTesting}
                          style={{
                            background: "#4f46e5",
                            color: "#fff",
                            border: 0,
                            borderRadius: 8,
                            padding: "9px 18px",
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: apiTesting ? "not-allowed" : "pointer",
                          }}
                        >
                          {apiTesting ? "Testing Graph API Handshake…" : "⚡ Run Live Graph API Diagnostic Handshake"}
                        </button>
                      </div>

                      {apiTestResult && (
                        <div style={{
                          background: apiTestResult.ok ? "#f0fdf4" : "#fef2f2",
                          border: `1.5px solid ${apiTestResult.ok ? "#86efac" : "#fecaca"}`,
                          borderRadius: 10,
                          padding: 14
                        }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                            <span>{apiTestResult.ok ? "✅" : "❌"}</span>
                            <strong style={{ fontSize: 13, color: apiTestResult.ok ? "#166534" : "#991b1b" }}>
                              {apiTestResult.message || apiTestResult.error}
                            </strong>
                          </div>
                          {apiTestResult.app && (
                            <pre style={{ margin: "8px 0 0", background: "#fff", padding: 10, borderRadius: 6, fontSize: 11, color: "#334155", overflowX: "auto" }}>
                              {JSON.stringify(apiTestResult.app, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: ROLES & WHITELIST */}
                  {inspectorTab === "roles" && (
                    <div style={{ display: "grid", gap: 16 }}>
                      <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: 14 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: "#1e40af", marginBottom: 4 }}>
                          ℹ️ Why Add Roles? (Meta Standard Access Rule)
                        </div>
                        <p style={{ fontSize: 11, color: "#1e3a8a", margin: 0, lineHeight: 1.5 }}>
                          Until Meta approves Advanced Access, only accounts added to the Developer App (as Tester, Developer, or Admin) can send/receive live WhatsApp messages. Add client Facebook IDs here to enable testing immediately.
                        </p>
                      </div>

                      {/* ROLE GRANTER FORM */}
                      <form onSubmit={handleGrantRole} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16 }}>
                        <h4 style={{ fontSize: 13, fontWeight: 800, color: "#0f172a", margin: "0 0 10px" }}>
                          ➕ Grant App Access to Client / Tester
                        </h4>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 140px auto", gap: 10 }}>
                          <input
                            type="text"
                            required
                            placeholder="Enter Meta User ID (e.g. 100085492...)"
                            value={newRoleUserId}
                            onChange={e => setNewRoleUserId(e.target.value)}
                            style={formInput}
                          />
                          <select
                            value={newRoleType}
                            onChange={e => setNewRoleType(e.target.value as any)}
                            style={formInput}
                          >
                            <option value="testers">Tester</option>
                            <option value="developers">Developer</option>
                            <option value="administrators">Administrator</option>
                          </select>
                          <button
                            type="submit"
                            disabled={roleSubmitting || !newRoleUserId.trim()}
                            style={{
                              background: "#0f172a",
                              color: "#fff",
                              border: 0,
                              borderRadius: 8,
                              padding: "0 16px",
                              fontSize: 12,
                              fontWeight: 800,
                              cursor: roleSubmitting ? "not-allowed" : "pointer"
                            }}
                          >
                            {roleSubmitting ? "Granting…" : "Grant Role"}
                          </button>
                        </div>
                      </form>

                      {roleActionResult && (
                        <div style={{
                          background: roleActionResult.ok ? "#f0fdf4" : "#fef2f2",
                          border: `1.5px solid ${roleActionResult.ok ? "#86efac" : "#fecaca"}`,
                          borderRadius: 8,
                          padding: 12,
                          fontSize: 12,
                          color: roleActionResult.ok ? "#166534" : "#991b1b"
                        }}>
                          {roleActionResult.message || roleActionResult.error}
                          {roleActionResult.directUrl && (
                            <div style={{ marginTop: 6 }}>
                              <a href={roleActionResult.directUrl} target="_blank" rel="noreferrer" style={{ color: "#2563eb", fontWeight: 700, textDecoration: "none" }}>
                                Open Meta Roles Console Directly ↗
                              </a>
                            </div>
                          )}
                        </div>
                      )}

                      {/* ACTIVE APP ROLES LIST */}
                      <div>
                        <h4 style={{ fontSize: 13, fontWeight: 800, color: "#334155", margin: "0 0 8px" }}>
                          Current Registered App Roles
                        </h4>
                        <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, overflow: "hidden" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                            <thead style={{ background: "#f8fafc", color: "#64748b" }}>
                              <tr>
                                <th style={{ padding: "8px 12px" }}>User ID</th>
                                <th style={{ padding: "8px 12px" }}>Role</th>
                              </tr>
                            </thead>
                            <tbody>
                              {permissionsData?.appRoles && permissionsData.appRoles.length > 0 ? (
                                permissionsData.appRoles.map((r: any, idx: number) => (
                                  <tr key={idx} style={{ borderTop: "1px solid #f1f5f9" }}>
                                    <td style={{ padding: "8px 12px", fontFamily: "monospace" }}>{r.user || r.id}</td>
                                    <td style={{ padding: "8px 12px", textTransform: "capitalize", fontWeight: 700 }}>{r.role}</td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={2} style={{ padding: "12px", textAlign: "center", color: "#64748b" }}>
                                    No custom roles loaded or roles query requires Meta App Roles Console.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* MODAL FOOTER */}
            <div style={{ padding: "14px 20px", background: "#f8fafc", borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setShowPermissionsInspector(false)}
                style={{ background: "#0f172a", color: "#fff", border: 0, borderRadius: 8, padding: "8px 18px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function TabButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: 0,
        background: "transparent",
        borderBottom: active ? "2.5px solid #16a34a" : "2.5px solid transparent",
        color: active ? "#0f172a" : "#64748b",
        fontWeight: active ? 800 : 600,
        fontSize: 12,
        padding: "12px 16px",
        cursor: "pointer",
        whiteSpace: "nowrap",
        transition: "all 0.15s ease",
      }}
    >
      {label}
    </button>
  )
}

function HealthBox({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div style={{ padding: 12, borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
      <div style={{ fontSize: 11, color: "#64748b" }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 800, color: good ? "#16a34a" : "#334155", marginTop: 2 }}>
        {value}
      </div>
    </div>
  )
}

function StepItem({
  status,
  title,
  subtitle,
  stepNumber,
  href,
  onClick,
}: {
  status: "verified" | "not-started" | "needs-attention"
  title: string
  subtitle: string
  stepNumber?: number
  href?: string
  onClick?: () => void
}) {
  const completed = status === "verified"
  const colors = completed
    ? { background: "#f0fdf4", border: "#86efac", accent: "#16a34a", text: "#166534", subtitle: "#166534", label: "Verified" }
    : status === "not-started"
      ? { background: "#fff7ed", border: "#fdba74", accent: "#f97316", text: "#c2410c", subtitle: "#9a3412", label: "Not started" }
      : { background: "#fef2f2", border: "#fca5a5", accent: "#dc2626", text: "#b91c1c", subtitle: "#991b1b", label: "Needs attention" }
  const content = (
    <div
      onClick={onClick}
      style={{
        background: colors.background,
        border: `1.5px solid ${colors.border}`,
        borderRadius: 8,
        padding: "10px 12px",
        cursor: (href || onClick) ? "pointer" : "default",
        transition: "all 0.15s ease",
        height: "100%",
        boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
        <span
          style={{
            width: 17,
            height: 17,
            borderRadius: "50%",
            background: colors.accent,
            color: "#fff",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 9.5,
            fontWeight: 900,
            flexShrink: 0,
          }}
        >
          {completed ? "✓" : (stepNumber || "○")}
        </span>
        <span style={{ fontSize: 12, fontWeight: 800, color: colors.text }}>
          {stepNumber ? `${stepNumber}. ${title}` : title}
        </span>
      </div>
      <div style={{ fontSize: 10, color: colors.subtitle, paddingLeft: 23, lineHeight: 1.3 }}>
        {subtitle} · {colors.label}
      </div>
    </div>
  )

  if (href) {
    return (
      <a href={href} style={{ textDecoration: "none", color: "inherit", display: "block", height: "100%" }}>
        {content}
      </a>
    )
  }

  return content
}

const formLabel: React.CSSProperties = {
  display: "block",
  fontSize: 11,
  fontWeight: 800,
  color: "#64748b",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  marginBottom: 6,
}

const formInput: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  border: "1.5px solid #e2e8f0",
  borderRadius: 8,
  padding: "9px 12px",
  fontSize: 13,
  color: "#0f172a",
  fontFamily: "inherit",
  background: "#ffffff",
}
