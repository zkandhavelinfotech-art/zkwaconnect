import crypto from "crypto"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { graphVersion } from "@/lib/meta/graph"

export type CapiEventName =
  | "Purchase"
  | "Lead"
  | "InitiateCheckout"
  | "AddToCart"
  | "Contact"
  | "CompleteRegistration"
  | "Custom"

export interface CapiUserData {
  phone?: string | null
  email?: string | null
  firstName?: string | null
  lastName?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  ctwaClid?: string | null
  clientIp?: string | null
  clientUserAgent?: string | null
}

export interface CapiCustomData {
  currency?: string
  value?: number | string
  orderId?: string
  contentName?: string
  contentCategory?: string
  contentIds?: string[]
  contents?: Array<{
    id: string
    quantity?: number
    item_price?: number
    title?: string
  }>
  status?: string
  [key: string]: unknown
}

export interface CapiEventPayload {
  eventName: CapiEventName
  customEventName?: string
  eventTime?: number // unix timestamp in seconds
  eventId?: string // for deduplication with browser pixel
  actionSource?: "chat" | "system_generated" | "website" | "other"
  userData: CapiUserData
  customData?: CapiCustomData
  testEventCode?: string
}

export interface CapiSendResult {
  ok: boolean
  eventsReceived?: number
  fbtraceId?: string
  error?: string
  pixelId?: string
  eventId?: string
}

/**
 * Normalizes and hashes values according to Meta CAPI specification (SHA-256 hex string).
 */
export function hashSha256(val?: string | null): string | null {
  if (!val) return null
  const cleaned = val.trim().toLowerCase()
  if (!cleaned) return null
  return crypto.createHash("sha256").update(cleaned).digest("hex")
}

export function hashPhone(phone?: string | null): string | null {
  if (!phone) return null
  // Remove non-digit characters
  const digits = phone.replace(/\D/g, "")
  if (!digits) return null
  return crypto.createHash("sha256").update(digits).digest("hex")
}

/**
 * Resolve the Meta Pixel ID for an organization.
 */
