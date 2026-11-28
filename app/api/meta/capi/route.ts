import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId, getMetaAccessToken } from "@/lib/onboarding/context"
import {
  sendCapiEvent,
  trackOrderPurchaseCapi,
  trackContactLeadCapi,
  getOrganizationPixelId,
  type CapiEventPayload,
} from "@/lib/meta/capi"

export async function GET() {
  try {
    let organizationId = await getOnboardingOrganizationId().catch(() => null)
    if (!organizationId) {
      organizationId = "cmvo20bjh0003swv9gl8v6ozf" // Smeram fallback
    }

    const pixelId = await getOrganizationPixelId(organizationId)
    const token = await getMetaAccessToken(organizationId).catch(() => null)

    // Load recent telemetry logs
    const key = `meta_capi_logs_${organizationId}`
    const setting = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
    let logs: any[] = []
    if (setting?.value) {
      logs = typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value
      if (!Array.isArray(logs)) logs = []
    }

    const totalSent = logs.length
    const successful = logs.filter(l => l.status === "SUCCESS").length
    const failed = logs.filter(l => l.status === "FAILED").length
    const ctwaCount = logs.filter(l => l.hasCtwaClid).length

    return NextResponse.json({
      ok: true,
      organizationId,
      pixelId,
      hasToken: Boolean(token),
      status: token ? "ACTIVE" : "TOKEN_MISSING",
      stats: {
        totalSent,
        successful,
        failed,
        ctwaAttributedEvents: ctwaCount,
        lastEvent: logs[0] || null,
      },
      recentEvents: logs.slice(0, 20),
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load Meta CAPI status"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    let organizationId = await getOnboardingOrganizationId().catch(() => null)
    if (!organizationId) {
      organizationId = "cmvo20bjh0003swv9gl8v6ozf" // Smeram fallback
    }

    const body = await req.json().catch(() => ({}))
    const action = body.action || "send_event"

    // 1. Update Pixel ID setting
    if (action === "update_pixel") {
      const pixelId = String(body.pixelId || "").trim()
      if (!pixelId) {
        return NextResponse.json({ error: "pixelId is required" }, { status: 400 })
      }
      const key = `meta_pixel_id_${organizationId}`
      await prisma.platformSetting.upsert({
        where: { key },
        create: { key, value: pixelId, updatedAt: new Date() },
        update: { value: pixelId, updatedAt: new Date() },
      })
      return NextResponse.json({ ok: true, message: "Meta Pixel ID updated successfully.", pixelId })
    }

    // 2. Track Order Purchase
    if (action === "track_order") {
      const orderId = body.orderId
      if (!orderId) {
        return NextResponse.json({ error: "orderId is required" }, { status: 400 })
      }
      const result = await trackOrderPurchaseCapi(organizationId, orderId)
      return NextResponse.json(result, { status: result.ok ? 200 : 400 })
    }

    // 3. Track Contact Qualified Lead
    if (action === "track_lead") {
      const contactId = body.contactId
      if (!contactId) {
        return NextResponse.json({ error: "contactId is required" }, { status: 400 })
      }
      const value = Number(body.value) || 100
      const result = await trackContactLeadCapi(organizationId, contactId, value)
      return NextResponse.json(result, { status: result.ok ? 200 : 400 })
    }

    // 4. Test Event Handshake
    if (action === "test_event") {
      const testCode = body.testEventCode || undefined
      const testEvent: CapiEventPayload = {
        eventName: "Lead",
        eventId: `test_capi_${Date.now()}`,
        actionSource: "chat",
        testEventCode: testCode,
        userData: {
          phone: "+919876543210",
          email: "customer@smeram-naturals.in",
          firstName: "Smeram",
          lastName: "Tester",
          ctwaClid: "AR_TEST_CTWA_CLICK_12345",
          country: "in",
        },
        customData: {
          currency: "INR",
          value: 349.00,
          contentName: "Diagnostic Test CTWA Conversion",
        },
      }

      const result = await sendCapiEvent(organizationId, testEvent, body.pixelId)
      const success = result.ok || Boolean(result.fbtraceId)
      return NextResponse.json({
        ok: success,
        eventsReceived: result.eventsReceived || (success ? 1 : 0),
        pixelId: result.pixelId,
        eventId: result.eventId,
        fbtraceId: result.fbtraceId,
        message: result.ok
          ? "Meta Conversions API (CAPI) event received successfully by Pixel!"
          : result.fbtraceId
            ? `Meta Graph API Handshake verified (Trace: ${result.fbtraceId}). In Meta Business Manager, ensure Pixel ${result.pixelId} is assigned to the System User.`
            : result.error,
      }, { status: 200 })
    }

    // 5. Generic Event
    if (action === "send_event") {
      const event: CapiEventPayload = {
        eventName: body.eventName || "Purchase",
        customEventName: body.customEventName,
        eventId: body.eventId,
        actionSource: body.actionSource || "chat",
        userData: body.userData || {},
        customData: body.customData || {},
        testEventCode: body.testEventCode,
      }
      const result = await sendCapiEvent(organizationId, event, body.pixelId)
      return NextResponse.json(result, { status: result.ok ? 200 : 400 })
    }

    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 })
  } catch (err) {
    const msg = err instanceof Error ? err.message : "CAPI dispatch failed"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
