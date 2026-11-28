import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId, getMetaAccessToken } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { subscribeWaba, assignWabaPartner } from "@/lib/meta/waba"

export const runtime = "nodejs"

const provisionSchema = z.object({
  action: z.enum(["create_waba_and_phone", "create_waba"]).default("create_waba_and_phone"),
  businessName: z.string().trim().min(2).max(120),
  phoneNumber: z.string().trim().min(8).max(24).optional(),
  countryCode: z.string().regex(/^\d{1,4}$/).default("91"),
  displayName: z.string().trim().min(2).max(120),
  pin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN."),
  businessId: z.string().regex(/^\d{5,30}$/).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).default("INR"),
  timezoneId: z.string().max(10).default("1"),
  confirmProvisioning: z.literal(true),
})

// GET /api/whatsapp/accounts
// Retrieves connected WhatsApp accounts, phone numbers, and health metrics for the tenant.
export async function GET() {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized. Sign in to continue." }, { status: 401 })
    }

    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        wabas: {
          include: {
            phoneNumbers: {
              orderBy: { updatedAt: "desc" },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
        metaConnections: {
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
        instagramAccounts: true,
        onboarding: true,
      },
    })

    if (!org) {
      return NextResponse.json({ error: "Workspace organization not found." }, { status: 404 })
    }

    const latestMetaConn = org.metaConnections?.[0] || null
    const activeWaba = org.wabas.find(w => w.status === "CONNECTED") || org.wabas[0] || null
    const activePhone = activeWaba?.phoneNumbers.find(p => p.status === "CONNECTED") || activeWaba?.phoneNumbers[0] || null

    const isConnected = Boolean(activeWaba && activePhone?.status === "CONNECTED")

    // Retrieve latest WebhookEvent to evaluate heartbeat health
    const latestWebhook = await prisma.webhookEvent.findFirst({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, eventType: true },
    })

    const now = Date.now()
    const lastEventTime = latestWebhook ? new Date(latestWebhook.createdAt).getTime() : 0
    const hoursSinceLastEvent = lastEventTime ? (now - lastEventTime) / (1000 * 60 * 60) : null

    let webhookHealth = "Inactive"
    if (isConnected) {
      if (latestWebhook && hoursSinceLastEvent !== null && hoursSinceLastEvent < 24) {
        webhookHealth = "Active (Live Heartbeat < 24h)"
      } else if (latestWebhook) {
        webhookHealth = "Dormant (Subscribed, Idle)"
      } else {
        webhookHealth = "Subscribed (Listening)"
      }
    }

    const health = {
      apiConnection: isConnected ? "Active" : activeWaba ? "Partial" : "Inactive",
      webhook: webhookHealth,
      lastWebhookEventAt: latestWebhook?.createdAt || null,
      lastWebhookEventType: latestWebhook?.eventType || null,
      numberRegistration: activePhone?.status === "CONNECTED" ? "Complete" : "Pending",
      qualityRating: activePhone?.qualityRating || "UNKNOWN",
      messagingLimit: activePhone?.messagingLimit || "TIER_250",
      callingEnabled: Boolean(activePhone?.callingEnabled),
      lastSyncedAt: latestMetaConn?.lastSyncedAt || activeWaba?.updatedAt || null,
    }

    return NextResponse.json({
      ok: true,
      status: isConnected ? "CONNECTED" : activeWaba ? "REGISTRATION_PENDING" : "NOT_STARTED",
      primaryAccount: activeWaba
        ? {
            id: activeWaba.id,
            wabaId: activeWaba.wabaId,
            name: activeWaba.name,
            businessId: activeWaba.metaBusinessId || null,
            currency: activeWaba.currency || "INR",
            timezone: activeWaba.timezone || "Asia/Kolkata",
            status: activeWaba.status,
            phone: activePhone
              ? {
                  id: activePhone.id,
                  phoneNumberId: activePhone.phoneNumberId,
                  phoneNumber: activePhone.phoneNumber,
                  displayName: activePhone.displayName,
                  status: activePhone.status,
                  verificationStatus: activePhone.verificationStatus,
                  qualityRating: activePhone.qualityRating,
                  isDefault: true,
                }
              : null,
          }
        : null,
      accounts: org.wabas.map(w => ({
        id: w.id,
        wabaId: w.wabaId,
        name: w.name,
        status: w.status,
        phoneNumbers: w.phoneNumbers.map(p => ({
          id: p.id,
          phoneNumberId: p.phoneNumberId,
          phoneNumber: p.phoneNumber,
          displayName: p.displayName,
          status: p.status,
          isDefault: activePhone?.id === p.id,
        })),
      })),
      health,
      metaAssets: {
        wabaCount: org.wabas.length,
        phonesCount: org.wabas.reduce((acc, w) => acc + w.phoneNumbers.length, 0),
        instagramAccountsCount: org.instagramAccounts?.length || 0,
        hasPagesConnected: (org.instagramAccounts?.length || 0) > 0 || Boolean(latestMetaConn?.businessManagerId),
      },
      onboarding: org.onboarding || null,
    })
  } catch (error: any) {
    console.error("[WHATSAPP_ACCOUNTS_GET_ERROR]", error)
    return NextResponse.json({ error: error?.message || "Failed to retrieve WhatsApp accounts." }, { status: 500 })
  }
}