export async function getOrganizationPixelId(organizationId: string): Promise<string> {
  try {
    const key = `meta_pixel_id_${organizationId}`
    const setting = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
    if (setting?.value) {
      const val = typeof setting.value === "string" ? setting.value.replace(/"/g, "").trim() : String(setting.value)
      if (val) return val
    }

    // Check Smeram default
    if (organizationId === "cmvo20bjh0003swv9gl8v6ozf" || organizationId === "smeram") {
      return "1439741722551615"
    }

    // Check generic global pixel setting
    const globalPixel = await prisma.platformSetting.findUnique({ where: { key: "meta_pixel_id" } }).catch(() => null)
    if (globalPixel?.value) {
      return typeof globalPixel.value === "string" ? globalPixel.value.replace(/"/g, "").trim() : String(globalPixel.value)
    }
  } catch (err) {
    console.warn("Could not query pixel setting:", err)
  }

  // Fallback to Smeram active pixel
  return "1439741722551615"
}

/**
 * Dispatches a server-side conversion event to Meta Conversions API (CAPI).
 */
export async function sendCapiEvent(
  organizationId: string,
  event: CapiEventPayload,
  explicitPixelId?: string
): Promise<CapiSendResult> {
  const pixelId = explicitPixelId || (await getOrganizationPixelId(organizationId))
  const accessToken = await getMetaAccessToken(organizationId)

  if (!accessToken) {
    console.warn("[Meta CAPI] Skipped: No Meta Access Token found for organization", organizationId)
    return { ok: false, error: "No active Meta Access Token found for organization", pixelId }
  }

  if (!pixelId) {
    console.warn("[Meta CAPI] Skipped: No Pixel ID configured for organization", organizationId)
    return { ok: false, error: "No Meta Pixel ID configured", pixelId }
  }

  // Prepare normalized user_data with SHA-256
  const userDataPayload: Record<string, unknown> = {}
  
  const hashedPhone = hashPhone(event.userData.phone)
  if (hashedPhone) userDataPayload.ph = [hashedPhone]

  const hashedEmail = hashSha256(event.userData.email)
  if (hashedEmail) userDataPayload.em = [hashedEmail]

  const hashedFn = hashSha256(event.userData.firstName)
  if (hashedFn) userDataPayload.fn = [hashedFn]

  const hashedLn = hashSha256(event.userData.lastName)
  if (hashedLn) userDataPayload.ln = [hashedLn]

  if (event.userData.city) {
    const hashedCt = hashSha256(event.userData.city)
    if (hashedCt) userDataPayload.ct = [hashedCt]
  }

  if (event.userData.country) {
    const hashedCountry = hashSha256(event.userData.country.slice(0, 2))
    if (hashedCountry) userDataPayload.country = [hashedCountry]
  } else {
    // Default country India
    userDataPayload.country = [hashSha256("in")]
  }

  // WhatsApp Click-to-WhatsApp Click ID (CRITICAL for CTWA attribution)
  if (event.userData.ctwaClid) {
    userDataPayload.ctwa_clid = event.userData.ctwaClid
  }

  if (event.userData.clientIp) {
    userDataPayload.client_ip_address = event.userData.clientIp
  }

  if (event.userData.clientUserAgent) {
    userDataPayload.client_user_agent = event.userData.clientUserAgent
  }

  // Event item
  const eventId = event.eventId || `capi_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
  const eventItem: Record<string, unknown> = {
    event_name: event.eventName === "Custom" && event.customEventName ? event.customEventName : event.eventName,
    event_time: event.eventTime || Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: event.actionSource || "chat",
    user_data: userDataPayload,
  }

  if (event.customData && Object.keys(event.customData).length > 0) {
    eventItem.custom_data = event.customData
  }

  const payloadBody: Record<string, unknown> = {
    data: [eventItem],
  }

  if (event.testEventCode) {
    payloadBody.test_event_code = event.testEventCode
  }

  const endpoint = `https://graph.facebook.com/${graphVersion()}/${pixelId}/events?access_token=${encodeURIComponent(accessToken)}`

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadBody),
    })

    const body = await response.json().catch(() => ({}))

    if (!response.ok || body.error) {
      const errMsg = body.error?.message || `Meta CAPI error status ${response.status}`
      console.warn(`[Meta CAPI] Event dispatch error (${event.eventName}):`, errMsg, body.error)
      
      await logCapiTelemetry(organizationId, {
        pixelId,
        eventName: event.eventName,
        eventId,
        status: "FAILED",
        error: errMsg,
        hasCtwaClid: Boolean(event.userData.ctwaClid),
        value: event.customData?.value,
        currency: event.customData?.currency || "INR",
        timestamp: new Date().toISOString(),
      })

      return {
        ok: false,
        error: errMsg,
        pixelId,
        eventId,
        fbtraceId: body.error?.fbtrace_id,
      }
    }

    console.log(`[Meta CAPI] Successfully sent ${event.eventName} event to pixel ${pixelId}:`, body)

    await logCapiTelemetry(organizationId, {
      pixelId,
      eventName: event.eventName,
      eventId,
      status: "SUCCESS",
      eventsReceived: body.events_received || 1,
      fbtraceId: body.fbtrace_id,
      hasCtwaClid: Boolean(event.userData.ctwaClid),
      value: event.customData?.value,
      currency: event.customData?.currency || "INR",
      timestamp: new Date().toISOString(),
    })

    return {
      ok: true,
      eventsReceived: body.events_received || 1,
      fbtraceId: body.fbtrace_id,
      pixelId,
      eventId,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error calling Meta CAPI"
    console.error("[Meta CAPI] Dispatch exception:", msg)
    return { ok: false, error: msg, pixelId, eventId }
  }
}

