"use client"
import { useEffect, useMemo, useState } from "react"
import { AD_TYPES, type AdType, type Location } from "@/lib/meta/ads"

type Options = {
  isSuperAdmin?: boolean
  missingPermissions: string[]
  adAccounts: { id: string; name: string; currency: string; timezone: string | null; active: boolean }[]
  pages: { id: string; name: string; picture: string | null; instagram: { id: string; username: string | null; picture: string | null } | null }[]
  leadForms: { id: string; name: string; pageId: string }[]
  whatsappNumbers: { phoneNumber: string; displayName: string | null }[]
}
type Created = { campaignId: string; adSetId: string; adId: string; adsManagerUrl: string; status: "PAUSED" | "ACTIVE" }

const TYPE_ICONS: Record<AdType, string> = { WHATSAPP: "💬", INSTAGRAM_DIRECT: "📸", WEBSITE: "🌐", LEAD_FORM: "📝" }
const SPECIAL_LABELS: Record<string, string> = { NONE: "None", EMPLOYMENT: "Employment (jobs, recruitment)", HOUSING: "Housing (real estate)",
  FINANCIAL_PRODUCTS_SERVICES: "Financial products and services" }

const card: React.CSSProperties = { background: "#fff", borderRadius: 14, border: "1px solid #e2e8f0", boxShadow: "0 1px 3px rgba(11,20,26,.06)", marginBottom: 16 }
const label: React.CSSProperties = { display: "block", fontSize: 13, fontWeight: 600, color: "#0f172a", margin: "14px 0 6px" }
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", minHeight: 44, padding: "10px 12px", border: "1px solid #e2e8f0", borderRadius: 8,
  fontSize: 14, color: "#0f172a", background: "#f8fafc", fontFamily: "inherit" }
const hint: React.CSSProperties = { fontSize: 12, color: "#64748b", marginTop: 5, lineHeight: 1.5 }
const nextBtn: React.CSSProperties = { border: 0, borderRadius: 8, padding: "11px 18px", background: "#054640", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }

function localDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
function compact(n: number) {
  return n >= 1e7 ? `${(n / 1e7).toFixed(1)} Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)} L` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n)
}

const SMERAM_TEMPLATES = [
  {
    id: "hair_oil_video",
    name: "Smeram Hair Oil - AI Video Ad",
    title: "Hair Oil AI Video",
    badge: "Hero SKU • 9:16 Reel",
    icon: "🎬",
    adType: "WEBSITE" as AdType,
    headline: "Smeram Hair Oil - Sneha Kalka Drava Formulation",
    primaryText: "Stop hair fall & stimulate natural hair growth with 100% authentic Ayurvedic Herbal Hair Oil made via Sneha Kalka Drava method. 🌿 No mineral oil or artificial fragrance.",
    websiteUrl: "https://smeram-naturals.in/product/hair-oil",
    callToAction: "SHOP_NOW",
    dailyBudget: 999.99,
  },
  {
    id: "hair_oil_post",
    name: "Smeram Hair Oil – Traditional Herbal Care",
    title: "Hair Oil Post",
    badge: "1:1 Feed Post",
    icon: "🖼️",
    adType: "WEBSITE" as AdType,
    headline: "Smeram Hair Oil – Authentic Ayurvedic Care",
    primaryText: "Nourish your scalp from the roots with Smeram Herbal Hair Oil. Free from chemicals and mineral oils. Formulated according to centuries-old Ayurvedic principles.",
    websiteUrl: "https://smeram-naturals.in/product/hair-oil",
    callToAction: "SHOP_NOW",
    dailyBudget: 500,
  },
  {
    id: "virali_thailam",
    name: "Smeram Virali Thailam – Joint Pain Relief",
    title: "Virali Thailam",
    badge: "Joint Pain Relief",
    icon: "🌿",
    adType: "WEBSITE" as AdType,
    headline: "Virali Thailam – Rapid Joint & Knee Pain Relief",
    primaryText: "Fast-acting herbal thailam for joint aches, knee stiffness, and muscle pains. Formulated with authentic herbs to improve mobility and ease chronic pain naturally.",
    websiteUrl: "https://smeram-naturals.in/product/virali-thailam",
    callToAction: "SHOP_NOW",
    dailyBudget: 400,
  },
  {
    id: "ayurgold_pack",
    name: "Smeram Ayurgold Face Pack – Natural Glow",
    title: "Ayurgold Pack",
    badge: "Ayurvedic Glow",
    icon: "✨",
    adType: "WEBSITE" as AdType,
    headline: "Ayurgold Face Pack – Natural Radiance & Glow",
    primaryText: "Revitalize your skin naturally. Clears blemishes, fades sun tan, and restores your natural youthful glow with pure turmeric, sandalwood and herbal extracts.",
    websiteUrl: "https://smeram-naturals.in/product/ayurgold-facepack",
    callToAction: "SHOP_NOW",
    dailyBudget: 350,
  },
  {
    id: "health_mix",
    name: "Smeram Health Mix with Nuts – Traditional Nutrition",
    title: "Health Mix",
    badge: "Nutrition",
    icon: "🌾",
    adType: "WEBSITE" as AdType,
    headline: "Smeram Health Mix with Nuts – Traditional Nutrition",
    primaryText: "Wholesome energy for your whole family. 24 natural grains, pulses, and dry fruits with zero preservatives. Boosts stamina and immunity the traditional way.",
    websiteUrl: "https://smeram-naturals.in/product/health-mix",
    callToAction: "SHOP_NOW",
    dailyBudget: 350,
  },
  {
    id: "smeram_5product_carousel",
    name: "Smeram Naturals 5-Product E-Commerce Carousel",
    title: "5-Product Carousel",
    badge: "Multi-Card Carousel",
    icon: "🎠",
    adType: "WEBSITE" as AdType,
    headline: "Smeram Naturals Ayurvedic Wellness",
    primaryText: "Explore our authentic Ayurvedic health & wellness essentials made with 100% natural herbs. Free shipping across India!",
    websiteUrl: "https://smeram-naturals.in/collections/all",
    callToAction: "SHOP_NOW",
    dailyBudget: 999,
  },
]