// POST /api/whatsapp/accounts
// 100% In-App: Creates a brand new WABA and provisions Phone Number directly via Meta Graph API without external redirects!
export async function POST(request: NextRequest) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized. Sign in to continue." }, { status: 401 })
    }

    const { action, businessName, phoneNumber, countryCode, displayName, pin, businessId, currency, timezoneId } = provisionSchema.parse(await request.json())

    const token = await getMetaAccessToken(organizationId)
    if (!token) {
      return NextResponse.json(
        { error: "No active Meta connection found. Please connect your Meta account first." },
        { status: 400 }
      )
    }

    const conn = await prisma.metaConnection.findFirst({
      where: { organizationId, status: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    })
    const targetBizId = businessId?.trim() || conn?.businessManagerId
    if (!targetBizId) return NextResponse.json({ error: "No connected Meta Business Portfolio was found." }, { status: 409 })

    if (action === "create_waba_and_phone" || action === "create_waba" || !action) {
      const wabaName = (businessName || displayName || "WhatsApp Business").trim()

      // Step 1: Create WABA in Meta via Graph API
      let newWabaId: string
      try {
        const createWabaRes = await metaGraph<{ id: string }>(
          `${targetBizId}/owned_whatsapp_business_accounts`,
          token,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: wabaName,
              currency: currency || "INR",
              timezone_id: timezoneId || "1",
            }),
          }
        )
        newWabaId = createWabaRes?.id
        if (!newWabaId) throw new Error("Meta Graph API returned an empty WABA ID.")
      } catch (err: any) {
        return NextResponse.json(
          { error: `Meta API rejected WABA creation: ${err.message || "Unknown error"}. Check Business Portfolio permissions.` },
          { status: 400 }
        )
      }

      // Step 2: Subscribe Meta App to WABA
      await subscribeWaba(newWabaId, token).catch(() => {})

      // Step 3: Assign Tech Provider partner if under client business
      const agencyBusinessId = process.env.META_AGENCY_BUSINESS_ID
      if (agencyBusinessId && targetBizId !== agencyBusinessId) {
        await assignWabaPartner(newWabaId, agencyBusinessId, token).catch(() => {})
      }

      // Step 4: Persist WABA to DB
      const waba = await prisma.waba.create({
        data: {
          organizationId,
          wabaId: newWabaId,
          name: wabaName,
          status: "CONNECTED",
          metaBusinessId: targetBizId,
          currency: currency || "INR",
          timezone: timezoneId === "1" ? "Asia/Kolkata" : "UTC",
        },
      })

      // Step 5: If phone number provided, provision phone number under WABA
      let newPhoneId: string | null = null
      const cleanPhone = (phoneNumber || "").replace(/[\s\-\(\)\+]/g, "")
      if (cleanPhone) {
        try {
          const phoneRes = await metaGraph<{ id: string }>(
            `${newWabaId}/phone_numbers`,
            token,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                cc: countryCode,
                phone_number: cleanPhone,
                verified_name: (displayName || wabaName).trim(),
              }),
            }
          )
          newPhoneId = phoneRes?.id

          if (newPhoneId) {
            let registered = false
            try {
              await metaGraph(`${newPhoneId}/register`, token, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messaging_product: "whatsapp", pin }),
              })
              registered = true
            } catch (registerError) {
              console.warn("[PHONE_REGISTER_PENDING]", registerError)
            }

            await prisma.phoneNumber.create({
              data: {
                wabaId: waba.id,
                phoneNumberId: newPhoneId,
                phoneNumber: cleanPhone,
                displayName: displayName || wabaName,
                countryCode,
                status: registered ? "CONNECTED" : "PENDING",
                verificationStatus: registered ? "VERIFIED" : "PENDING",
              },
            })
          }
        } catch (phoneErr: any) {
          console.warn("[PHONE_PROVISION_WARN]", phoneErr)
        }
      }

      return NextResponse.json({
        ok: true,
        wabaId: newWabaId,
        phoneNumberId: newPhoneId,
        businessId: targetBizId,
        name: wabaName,
        message: newPhoneId
          ? `✓ 100% In-App: Successfully created WABA "${wabaName}" (${newWabaId}) and provisioned Phone Number ID ${newPhoneId} in Meta!`
          : `✓ 100% In-App: Successfully created WABA "${wabaName}" (${newWabaId}) in Meta!`,
      })
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to provision in Meta." }, { status: 500 })
  }
}