/**
 * Stores recent CAPI telemetry in platform_settings so the Ads Manager can display live stats.
 */
async function logCapiTelemetry(organizationId: string, logEntry: Record<string, unknown>) {
  try {
    const key = `meta_capi_logs_${organizationId}`
    const existing = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
    let logs: Array<Record<string, unknown>> = []
    if (existing?.value) {
      logs = typeof existing.value === "string" ? JSON.parse(existing.value) : (existing.value as any)
      if (!Array.isArray(logs)) logs = []
    }

    logs.unshift(logEntry)
    // Keep last 50 events
    if (logs.length > 50) logs = logs.slice(0, 50)

    await prisma.platformSetting.upsert({
      where: { key },
      create: { key, value: logs as any, updatedAt: new Date() },
      update: { value: logs as any, updatedAt: new Date() },
    })
  } catch (e) {
    console.warn("Failed to log CAPI telemetry:", e)
  }
}

/**
 * High-level helper to trigger CAPI Purchase from an order.
 */
export async function trackOrderPurchaseCapi(organizationId: string, orderId: string): Promise<CapiSendResult> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { contact: true },
  })

  if (!order) {
    return { ok: false, error: "Order not found" }
  }

  // Look up latest AdReferral for this contact to get ctwaClid
  let ctwaClid: string | null = null
  if (order.contactId) {
    const referral = await prisma.adReferral.findFirst({
      where: { contactId: order.contactId },
      orderBy: { createdAt: "desc" },
    }).catch(() => null)
    ctwaClid = referral?.ctwaClid || null
  }

  const contents: Array<{ id: string; quantity: number; item_price: number; title: string }> = []
  if (Array.isArray(order.items)) {
    for (const item of order.items as any[]) {
      contents.push({
        id: String(item.sku || item.id || "SKU-ITEM"),
        quantity: Number(item.quantity || 1),
        item_price: Number(item.price || item.item_price || order.total || 0),
        title: String(item.name || item.title || "Product"),
      })
    }
  }

  const phone = order.customerPhone || order.contact?.phone || null
  const email = order.customerEmail || order.contact?.email || null
  const name = order.customerName || order.contact?.name || ""
  const [firstName, ...rest] = name.split(" ")
  const lastName = rest.join(" ")

  return sendCapiEvent(organizationId, {
    eventName: "Purchase",
    eventId: `purchase_${order.id}`,
    actionSource: "chat",
    userData: {
      phone,
      email,
      firstName: firstName || null,
      lastName: lastName || null,
      ctwaClid,
      country: "in",
    },
    customData: {
      currency: order.currency || "INR",
      value: Number(order.total) || 0,
      orderId: order.orderNumber || order.id,
      content_type: "product",
      contents,
    },
  })
}

/**
 * High-level helper to trigger CAPI Lead when a contact is qualified or tagged.
 */
export async function trackContactLeadCapi(organizationId: string, contactId: string, leadValue = 100): Promise<CapiSendResult> {
  const contact = await prisma.contact.findUnique({
    where: { id: contactId },
  })

  if (!contact) {
    return { ok: false, error: "Contact not found" }
  }

  const referral = await prisma.adReferral.findFirst({
    where: { contactId },
    orderBy: { createdAt: "desc" },
  }).catch(() => null)

  const [firstName, ...rest] = (contact.name || "").split(" ")
  const lastName = rest.join(" ")

  return sendCapiEvent(organizationId, {
    eventName: "Lead",
    eventId: `lead_${contact.id}_${Math.floor(Date.now() / 60000)}`,
    actionSource: "chat",
    userData: {
      phone: contact.phone,
      email: contact.email,
      firstName: firstName || null,
      lastName: lastName || null,
      ctwaClid: referral?.ctwaClid || null,
      country: "in",
    },
    customData: {
      currency: "INR",
      value: leadValue,
      contentName: "WhatsApp Qualified Lead",
    },
  })
}