export default function CreateAdPage() {
  const [options, setOptions] = useState<Options | null>(null)
  const [loadError, setLoadError] = useState("")
  const [step, setStep] = useState(1)
  const [done, setDone] = useState<Set<number>>(new Set())
  const [adType, setAdType] = useState<AdType>("WHATSAPP")
  // Targeting
  const [locations, setLocations] = useState<Location[]>([{ key: "IN", name: "India", type: "country" }])
  const [locationQuery, setLocationQuery] = useState("")
  const [locationResults, setLocationResults] = useState<Location[]>([])
  const [ageMin, setAgeMin] = useState(18)
  const [ageMax, setAgeMax] = useState(65)
  const [gender, setGender] = useState<"ALL" | "MALE" | "FEMALE">("ALL")
  const [platforms, setPlatforms] = useState<("facebook" | "instagram")[]>(["facebook", "instagram"])
  const [specialCategory, setSpecialCategory] = useState<"NONE" | "EMPLOYMENT" | "HOUSING" | "FINANCIAL_PRODUCTS_SERVICES">("NONE")
  const [audienceStrategy, setAudienceStrategy] = useState<"ADVANTAGE_PLUS" | "CUSTOM_AUDIENCE" | "LOOKALIKE">("ADVANTAGE_PLUS")
  const [customAudienceId, setCustomAudienceId] = useState("")
  const [syncedAudiences, setSyncedAudiences] = useState<Array<{ id: string; name: string; approximateCount?: number }>>([])
  // Manual Placement State
  const [placementMode, setPlacementMode] = useState<"ADVANTAGE_PLUS" | "MANUAL">("ADVANTAGE_PLUS")
  const [selectedPlacements, setSelectedPlacements] = useState<string[]>([
    "instagram_reels",
    "instagram_stories",
    "facebook_feed",
    "facebook_reels",
  ])
  // Budget
  const [adAccountId, setAdAccountId] = useState("")
  const [dailyBudget, setDailyBudget] = useState(300)
  const [startTime, setStartTime] = useState(localDateTime(new Date(Date.now() + 15 * 60_000)))
  const [endTime, setEndTime] = useState("")
  const [name, setName] = useState("")
  // Creative
  const [creativeFormat, setCreativeFormat] = useState<"SINGLE" | "CAROUSEL">("SINGLE")
  const [carouselCards, setCarouselCards] = useState<Array<{
    id: string
    headline: string
    description: string
    imageUrl: string
    destinationUrl: string
    callToAction?: string
  }>>([
    {
      id: "card-1",
      headline: "Smeram Naturals Hair Oil",
      description: "Sneha Kalka Drava • ₹349",
      imageUrl: "/img/smeram/smeram-hair-oil-official.jpg",
      destinationUrl: "https://smeram-naturals.in/product/hair-oil",
      callToAction: "SHOP_NOW"
    },
    {
      id: "card-2",
      headline: "Virali Thailam Joint Pain Oil",
      description: "Ortho Pain Relief • ₹379",
      imageUrl: "/img/smeram/product-virali-thailam.jpg",
      destinationUrl: "https://smeram-naturals.in/product/virali-thailam",
      callToAction: "SHOP_NOW"
    },
    {
      id: "card-3",
      headline: "Ayurgold Face pack (100g)",
      description: "Turmeric & Sandalwood • ₹349",
      imageUrl: "/img/smeram/product-ayurgold-facepack.jpg",
      destinationUrl: "https://smeram-naturals.in/product/ayurgold-facepack",
      callToAction: "SHOP_NOW"
    },
    {
      id: "card-4",
      headline: "Health Mix with Nuts (500g)",
      description: "24 Sprouted Grains • ₹378",
      imageUrl: "/img/smeram/product-health-mix.jpg",
      destinationUrl: "https://smeram-naturals.in/product/health-mix",
      callToAction: "SHOP_NOW"
    },
    {
      id: "card-5",
      headline: "Ayurvedic Care Combo",
      description: "Complete 4-Product Bundle • ₹1,299",
      imageUrl: "/img/smeram/product-hair-oil.jpg",
      destinationUrl: "https://smeram-naturals.in/product/ayurvedic-combo",
      callToAction: "SHOP_NOW"
    }
  ])
  const [activeCardTab, setActiveCardTab] = useState(0)
  const [pageId, setPageId] = useState("")
  const [primaryText, setPrimaryText] = useState("")
  const [headline, setHeadline] = useState("")
  const [description, setDescription] = useState("")
  const [websiteUrl, setWebsiteUrl] = useState("")
  const [callToAction, setCallToAction] = useState("WHATSAPP_MESSAGE")
  const [leadFormId, setLeadFormId] = useState("")
  const [image, setImage] = useState<{ dataUrl: string; name: string } | null>(null)
  const [previewOn, setPreviewOn] = useState<"facebook" | "instagram">("facebook")
  // Results
  const [estimate, setEstimate] = useState<{ lower: number | null; upper: number | null; error?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [created, setCreated] = useState<Created | null>(null)

  useEffect(() => {
    fetch("/api/meta/ads/create").then(async response => {
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not load your Meta ad accounts.")
      setOptions(body)
      setAdAccountId(body.adAccounts.find((item: Options["adAccounts"][number]) => item.active)?.id || body.adAccounts[0]?.id || "")
      setPageId(body.pages[0]?.id || "")

      // Check if editing a saved draft
      const urlParams = new URLSearchParams(window.location.search)
      const draftId = urlParams.get("draftId")
      if (draftId) {
        fetch("/api/meta/ads").then(r => r.json()).then(adsData => {
          const draft = (adsData.drafts || []).find((d: any) => d.id === draftId)
          if (draft) {
            if (draft.name) setName(draft.name)
            if (draft.adType) setAdType(draft.adType)
            if (draft.adAccountId) setAdAccountId(draft.adAccountId)
            if (draft.pageId) setPageId(draft.pageId)
            if (draft.dailyBudget) setDailyBudget(draft.dailyBudget)
            if (draft.startTime) setStartTime(draft.startTime)
            if (draft.endTime) setEndTime(draft.endTime)
            if (draft.targeting) {
              if (draft.targeting.locations) setLocations(draft.targeting.locations)
              if (draft.targeting.ageMin) setAgeMin(draft.targeting.ageMin)
              if (draft.targeting.ageMax) setAgeMax(draft.targeting.ageMax)
              if (draft.targeting.gender) setGender(draft.targeting.gender)
              if (draft.targeting.platforms) setPlatforms(draft.targeting.platforms)
              if (draft.targeting.specialCategory) setSpecialCategory(draft.targeting.specialCategory)
            }
            if (draft.creative) {
              if (draft.creative.primaryText) setPrimaryText(draft.creative.primaryText)
              if (draft.creative.headline) setHeadline(draft.creative.headline)
              if (draft.creative.description) setDescription(draft.creative.description)
              if (draft.creative.websiteUrl) setWebsiteUrl(draft.creative.websiteUrl)
              if (draft.creative.callToAction) setCallToAction(draft.creative.callToAction)
              if (draft.creative.leadFormId) setLeadFormId(draft.creative.leadFormId)
              if (draft.creative.imageBase64) setImage({ dataUrl: draft.creative.imageBase64, name: draft.creative.imageName || "draft-image.jpg" })
            }
            setStep(4)
          }
        }).catch(() => null)
      }
      fetch("/api/meta/audiences/sync").then(r => r.json()).then(b => {
        if (b.audiences && Array.isArray(b.audiences)) setSyncedAudiences(b.audiences)
      }).catch(() => null)
    }).catch(reason => setLoadError(reason instanceof Error ? reason.message : "Could not load your Meta ad accounts."))
  }, [])

  const type = AD_TYPES[adType]
  useEffect(() => { setCallToAction(type.ctas[0].value); if (adType === "INSTAGRAM_DIRECT") setPreviewOn("instagram") }, [adType]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setName(current => current || `${type.label} · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`) }, [type.label])

  const page = options?.pages.find(item => item.id === pageId)
  const account = options?.adAccounts.find(item => item.id === adAccountId)
  const pageForms = options?.leadForms.filter(form => form.pageId === pageId) || []
  const special = specialCategory !== "NONE"
  const targeting = useMemo(() => ({
    locations, ageMin, ageMax, gender,
    platforms: adType === "INSTAGRAM_DIRECT" ? ["instagram" as const] : platforms,
    specialCategory,
    audienceStrategy,
    customAudienceId,
  }), [locations, ageMin, ageMax, gender, platforms, specialCategory, adType, audienceStrategy, customAudienceId])

  // Location search (debounced).
  useEffect(() => {
    if (locationQuery.trim().length < 2) { setLocationResults([]); return }
    const timer = setTimeout(() => {
      fetch(`/api/meta/ads/locations?q=${encodeURIComponent(locationQuery.trim())}`).then(response => response.json())
        .then(body => setLocationResults(body.locations || [])).catch(() => setLocationResults([]))
    }, 300)
    return () => clearTimeout(timer)
  }, [locationQuery])

  // Reach estimate (debounced).
  useEffect(() => {
    if (!adAccountId || !locations.length) return
    const timer = setTimeout(() => {
      fetch("/api/meta/ads/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adAccountId, adType, targeting }) })
        .then(async response => { const body = await response.json(); setEstimate(response.ok ? body : { lower: null, upper: null, error: body.error }) })
        .catch(() => setEstimate(null))
    }, 600)
    return () => clearTimeout(timer)
  }, [adAccountId, adType, targeting, locations.length])

  const stepValid: Record<number, string> = {
    1: adType === "INSTAGRAM_DIRECT" && options && !options.pages.some(p => Boolean(p.instagram?.id))
      ? "Instagram Direct requires an Instagram Business or Creator account connected to your Facebook Page. Please link your Instagram account in Meta Business Suite or choose another Ad Type."
      : "",
    2: !locations.length ? "Add at least one location." : ageMin > ageMax ? "Minimum age must be below maximum age." : !targeting.platforms.length ? "Pick at least one platform." : "",
    3: !adAccountId ? "Choose an ad account." : !(dailyBudget > 0) ? "Enter a daily budget." : name.trim().length < 2 ? "Name your campaign." :
      endTime && new Date(endTime) <= new Date(startTime) ? "End date must be after the start date." : "",
    4: !pageId ? "Choose a Facebook Page." : (!image && creativeFormat === "SINGLE") ? "Upload an ad image." : (creativeFormat === "CAROUSEL" && carouselCards.length < 3) ? "Add at least 3 cards for the carousel." : !primaryText.trim() ? "Write the ad text." :
      adType === "WEBSITE" && !/^https?:\/\/\S+\.\S+/.test(websiteUrl) ? "Add a valid website URL." : adType === "LEAD_FORM" && !leadFormId ? "Choose a Lead Form." :
      adType === "INSTAGRAM_DIRECT" && !page?.instagram ? "This Page has no linked Instagram account. Please link your Instagram account in Meta Business Suite or choose another Ad Type." : "",
  }
  function next(current: number) {
    if (stepValid[current]) { setError(stepValid[current]); return }
    setError(""); setDone(previous => new Set(previous).add(current)); setStep(current + 1)
  }

  function onImage(file: File | undefined) {
    if (!file) return
    if (!/^image\/(jpeg|png)$/.test(file.type)) { setError("Use a JPG or PNG image."); return }
    if (file.size > 5_000_000) { setError("Image must be 5 MB or smaller."); return }
    const reader = new FileReader()
    reader.onload = () => { setImage({ dataUrl: String(reader.result), name: file.name }); setError("") }
    reader.readAsDataURL(file)
  }

  async function create(runLive = false) {
    const invalid = [1, 2, 3, 4].map(n => stepValid[n]).find(Boolean)
    if (invalid) { setError(invalid); return }
    if (runLive && !window.confirm(`Sync with Meta ad account and immediately run this ad live?\n\nDaily budget: ${account?.currency || "INR"} ${dailyBudget}/day.`)) return

    setBusy(true); setError("")
    try {
      const imgData = image?.dataUrl || (creativeFormat === "CAROUSEL" ? carouselCards[0]?.imageUrl : "")
      const imgName = image?.name || (creativeFormat === "CAROUSEL" ? "carousel-card-01.jpg" : "ad-image.jpg")
      const response = await fetch("/api/meta/ads/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        adType, name, adAccountId, pageId, instagramUserId: page?.instagram?.id || "", targeting, dailyBudget,
        startTime: new Date(startTime).toISOString(), endTime: endTime ? new Date(endTime).toISOString() : "",
        runLive,
        creative: {
          primaryText,
          headline,
          description,
          websiteUrl,
          callToAction,
          leadFormId,
          imageBase64: imgData,
          imageName: imgName,
          format: creativeFormat === "CAROUSEL" ? "carousel" : "single",
          cards: creativeFormat === "CAROUSEL" ? carouselCards : undefined,
        },
      }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Meta couldn't create the ad.")
      setCreated({ ...body, status: runLive ? "ACTIVE" : "PAUSED" })
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Meta couldn't create the ad.") }
    finally { setBusy(false) }
  }

  async function saveDraft() {
    setBusy(true); setError("")
    try {
      const draftPayload = {
        name: name || `${type.label} Draft`,
        adType,
        adAccountId,
        pageId,
        dailyBudget,
        startTime,
        endTime,
        targeting,
        creative: {
          primaryText,
          headline,
          description,
          websiteUrl,
          callToAction,
          leadFormId,
          imageBase64: image?.dataUrl || (creativeFormat === "CAROUSEL" ? carouselCards[0]?.imageUrl : ""),
          imageName: image?.name || (creativeFormat === "CAROUSEL" ? "carousel-card-01.jpg" : ""),
          format: creativeFormat === "CAROUSEL" ? "carousel" : "single",
          cards: creativeFormat === "CAROUSEL" ? carouselCards : undefined,
        },
      }
      const response = await fetch("/api/meta/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_draft", draft: draftPayload }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Could not save draft.")
      alert("✓ Draft successfully saved! You can resume, edit, or run it anytime from Ads Manager.")
      window.location.href = "/app/ads"
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save draft.")
    } finally {
      setBusy(false)
    }
  }

  async function setLive(action: "activate" | "pause") {
    if (!created) return
    if (action === "activate" && !window.confirm(`Activate this ad? It will start spending up to ${account?.currency || "₹"} ${dailyBudget} per day once Meta approves it.`)) return
    setBusy(true); setError("")
    try {
      const response = await fetch("/api/meta/ads/create", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: created.campaignId, adSetId: created.adSetId, adId: created.adId, action }) })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || "Couldn't change the ad status.")
      setCreated({ ...created, status: body.status })
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Couldn't change the ad status.") }
    finally { setBusy(false) }
  }

  // A render function, not a component: defining a component here would remount inputs and drop focus on every keystroke.
  const renderStep = ({ n, title, subtitle, children }: { n: number; title: string; subtitle: string; children: React.ReactNode }) => {
    const open = step === n
    const complete = done.has(n) && !open
    return <section style={{ ...card, borderBottom: open ? "3px solid #25D366" : card.border as string }}>
      <button type="button" onClick={() => (done.has(n) || n <= step) && setStep(n)} style={{ display: "flex", gap: 14, alignItems: "flex-start", width: "100%",
        textAlign: "left", background: "none", border: 0, padding: "20px 22px", cursor: done.has(n) || n <= step ? "pointer" : "default" }}>
        <span style={{ position: "relative", width: 34, height: 34, borderRadius: 8, border: "1.5px solid #054640", display: "grid", placeItems: "center",
          fontSize: 14, color: "#054640", flexShrink: 0 }}>{n}
          {complete && <span style={{ position: "absolute", right: -7, bottom: -7, width: 18, height: 18, borderRadius: "50%", background: "#25D366", color: "#fff",
            fontSize: 11, display: "grid", placeItems: "center", border: "2px solid #fff" }}>✓</span>}</span>
        <span><span style={{ display: "block", fontSize: 17, color: "#0f172a", fontWeight: 600 }}>{title}</span>
          <span style={{ display: "block", fontSize: 13, color: "#64748b", marginTop: 3 }}>{subtitle}</span></span>
      </button>
      {open && <div style={{ padding: "0 22px 22px" }}>{children}</div>}
    </section>
  }

  if (loadError) return <div style={{ ...card, padding: 24 }}>
    <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 20, margin: "0 0 8px" }}>Create New Ad</h1>
    <p style={{ fontSize: 14, color: "#b91c1c", margin: "0 0 14px" }}>{loadError}</p>
    <a href="/onboarding" style={{ ...nextBtn, textDecoration: "none", display: "inline-block" }}>Connect Facebook →</a>
  </div>
  if (!options) return <p style={{ fontSize: 13, color: "#64748b" }}>Loading your ad accounts and Pages from Meta…</p>

  const ctaLabel = type.ctas.find(item => item.value === callToAction)?.label || "Learn more"
  const domain = (() => { try { return new URL(websiteUrl).hostname.replace(/^www\./, "").toUpperCase() } catch { return "" } })()

  return <div>
    <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
      <a href="/app/ads" aria-label="Back to Ads Manager" style={{ fontSize: 22, color: "#054640", textDecoration: "none" }}>←</a>
      <h1 style={{ fontFamily: "Sora,sans-serif", fontSize: 24, fontWeight: 600, margin: 0 }}>Create New Ad</h1>
    </div>

    {options.missingPermissions.length > 0 && <div style={{ ...card, padding: 16, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 13 }}>
      <strong>Reconnect Facebook to create ads.</strong> ZKWAConnect needs extra permission ({options.missingPermissions.join(", ")}).{" "}
      <a href="/onboarding/meta-connect" style={{ color: "#92400e", fontWeight: 700 }}>Reconnect now →</a></div>}
    {!options.adAccounts.length && <div style={{ ...card, padding: 16, fontSize: 13, color: "#475569" }}>
      No ad accounts found for your Facebook login. Create one in{" "}
      <a href="https://business.facebook.com/settings/ad-accounts" target="_blank" rel="noreferrer" style={{ color: "#1877F2", fontWeight: 700 }}>Meta Business Settings ↗</a>, add a payment method, then reload.</div>}
    {created && <div style={{ ...card, padding: 18, border: "1.5px solid #bbf7d0", background: "#f0fdf4" }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: "#14532d" }}>{created.status === "ACTIVE" ? "✓ Your ad is active" : "✓ Ad created — paused"}</div>
      <p style={{ fontSize: 13, color: "#166534", margin: "6px 0 12px" }}>{created.status === "ACTIVE"
        ? "Meta reviews new ads (usually within 24 hours). Delivery starts after approval."
        : "Nothing is being spent yet. Review it in Ads Manager, then activate when you're ready."}</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {created.status === "PAUSED"
          ? <button onClick={() => setLive("activate")} disabled={busy} style={{ ...nextBtn, background: "#25D366", color: "#053d36" }}>▶ Activate ad</button>
          : <button onClick={() => setLive("pause")} disabled={busy} style={nextBtn}>⏸ Pause ad</button>}
        <a href={created.adsManagerUrl} target="_blank" rel="noreferrer" style={{ ...nextBtn, background: "#fff", color: "#054640", border: "1px solid #bbf7d0", textDecoration: "none" }}>Open in Meta Ads Manager ↗</a>
        <a href="/app/ads" style={{ ...nextBtn, background: "#fff", color: "#054640", border: "1px solid #bbf7d0", textDecoration: "none" }}>Back to Ads Manager</a>
      </div>
    </div>}
    {error && <div role="alert" style={{ ...card, padding: 12, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 13 }}>{error}</div>}

    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 380px", gap: 20, alignItems: "start" }} className="zk-ad-grid">
      <style>{`@media(max-width:1100px){.zk-ad-grid{grid-template-columns:minmax(0,1fr)!important}}`}</style>
      <div>
        {/* 1-Click Smeram Naturals Ad Wizard Templates */}
        <div style={{ ...card, padding: "14px 18px", background: "#f0fdf4", border: "1.5px solid #86efac", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#166534", display: "flex", alignItems: "center", gap: 6 }}>
              <span>🌿</span> 1-Click Smeram Naturals Ready Ad Templates:
            </div>
            <span style={{ fontSize: 11, color: "#15803d", fontWeight: 700, background: "#dcfce7", padding: "2px 8px", borderRadius: 10 }}>ZKMetaAds Sync</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
            {SMERAM_TEMPLATES.map(tmpl => (
              <button
                key={tmpl.id}
                type="button"
                onClick={() => {
                  setName(tmpl.name)
                  setAdType(tmpl.adType)
                  setHeadline(tmpl.headline)
                  setPrimaryText(tmpl.primaryText)
                  setWebsiteUrl(tmpl.websiteUrl)
                  setCallToAction(tmpl.callToAction)
                  setDailyBudget(tmpl.dailyBudget)
                  if (tmpl.id === "smeram_5product_carousel") {
                    setCreativeFormat("CAROUSEL")
                  } else {
                    setCreativeFormat("SINGLE")
                  }
                  setStep(3)
                }}
                style={{
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: headline === tmpl.headline ? "1.5px solid #00a884" : "1px solid #cbd5e1",
                  background: headline === tmpl.headline ? "#dcfce7" : "#fff",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "#0f172a", display: "flex", alignItems: "center", gap: 4 }}>
                  <span>{tmpl.icon}</span> {tmpl.title}
                </div>
                <div style={{ fontSize: 9.5, color: "#047857", marginTop: 2, fontWeight: 600 }}>{tmpl.badge}</div>
              </button>
            ))}
          </div>
        </div>

        {renderStep({ n: 1, title: "Where should people go after clicking your ad?", subtitle: "This choice determines the campaign setup and the results you can optimise for.", children: <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))", gap: 14 }}>
            {(Object.keys(AD_TYPES) as AdType[]).map(key => {
              const on = adType === key
              return <button type="button" key={key} onClick={() => setAdType(key)} style={{ display: "flex", gap: 14, alignItems: "flex-start", textAlign: "left",
                padding: 18, borderRadius: 12, cursor: "pointer", background: on ? "#f0fdf4" : "#fff", border: `${on ? 2 : 1}px solid ${on ? "#054640" : "#e2e8f0"}` }}>
                <span style={{ fontSize: 22 }}>{TYPE_ICONS[key]}</span>
                <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 16, fontWeight: 700, color: "#0f172a" }}>{AD_TYPES[key].label}</span>
                  <span style={{ display: "block", fontSize: 13, color: "#64748b", marginTop: 4 }}>{AD_TYPES[key].description}</span></span>
                <span style={{ width: 22, height: 22, borderRadius: "50%", border: on ? 0 : "1.5px solid #cbd5e1", background: on ? "#054640" : "#fff", color: "#fff",
                  display: "grid", placeItems: "center", fontSize: 12, flexShrink: 0 }}>{on ? "✓" : ""}</span>
              </button>
            })}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 6 }}>
            <label><span style={label}>Ad objective</span><input readOnly value={type.objectiveLabel} style={{ ...field, color: "#64748b" }} /></label>
            <label><span style={label}>Performance goal</span><input readOnly value={type.goalLabel} style={field} /></label>
          </div>
          {adType === "WHATSAPP" && <p style={hint}>Customers tap the ad and land in a WhatsApp chat with your business number
            {options.whatsappNumbers[0] ? ` (${options.whatsappNumbers[0].phoneNumber})` : ""}. Your Facebook Page must be linked to that WhatsApp number in Meta.</p>}

          {/* Connection Readiness Badges */}
          <div style={{ marginTop: 14, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 14px" }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", color: "#64748b", marginBottom: 6 }}>
              Connected Meta Assets for {type.label}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 6, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4, background: options.pages.length ? "#dcfce7" : "#fee2e2", color: options.pages.length ? "#166534" : "#991b1b" }}>
                {options.pages.length ? "✓" : "✗"} Facebook Page ({options.pages.length} available)
              </span>
              <span style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 6, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4, background: options.pages.some(p => p.instagram?.id) ? "#dcfce7" : (adType === "INSTAGRAM_DIRECT" ? "#fee2e2" : "#f1f5f9"), color: options.pages.some(p => p.instagram?.id) ? "#166534" : (adType === "INSTAGRAM_DIRECT" ? "#991b1b" : "#64748b") }}>
                {options.pages.some(p => p.instagram?.id) ? `✓ Instagram (@${options.pages.find(p => p.instagram?.username)?.instagram?.username || "linked"})` : adType === "INSTAGRAM_DIRECT" ? "✗ Instagram Missing (Required)" : "○ Instagram (Optional)"}
              </span>
              <span style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 6, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4, background: options.whatsappNumbers.length ? "#dcfce7" : (adType === "WHATSAPP" ? "#fee2e2" : "#f1f5f9"), color: options.whatsappNumbers.length ? "#166534" : (adType === "WHATSAPP" ? "#991b1b" : "#64748b") }}>
                {options.whatsappNumbers.length ? `✓ WhatsApp (${options.whatsappNumbers[0]?.phoneNumber})` : adType === "WHATSAPP" ? "✗ WhatsApp Line Missing" : "○ WhatsApp"}
              </span>
            </div>
          </div>

          {/* Warning if Instagram Direct is chosen but no connected Instagram account */}
          {adType === "INSTAGRAM_DIRECT" && !options.pages.some(p => Boolean(p.instagram?.id)) && (
            <div style={{ background: "#fef2f2", border: "1.5px solid #fecaca", borderRadius: 8, padding: "12px 14px", marginTop: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#991b1b", fontWeight: 700, fontSize: 13 }}>
                <span>⚠️</span> Instagram Business Account Required
              </div>
              <p style={{ margin: "6px 0 10px", fontSize: 12, color: "#b91c1c", lineHeight: 1.5 }}>
                None of your connected Facebook Pages have a linked Instagram Business or Creator account. Meta requires a linked Instagram account to receive messages and deliver Instagram Direct ads.
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <a
                  href="https://business.facebook.com/settings/instagram-account-v2"
                  target="_blank"
                  rel="noreferrer"
                  style={{ padding: "6px 12px", borderRadius: 6, background: "#e11d48", color: "#fff", fontSize: 11.5, fontWeight: 700, textDecoration: "none" }}
                >
                  Link Instagram in Meta Business Suite ↗
                </a>
                <a
                  href="/onboarding/meta-connect"
                  target="_blank"
                  rel="noreferrer"
                  style={{ padding: "6px 12px", borderRadius: 6, background: "#fff", color: "#0f172a", border: "1px solid #cbd5e1", fontSize: 11.5, fontWeight: 700, textDecoration: "none" }}
                >
                  Reconnect Meta Permissions →
                </a>
              </div>
            </div>
          )}

          <div style={{ textAlign: "right", marginTop: 18 }}><button type="button" onClick={() => next(1)} style={nextBtn}>Next →</button></div>
        </> })}

        {renderStep({ n: 2, title: "Ad Targeting & Audience", subtitle: "Select geo location in which you would like to advertise. Select gender and age group of your audience.", children: <>
          <label style={label}>Locations</label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {locations.map(item => <span key={item.key} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#dcf8c6", color: "#054640",
              borderRadius: 20, padding: "4px 10px", fontSize: 12, fontWeight: 600 }}>{item.name}
              <button type="button" aria-label={`Remove ${item.name}`} onClick={() => setLocations(current => current.filter(other => other.key !== item.key))}
                style={{ border: 0, background: "none", cursor: "pointer", color: "#054640", padding: 0 }}>✕</button></span>)}
          </div>
          <div style={{ position: "relative" }}>
            <input value={locationQuery} onChange={event => setLocationQuery(event.target.value)} placeholder="Search a country, state or city (e.g. Chennai)" style={field} />
            {locationResults.length > 0 && <div style={{ position: "absolute", left: 0, right: 0, top: "100%", zIndex: 5, background: "#fff", border: "1px solid #e2e8f0",
              borderRadius: 8, boxShadow: "0 8px 24px rgba(15,23,42,.12)", marginTop: 4, maxHeight: 260, overflowY: "auto" }}>
              {locationResults.map(item => <button type="button" key={item.key} onClick={() => {
                setLocations(current => current.some(other => other.key === item.key) ? current : [...current, item]); setLocationQuery(""); setLocationResults([])
              }} style={{ display: "flex", justifyContent: "space-between", width: "100%", textAlign: "left", border: 0, background: "none", padding: "10px 12px", cursor: "pointer", fontSize: 13 }}>
                <span>{item.name}</span><span style={{ color: "#94a3b8", fontSize: 11, textTransform: "capitalize" }}>{item.type}</span></button>)}
            </div>}
          </div>
          <label style={label}>Special ad category</label>
          <select value={specialCategory} onChange={event => setSpecialCategory(event.target.value as typeof specialCategory)} style={field}>
            {Object.entries(SPECIAL_LABELS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          {special && <p style={hint}>Meta requires this for jobs, housing and credit ads. Age and gender targeting are not allowed, and cities use a 25 km radius.</p>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,160px),1fr))", gap: 12 }}>
            <label><span style={label}>Minimum age</span><select disabled={special} value={ageMin} onChange={event => setAgeMin(Number(event.target.value))} style={field}>
              {Array.from({ length: 48 }, (_, i) => i + 18).map(age => <option key={age} value={age}>{age}</option>)}</select></label>
            <label><span style={label}>Maximum age</span><select disabled={special} value={ageMax} onChange={event => setAgeMax(Number(event.target.value))} style={field}>
              {Array.from({ length: 48 }, (_, i) => i + 18).map(age => <option key={age} value={age}>{age === 65 ? "65+" : age}</option>)}</select></label>
            <label><span style={label}>Gender</span><select disabled={special} value={gender} onChange={event => setGender(event.target.value as typeof gender)} style={field}>
              <option value="ALL">All</option><option value="MALE">Men</option><option value="FEMALE">Women</option></select></label>
          </div>
          <label style={label}>Audience Strategy &amp; WhatsApp Retargeting</label>
          <select value={audienceStrategy} onChange={event => setAudienceStrategy(event.target.value as any)} style={{ ...field, background: "#f0fdf4", border: "1.5px solid #00a884", fontWeight: 700, color: "#065f46" }}>
            <option value="ADVANTAGE_PLUS">✨ Advantage+ Broad AI (Meta Machine Learning)</option>
            <option value="CUSTOM_AUDIENCE">🎯 Retarget WhatsApp Contacts &amp; Leads (Custom Audience)</option>
            <option value="LOOKALIKE">👥 WhatsApp 1% Lookalike (Find Similar High-Intent Buyers)</option>
          </select>

          {audienceStrategy !== "ADVANTAGE_PLUS" && (
            <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: 12, marginTop: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "#1e293b" }}>Synced WhatsApp Custom Audience:</span>
                <a href="/app/contacts" style={{ fontSize: 11, color: "#00a884", fontWeight: 700, textDecoration: "none" }}>+ Sync from Contacts ↗</a>
              </div>
              {syncedAudiences.length > 0 ? (
                <select value={customAudienceId} onChange={e => setCustomAudienceId(e.target.value)} style={field}>
                  <option value="">-- Choose Synced WhatsApp Audience --</option>
                  {syncedAudiences.map(aud => (
                    <option key={aud.id} value={aud.id}>
                      {aud.name} ({aud.approximateCount ? `${aud.approximateCount} contacts` : "Active"} &bull; ID: {aud.id})
                    </option>
                  ))}
                </select>
              ) : (
                <div style={{ fontSize: 12, color: "#64748b", background: "#fff", padding: "8px 10px", borderRadius: 6, border: "1px dashed #cbd5e1" }}>
                  ℹ️ Defaulting to <strong>ZKWA - WhatsApp Contacts (Smeram)</strong>. You can sync any segment in <a href="/app/contacts" style={{ color: "#00a884", fontWeight: 700 }}>Contacts</a>.
                </div>
              )}
              <div style={{ fontSize: 11, color: "#059669", marginTop: 6, fontWeight: 600 }}>
                🔒 Secure SHA-256 Hashing: Matches verified WhatsApp phone numbers directly to Facebook &amp; Instagram profiles.
              </div>
            </div>
          )}

          <label style={label}>Show on</label>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {(["facebook", "instagram"] as const).map(platform => {
              const forcedIg = adType === "INSTAGRAM_DIRECT"
              const on = forcedIg ? platform === "instagram" : platforms.includes(platform)
              return <label key={platform} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderRadius: 8, fontSize: 14, cursor: forcedIg ? "default" : "pointer",
                border: `1.5px solid ${on ? "#054640" : "#e2e8f0"}`, background: on ? "#f0fdf4" : "#fff" }}>
                <input type="checkbox" checked={on} disabled={forcedIg} onChange={() => setPlatforms(current => current.includes(platform) ? current.filter(item => item !== platform) : [...current, platform])} />
                {platform === "facebook" ? "Facebook" : "Instagram"}</label>
            })}
          </div>

          {/* Manual Placement Override */}
          <div style={{ marginTop: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <label style={{ ...label, margin: 0 }}>Ad Placement Control</label>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setPlacementMode("ADVANTAGE_PLUS")}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    border: "1px solid #cbd5e1",
                    background: placementMode === "ADVANTAGE_PLUS" ? "#054640" : "#fff",
                    color: placementMode === "ADVANTAGE_PLUS" ? "#fff" : "#475569",
                  }}
                >
                  ✨ Advantage+ Placements (Meta Auto)
                </button>
                <button
                  type="button"
                  onClick={() => setPlacementMode("MANUAL")}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                    border: "1px solid #cbd5e1",
                    background: placementMode === "MANUAL" ? "#054640" : "#fff",
                    color: placementMode === "MANUAL" ? "#fff" : "#475569",
                  }}
                >
                  ⚙️ Manual Placement Override
                </button>
              </div>
            </div>

            {placementMode === "MANUAL" ? (
              <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 8, padding: 12 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "#1e293b", marginBottom: 8 }}>
                  Include or Exclude Specific Surfaces (Feed, Reels &amp; Stories):
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 }}>
                  {[
                    { id: "instagram_reels", label: "📱 Instagram Reels (Highest ROAS)" },
                    { id: "instagram_stories", label: "✨ Instagram Stories" },
                    { id: "instagram_feed", label: "📸 Instagram Feed" },
                    { id: "facebook_feed", label: "📰 Facebook Feed" },
                    { id: "facebook_reels", label: "🎬 Facebook Reels" },
                    { id: "facebook_stories", label: "🌟 Facebook Stories" },
                  ].map(placement => {
                    const isChecked = selectedPlacements.includes(placement.id)
                    return (
                      <label
                        key={placement.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "8px 12px",
                          background: isChecked ? "#f0fdf4" : "#fff",
                          border: `1.5px solid ${isChecked ? "#86efac" : "#e2e8f0"}`,
                          borderRadius: 6,
                          fontSize: 12,
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {
                            if (isChecked) {
                              if (selectedPlacements.length > 1) {
                                setSelectedPlacements(selectedPlacements.filter(p => p !== placement.id))
                              }
                            } else {
                              setSelectedPlacements([...selectedPlacements, placement.id])
                            }
                          }}
                          style={{ accentColor: "#054640" }}
                        />
                        <span style={{ fontWeight: 600, color: isChecked ? "#166534" : "#475569" }}>
                          {placement.label}
                        </span>
                      </label>
                    )
                  })}
                </div>
                <div style={{ fontSize: 11, color: "#059669", marginTop: 8, fontWeight: 600 }}>
                  ✓ Delivering exclusively to {selectedPlacements.length} selected positions on Meta Ads Network.
                </div>
              </div>
            ) : (
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "10px 12px", fontSize: 12, color: "#166534" }}>
                ✨ <strong>Advantage+ placements active:</strong> Meta algorithmically allocates budget to the lowest-cost positions across Instagram Reels, Feed, Stories, and Audience Network.
              </div>
            )}
          </div>
          <div style={{ textAlign: "right", marginTop: 18 }}><button type="button" onClick={() => next(2)} style={nextBtn}>Next →</button></div>
        </> })}

        {renderStep({ n: 3, title: "Ad Budget", subtitle: "Select the daily budget you would like to spend on the ad and the time period it will run.", children: <>
          {options.adAccounts.length === 1 ? (
            <>
              <label style={label}>Client Ad account</label>
              <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 8, padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                    🎯 {options.adAccounts[0].name}
                  </div>
                  <div style={{ fontSize: 11, color: "#166534", marginTop: 2 }}>
                    <code>{options.adAccounts[0].id}</code> &bull; Currency: <b>{options.adAccounts[0].currency}</b>
                  </div>
                </div>
                <span style={{ fontSize: 11, background: "#dcfce7", color: "#15803d", padding: "3px 8px", borderRadius: 6, fontWeight: 800 }}>
                  Client Assigned
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <span style={{ fontSize: 11, color: "#64748b" }}>Prepaid Indian Ad Account (INR)</span>
                <a
                  href={`https://adsmanager.facebook.com/ads/manager/billing_hub/?act=${options.adAccounts[0].id.replace(/^act_/, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 11.5, fontWeight: 700, color: "#00a884", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  <span>💳</span> Add Funds / Top-Up Balance in Meta Billing Hub ↗
                </a>
              </div>
            </>
          ) : options.adAccounts.length > 1 ? (
            <>
              <label style={label}>Ad account</label>
              <select value={adAccountId} onChange={event => setAdAccountId(event.target.value)} style={field}>
                {options.adAccounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}{item.active ? "" : " (inactive)"}</option>)}
              </select>
            </>
          ) : (
            <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 8, padding: "12px 14px", fontSize: 13, color: "#92400e", marginBottom: 12 }}>
              ⚠️ No Meta Ad Account is linked to this workspace. Please contact your platform administrator.
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))", gap: 12 }}>
            <label><span style={label}>Daily budget ({account?.currency || "INR"})</span>
              <input type="number" min={1} step={0.01} value={dailyBudget} onChange={event => setDailyBudget(Number(event.target.value))} style={field} /></label>
            <label><span style={label}>Start</span><input type="datetime-local" value={startTime} onChange={event => setStartTime(event.target.value)} style={field} /></label>
            <label><span style={label}>End (optional)</span><input type="datetime-local" value={endTime} onChange={event => setEndTime(event.target.value)} style={field} /></label>
          </div>

          {/* Editable Estimated Total Ad Spend with 2-way sync & ₹999.99 Preset */}
          {(() => {
            const calculatedDays = endTime
              ? Math.max(1, Math.ceil((new Date(endTime).getTime() - new Date(startTime).getTime()) / 86_400_000))
              : 7;
            const totalSpendVal = (dailyBudget * calculatedDays).toFixed(2);
            return (
              <div style={{ marginTop: 12, background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", display: "flex", alignItems: "center", gap: 6 }}>
                      <span>🪙</span> Estimated Total Ad Spend:
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                      Calculated over {calculatedDays} day{calculatedDays > 1 ? "s" : ""} duration. You can edit this total directly (e.g. ₹999.99) to auto-adjust daily budget.
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 15, fontWeight: 800, color: "#059669" }}>₹</span>
                    <input
                      type="number"
                      step="0.01"
                      min={1}
                      value={totalSpendVal}
                      onChange={e => {
                        const newTot = parseFloat(e.target.value);
                        if (!isNaN(newTot) && newTot > 0) {
                          setDailyBudget(parseFloat((newTot / calculatedDays).toFixed(2)));
                        }
                      }}
                      title="Directly edit your total campaign spend. This automatically updates your daily budget."
                      style={{
                        width: 125,
                        padding: "6px 10px",
                        fontSize: 14,
                        fontWeight: 700,
                        fontFamily: "monospace",
                        borderRadius: 6,
                        border: "2px solid #10b981",
                        background: "#fff",
                        textAlign: "right",
                        color: "#0f172a",
                        outline: "none"
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10, paddingTop: 8, borderTop: "1px solid #e2e8f0", fontSize: 11, flexWrap: "wrap", gap: 6 }}>
                  <span style={{ color: "#64748b", fontWeight: 600 }}>Quick Spend Presets:</span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setDailyBudget(parseFloat((999.99 / calculatedDays).toFixed(2)))}
                      style={{
                        background: "#ecfdf5",
                        color: "#047857",
                        border: "1.5px solid #10b981",
                        borderRadius: 6,
                        padding: "3px 10px",
                        fontWeight: 800,
                        fontSize: 11,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 4
                      }}
                    >
                      <span>✨</span> ₹999.99 (Starter)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDailyBudget(parseFloat((2499 / calculatedDays).toFixed(2)))}
                      style={{
                        background: "#fff",
                        color: "#334155",
                        border: "1px solid #cbd5e1",
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontWeight: 600,
                        fontSize: 11,
                        cursor: "pointer"
                      }}
                    >
                      ₹2,499
                    </button>
                    <button
                      type="button"
                      onClick={() => setDailyBudget(parseFloat((4999 / calculatedDays).toFixed(2)))}
                      style={{
                        background: "#fff",
                        color: "#334155",
                        border: "1px solid #cbd5e1",
                        borderRadius: 6,
                        padding: "3px 8px",
                        fontWeight: 600,
                        fontSize: 11,
                        cursor: "pointer"
                      }}
                    >
                      ₹4,999
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          <p style={hint}>{endTime ? `Runs about ${Math.max(1, Math.ceil((new Date(endTime).getTime() - new Date(startTime).getTime()) / 86_400_000))} day(s) — up to ${account?.currency || "INR"} ${(dailyBudget * Math.max(1, Math.ceil((new Date(endTime).getTime() - new Date(startTime).getTime()) / 86_400_000))).toLocaleString()} in total.`
            : "Runs until you pause it. Meta may spend up to 75% more on a good day, but never more than 7× the daily budget in a week."}</p>
          <label style={label}>Campaign name</label>
          <input value={name} maxLength={120} onChange={event => setName(event.target.value)} style={field} />
          <div style={{ textAlign: "right", marginTop: 18 }}><button type="button" onClick={() => next(3)} style={nextBtn}>Next →</button></div>
        </> })}

        {renderStep({ n: 4, title: "Ad Creative", subtitle: "Provide details to create the ad creative. Your ad will look like the preview.", children: <>
          <label style={label}>Facebook Page</label>
          <select value={pageId} onChange={event => { setPageId(event.target.value); setLeadFormId("") }} style={field}>
            {options.pages.length ? options.pages.map(item => <option key={item.id} value={item.id}>{item.name}{item.instagram?.username ? ` · @${item.instagram.username}` : ""}</option>)
              : <option value="">No Pages found</option>}
          </select>
          {page?.instagram ? (
            <div style={{ marginTop: 6, fontSize: 12, color: "#166534", display: "flex", alignItems: "center", gap: 5 }}>
              <span>✓</span> Linked Instagram Account: <strong>@{page.instagram.username || page.instagram.id}</strong>
            </div>
          ) : adType === "INSTAGRAM_DIRECT" ? (
            <div style={{ marginTop: 8, background: "#fef2f2", border: "1.5px solid #fecaca", borderRadius: 8, padding: "10px 12px", color: "#991b1b", fontSize: 12 }}>
              <strong>⚠️ Instagram Account Missing:</strong> Selected Facebook Page <em>&ldquo;{page?.name || "Page"}&rdquo;</em> has no linked Instagram Business or Creator account. Meta requires a linked Instagram profile for Instagram Direct ad campaigns.
              <div style={{ marginTop: 6 }}>
                <a href="https://business.facebook.com/settings/instagram-account-v2" target="_blank" rel="noreferrer" style={{ color: "#e11d48", fontWeight: 700, textDecoration: "underline" }}>
                  Link Instagram Account in Meta Business Settings ↗
                </a>
              </div>
            </div>
          ) : platforms.includes("instagram") ? (
            <p style={hint}>This Page has no linked Instagram account — Instagram placements will use the Page&apos;s name.</p>
          ) : null}
          <label style={label}>Ad Creative Format</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
            <button
              type="button"
              onClick={() => setCreativeFormat("SINGLE")}
              style={{
                textAlign: "left",
                padding: "10px 14px",
                borderRadius: 8,
                border: creativeFormat === "SINGLE" ? "2px solid #00a884" : "1px solid #cbd5e1",
                background: creativeFormat === "SINGLE" ? "#f0fdf4" : "#fff",
                cursor: "pointer",
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: creativeFormat === "SINGLE" ? "#065f46" : "#1e293b" }}>🖼️ Single Image / Video</div>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>Single visual asset for post or story</div>
            </button>
            <button
              type="button"
              onClick={() => setCreativeFormat("CAROUSEL")}
              style={{
                textAlign: "left",
                padding: "10px 14px",
                borderRadius: 8,
                border: creativeFormat === "CAROUSEL" ? "2px solid #00a884" : "1px solid #cbd5e1",
                background: creativeFormat === "CAROUSEL" ? "#f0fdf4" : "#fff",
                cursor: "pointer",
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: creativeFormat === "CAROUSEL" ? "#065f46" : "#1e293b" }}>🎠 Multi-Card Carousel</div>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>3–10 swipeable e-commerce product cards</div>
            </button>
          </div>

          {creativeFormat === "SINGLE" ? (
            <>
              <label style={label}>Ad image</label>
              <label style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 90, border: "1.5px dashed #94a3b8", borderRadius: 10,
                cursor: "pointer", background: "#f8fafc", fontSize: 13, color: "#475569" }}>
                <input type="file" accept="image/jpeg,image/png" onChange={event => onImage(event.target.files?.[0])} style={{ display: "none" }} />
                {image ? <>🖼️ {image.name} · <strong style={{ color: "#054640" }}>Change</strong></> : <>⬆ Upload a JPG or PNG (1080×1080 recommended, max 5 MB)</>}
              </label>
            </>
          ) : (
            <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 10, padding: 14, marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <div>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "#1e293b" }}>Carousel Cards ({carouselCards.length}/10)</span>
                  <div style={{ fontSize: 10.5, color: "#64748b" }}>Swipeable product catalog cards shown in Facebook &amp; Instagram feed</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCarouselCards([
                      { id: "card-1", headline: "Smeram Naturals Hair Oil", description: "Sneha Kalka Drava • ₹349", imageUrl: "/img/smeram/smeram-hair-oil-official.jpg", destinationUrl: "https://smeram-naturals.in/product/hair-oil", callToAction: "SHOP_NOW" },
                      { id: "card-2", headline: "Virali Thailam Joint Pain Oil", description: "Ortho Pain Relief • ₹379", imageUrl: "/img/smeram/product-virali-thailam.jpg", destinationUrl: "https://smeram-naturals.in/product/virali-thailam", callToAction: "SHOP_NOW" },
                      { id: "card-3", headline: "Ayurgold Face pack (100g)", description: "Turmeric & Sandalwood • ₹349", imageUrl: "/img/smeram/product-ayurgold-facepack.jpg", destinationUrl: "https://smeram-naturals.in/product/ayurgold-facepack", callToAction: "SHOP_NOW" },
                      { id: "card-4", headline: "Health Mix with Nuts (500g)", description: "24 Sprouted Grains • ₹378", imageUrl: "/img/smeram/product-health-mix.jpg", destinationUrl: "https://smeram-naturals.in/product/health-mix", callToAction: "SHOP_NOW" },
                      { id: "card-5", headline: "Ayurvedic Care Combo", description: "Complete 4-Product Bundle • ₹1,299", imageUrl: "/img/smeram/product-hair-oil.jpg", destinationUrl: "https://smeram-naturals.in/product/ayurvedic-combo", callToAction: "SHOP_NOW" }
                    ])
                    setActiveCardTab(0)
                  }}
                  style={{ background: "#f0fdf4", color: "#166534", border: "1px solid #86efac", borderRadius: 6, padding: "5px 9px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                >
                  🌿 Load Smeram 5 Products
                </button>
              </div>

              {/* Card Tabs Bar */}
              <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 8, marginBottom: 12 }}>
                {carouselCards.map((card, idx) => (
                  <button
                    key={card.id || idx}
                    type="button"
                    onClick={() => setActiveCardTab(idx)}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 6,
                      border: activeCardTab === idx ? "1.5px solid #00a884" : "1px solid #cbd5e1",
                      background: activeCardTab === idx ? "#dcfce7" : "#fff",
                      color: activeCardTab === idx ? "#065f46" : "#475569",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap"
                    }}
                  >
                    Card {idx + 1}: {card.headline?.slice(0, 14) || "Item"}
                  </button>
                ))}
                {carouselCards.length < 10 && (
                  <button
                    type="button"
                    onClick={() => {
                      const newId = `card-${Date.now()}`
                      setCarouselCards([...carouselCards, { id: newId, headline: "New Product", description: "Ayurvedic Care • ₹499", imageUrl: "/img/smeram/product-hair-oil.jpg", destinationUrl: "https://smeram-naturals.in" }])
                      setActiveCardTab(carouselCards.length)
                    }}
                    style={{ padding: "6px 10px", borderRadius: 6, border: "1px dashed #00a884", background: "#fff", color: "#00a884", fontSize: 11, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
                  >
                    + Add Card
                  </button>
                )}
              </div>

              {/* Selected Card Editor Fields */}
              {carouselCards[activeCardTab] && (
                <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <strong style={{ fontSize: 12, color: "#0f172a" }}>Editing Card {activeCardTab + 1} of {carouselCards.length}</strong>
                    {carouselCards.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCarouselCards(carouselCards.filter((_, i) => i !== activeCardTab))
                          setActiveCardTab(Math.max(0, activeCardTab - 1))
                        }}
                        style={{ border: 0, background: "none", color: "#b91c1c", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                      >
                        Remove Card ✕
                      </button>
                    )}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 8 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>Card Headline</label>
                      <input
                        value={carouselCards[activeCardTab].headline}
                        onChange={e => {
                          const val = e.target.value
                          setCarouselCards(carouselCards.map((c, i) => i === activeCardTab ? { ...c, headline: val } : c))
                        }}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>Description / Price</label>
                      <input
                        value={carouselCards[activeCardTab].description}
                        onChange={e => {
                          const val = e.target.value
                          setCarouselCards(carouselCards.map((c, i) => i === activeCardTab ? { ...c, description: val } : c))
                        }}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                      />
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 10 }}>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>Card Image URL / Path</label>
                      <input
                        value={carouselCards[activeCardTab].imageUrl}
                        onChange={e => {
                          const val = e.target.value
                          setCarouselCards(carouselCards.map((c, i) => i === activeCardTab ? { ...c, imageUrl: val } : c))
                        }}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12, fontFamily: "monospace" }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 4 }}>Product Landing Page URL</label>
                      <input
                        value={carouselCards[activeCardTab].destinationUrl}
                        onChange={e => {
                          const val = e.target.value
                          setCarouselCards(carouselCards.map((c, i) => i === activeCardTab ? { ...c, destinationUrl: val } : c))
                        }}
                        style={{ width: "100%", boxSizing: "border-box", padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          <label style={label}>Primary text</label>
          <textarea rows={3} maxLength={2000} value={primaryText} onChange={event => setPrimaryText(event.target.value)}
            placeholder="Looking for expert home care? Chat with us on WhatsApp for a free consultation." style={{ ...field, resize: "vertical" }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 12 }}>
            <label><span style={label}>Headline</span><input maxLength={255} value={headline} onChange={event => setHeadline(event.target.value)} placeholder="Book a free consultation" style={field} /></label>
            <label><span style={label}>Button</span><select value={callToAction} onChange={event => setCallToAction(event.target.value)} style={field}>
              {type.ctas.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          </div>
          {adType === "WEBSITE" && <>
            <label style={label}>Website URL</label>
            <input value={websiteUrl} onChange={event => setWebsiteUrl(event.target.value.trim())} placeholder="https://yourbusiness.com/offer" style={field} />
            <label style={label}>Description (optional)</label>
            <input maxLength={255} value={description} onChange={event => setDescription(event.target.value)} style={field} />
          </>}
          {adType === "LEAD_FORM" && <>
            <label style={label}>Lead Form</label>
            <select value={leadFormId} onChange={event => setLeadFormId(event.target.value)} style={field}>
              <option value="">{pageForms.length ? "Choose a form" : "This Page has no Lead Forms"}</option>
              {pageForms.map(form => <option key={form.id} value={form.id}>{form.name}</option>)}
            </select>
            <p style={hint}>Create forms in <a href="https://business.facebook.com/latest/instant_forms" target="_blank" rel="noreferrer" style={{ color: "#1877F2" }}>Meta Instant Forms ↗</a>.
              Leads appear in ZKWAConnect under Ads Manager → Lead Forms.</p>
          </>}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 24, flexWrap: "wrap", alignItems: "center", borderTop: "1px solid #e2e8f0", paddingTop: 16 }}>
            <div>
              <button
                type="button"
                onClick={saveDraft}
                disabled={busy || Boolean(created)}
                style={{ ...nextBtn, background: "#f1f5f9", color: "#334155", border: "1px solid #cbd5e1" }}
              >
                💾 Save Draft
              </button>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => create(false)}
                disabled={busy || Boolean(created) || options.missingPermissions.length > 0 || !options.adAccounts.length}
                style={{ ...nextBtn, background: "#fff", color: "#054640", border: "1.5px solid #054640", opacity: busy || created ? .6 : 1 }}
              >
                Create Paused Ad
              </button>
              <button
                type="button"
                onClick={() => create(true)}
                disabled={busy || Boolean(created) || options.missingPermissions.length > 0 || !options.adAccounts.length}
                style={{ ...nextBtn, background: "#25D366", color: "#053d36", opacity: busy || created ? .6 : 1 }}
              >
                {busy ? "Syncing & Launching…" : created ? "Launched Live ✓" : "🚀 Sync with Meta & Run Ad"}
              </button>
            </div>
          </div>
        </> })}
      </div>

      {/* Preview and reach */}
      <aside style={{ position: "sticky", top: 76 }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          {(["facebook", "instagram"] as const).map(item => <button key={item} type="button" onClick={() => setPreviewOn(item)} style={{ flex: 1, padding: "8px 10px",
            borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", border: `1px solid ${previewOn === item ? "#054640" : "#e2e8f0"}`,
            background: previewOn === item ? "#054640" : "#fff", color: previewOn === item ? "#fff" : "#475569" }}>{item === "facebook" ? "Facebook feed" : "Instagram feed"}</button>)}
        </div>
        <div style={{ ...card, overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px" }}>
            {(previewOn === "instagram" ? page?.instagram?.picture : page?.picture) ? <img src={(previewOn === "instagram" ? page?.instagram?.picture : page?.picture)!} alt="" width={36} height={36} style={{ borderRadius: "50%" }} />
              : <span style={{ width: 36, height: 36, borderRadius: "50%", background: "#075E54", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700 }}>{(page?.name || "B")[0]}</span>}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {previewOn === "instagram" ? (page?.instagram?.username || page?.name || "yourbusiness") : (page?.name || "Your Business Page")}</div>
              <div style={{ fontSize: 12, color: "#64748b" }}>Sponsored{previewOn === "facebook" ? " · 🌐" : ""}</div>
            </div>
            <span style={{ color: "#64748b" }}>•••</span>
          </div>
          {previewOn === "facebook" && <div style={{ padding: "0 14px 10px", fontSize: 14, color: primaryText ? "#0f172a" : "#94a3b8", whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
            {primaryText || "Your primary text appears here"}</div>}
          {creativeFormat === "CAROUSEL" ? (
            <div style={{ background: "#f1f5f9", padding: "10px 0" }}>
              <div style={{ display: "flex", gap: 8, overflowX: "auto", padding: "0 10px", scrollSnapType: "x mandatory" }}>
                {carouselCards.map((card, idx) => (
                  <div
                    key={card.id || idx}
                    style={{
                      flex: "0 0 160px",
                      scrollSnapAlign: "start",
                      background: "#fff",
                      borderRadius: 10,
                      overflow: "hidden",
                      border: "1px solid #cbd5e1",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                      display: "flex",
                      flexDirection: "column"
                    }}
                  >
                    <img
                      src={card.imageUrl || "/img/smeram/product-hair-oil.jpg"}
                      alt={card.headline}
                      style={{ width: "100%", height: 120, objectFit: "cover" }}
                    />
                    <div style={{ padding: "8px 10px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#0f172a", lineHeight: 1.3, maxHeight: 28, overflow: "hidden" }}>
                          {card.headline}
                        </div>
                        <div style={{ fontSize: 9.5, color: "#059669", marginTop: 2, fontWeight: 600 }}>
                          {card.description}
                        </div>
                      </div>
                      <span
                        style={{
                          display: "block",
                          textAlign: "center",
                          background: "#00a884",
                          color: "#fff",
                          padding: "4px 6px",
                          borderRadius: 4,
                          fontSize: 10,
                          fontWeight: 700,
                          marginTop: 6
                        }}
                      >
                        {card.callToAction || ctaLabel || "Shop Now"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ textAlign: "center", fontSize: 10, color: "#64748b", marginTop: 6 }}>
                ◀ Swipe to preview all {carouselCards.length} cards ▶
              </div>
            </div>
          ) : (
            <>
              <div style={{ aspectRatio: "1 / 1", background: "#f1f5f9", display: "grid", placeItems: "center" }}>
                {image ? <img src={image.dataUrl} alt="Ad preview" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 54, color: "#cbd5e1" }}>🖼️</span>}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: previewOn === "instagram" ? "#fff" : "#f0f2f5",
                borderBottom: previewOn === "instagram" ? "1px solid #e2e8f0" : 0 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase" }}>{adType === "WEBSITE" ? domain || "YOURWEBSITE.COM" : adType === "LEAD_FORM" ? "Lead form" : adType === "WHATSAPP" ? "WhatsApp" : "Instagram"}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{headline || "Your headline"}</div>
                </div>
                <span style={{ border: adType === "WHATSAPP" ? 0 : "1px solid #cbd5e1", background: adType === "WHATSAPP" ? "#25D366" : "#fff", color: adType === "WHATSAPP" ? "#fff" : "#0f172a",
                  borderRadius: 6, padding: "7px 12px", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }}>{adType === "WHATSAPP" ? "💬 " : ""}{ctaLabel}</span>
              </div>
            </>
          )}
          {previewOn === "instagram" && <div style={{ padding: "10px 14px 12px", fontSize: 13, color: primaryText ? "#0f172a" : "#94a3b8" }}>
            <strong>{page?.instagram?.username || page?.name || "yourbusiness"}</strong> {primaryText || "Your primary text appears here"}</div>}
          {previewOn === "facebook" && <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 18px", fontSize: 14, color: "#475569", borderTop: "1px solid #e2e8f0" }}>
            <span>👍 Like</span><span>💬 Comment</span><span>↗ Share</span></div>}
        </div>
        <div style={{ ...card, padding: 18 }}>
          <div style={{ fontSize: 15, fontWeight: 600 }}>Estimated audience</div>
          <div style={{ fontFamily: "Sora,sans-serif", fontSize: 24, fontWeight: 700, color: "#054640", margin: "8px 0 6px" }}>
            {estimate?.lower && estimate.upper ? `${compact(estimate.lower)} – ${compact(estimate.upper)}` : estimate?.error ? "—" : "Calculating…"}
            <span style={{ fontSize: 13, fontWeight: 500, color: "#64748b" }}> {estimate?.lower ? "monthly active people" : ""}</span></div>
          <div style={{ fontSize: 12, color: "#64748b", lineHeight: 1.5 }}>{estimate?.error ? `Meta couldn't estimate this audience: ${estimate.error}`
            : "Estimates from Meta, based on your targeting. Actual results depend on budget, creative and competition."}</div>
        </div>
      </aside>
    </div>
  </div>
}
