import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getSession } from "@/lib/auth/session"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { subscribeWaba, assignWabaPartner, evictLegacyBspApps } from "@/lib/meta/waba"
import { syncWabaTemplates } from "@/lib/whatsapp/template-sync"

export const runtime = "nodejs"

const ZK_TECH_PROVIDER_BM_ID = "246511357935583" // Zkandhavel Infotech Private Limited

const precheckSchema = z.object({
  action: z.literal("precheck"),
  phone: z.string().min(8).max(20),
  wabaId: z.string().optional(),
  businessId: z.string().optional(),
  currentBsp: z.string().optional().default("OTHER"),
  organizationId: z.string().optional(),
})

const partnerLinkSchema = z.object({
  action: z.literal("partner_link"),
  targetWabaId: z.string().min(5),
  targetPhoneId: z.string().min(5),
  phoneNumber: z.string().min(8),
  displayName: z.string().optional(),
  organizationId: z.string().optional(),
})

const requestOtpSchema = z.object({
  action: z.literal("request_otp"),
  targetWabaId: z.string().min(5),
  phoneNumber: z.string().min(8),
  countryCode: z.string().default("91"),
  displayName: z.string().default("WhatsApp Business"),
  codeMethod: z.enum(["SMS", "VOICE"]).default("SMS"),
  organizationId: z.string().optional(),
})

const verifyOtpSchema = z.object({
  action: z.literal("verify_otp"),
  phoneNumberId: z.string().min(5),
  code: z.string().min(4).max(10),
  pin: z.string().length(6).default("123456"),
  organizationId: z.string().optional(),
})

const createWabaSchema = z.object({
  action: z.literal("create_waba"),
  name: z.string().min(2),
  businessId: z.string().optional(),
  currency: z.string().default("INR"),
  timezoneId: z.string().default("1"),
  organizationId: z.string().optional(),
})

const createPhoneSchema = z.object({
  action: z.literal("create_phone"),
  wabaId: z.string().min(5),
  phoneNumber: z.string().min(8),
  countryCode: z.string().default("91"),
  displayName: z.string().min(2),
  pin: z.string().length(6).default("123456"),
  organizationId: z.string().optional(),
})

const requestSchema = z.discriminatedUnion("action", [
  precheckSchema,
  partnerLinkSchema,
  requestOtpSchema,
  verifyOtpSchema,
  createWabaSchema,
  createPhoneSchema,
])

// Preset client migration profiles for rapid onboarding
const PRESET_CLIENTS = [
  {
    id: "saimangala",
    name: "Sai Mangala Homecare Service",
    email: "saimangalahomecare@gmail.com",
    phone: "+91 73580 12119",
    cleanPhone: "7358012119",
    currentBsp: "Interakt / Meta Direct",
    sourcePortfolioId: "106443145765734",
    notes: "Partner access already given to zkandhavelinfotech@gmail.com. Ready for Zero-Downtime Partner Coexistence.",
  },
  {
    id: "muruga",
    name: "Muruga Homecare Service",
    email: "murugahomecare@gmail.com",
    phone: "+91 89256 77119",
    cleanPhone: "8925677119",
    currentBsp: "AiSensy / Wati",
    sourcePortfolioId: "",
    notes: "Needs separate onboarding workspace under ZK Tech Provider.",
  },
  {
    id: "rta",
    name: "Recruitment Training Academy (RTA)",
    email: "rta@recruitmentacademy.com",
    phone: "+91 77957 83535",
    cleanPhone: "7795783535",
    currentBsp: "Freelancer Swaminathan BM (1185206983626614)",
    sourcePortfolioId: "1185206983626614",
    notes: "Assigned partner access to Zkandhavel Infotech (246511357935583). Ready for WABA linking.",
  },
]

// GET /api/whatsapp/migration
// Returns preset client profiles and migration diagnostic capabilities
export async function GET() {
  const session = await getSession()
  const organizationId = await getOnboardingOrganizationId()

  return NextResponse.json({
    ok: true,
    techProvider: {
      name: "Zkandhavel Infotech Private Limited",
      businessId: ZK_TECH_PROVIDER_BM_ID,
      role: "Meta Tech Provider / Solution Provider",
    },
    presets: PRESET_CLIENTS,
    currentOrganizationId: organizationId,
    metaDeepLinks: {
      partnerInvites: `https://business.facebook.com/latest/settings/partners?business_id=${ZK_TECH_PROVIDER_BM_ID}`,
      securityCenter: "https://business.facebook.com/settings/security",
      whatsappManager: "https://business.facebook.com/wa/manage/home/",
    },
  })
}

// POST /api/whatsapp/migration
// Zero-Downtime Migration Engine executing pre-check, partner linking, and cross-WABA transfer
export async function POST(request: NextRequest) {
  try {
    const session = await getSession()
    const activeOrgId = (await getOnboardingOrganizationId()) || ""

    const body = await request.json()
    const input = requestSchema.parse(body)
    const targetOrgId = input.organizationId || activeOrgId

    if (!targetOrgId) {
      return NextResponse.json({ error: "No target organization workspace selected." }, { status: 400 })
    }

    const accessToken = await getMetaAccessToken(targetOrgId)
    if (!accessToken) {
      return NextResponse.json(
        {
          error: "No active Meta authorization token found. Please complete Step 1 (Connect Meta) or provide partner credentials.",
        },
        { status: 400 }
      )
    }

    // =========================================================================
    // ACTION 1: PRE-CHECK & CONFLICT DIAGNOSTICS
    // =========================================================================
    if (input.action === "precheck") {
      const cleanNumber = input.phone.replace(/[\s\-\(\)\+]/g, "")
      const cc = cleanNumber.startsWith("91") ? "91" : cleanNumber.slice(0, 2)
      const nationalNumber = cleanNumber.startsWith(cc) ? cleanNumber.slice(cc.length) : cleanNumber

      // 1. Check if number is already in database
      const existingInDb = await prisma.phoneNumber.findFirst({
        where: {
          OR: [{ phoneNumber: cleanNumber }, { phoneNumber: `+${cleanNumber}` }],
        },
        include: { waba: { include: { organization: true } } },
      })

      // 2. Query Meta Graph API if WABA ID is provided
      let metaPhoneDetails: any = null
      let metaWabaDetails: any = null
      let isPartnerLinked = false

      if (input.wabaId) {
        try {
          metaWabaDetails = await metaGraph<any>(
            `${input.wabaId}?fields=id,name,currency,timezone_id,account_review_status`,
            accessToken
          )
        } catch (_) {}

        try {
          const phones = await metaGraph<{ data: any[] }>(
            `${input.wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status`,
            accessToken
          )
          metaPhoneDetails = phones.data?.find(
            p => p.display_phone_number?.replace(/\D/g, "") === cleanNumber
          ) || phones.data?.[0] || null
        } catch (_) {}
      }

      // 3. Check if Zkandhavel Infotech (246511357935583) has partner access
      if (input.businessId) {
        try {
          const agencies = await metaGraph<{ data: any[] }>(
            `${input.businessId}/agencies?fields=id,name`,
            accessToken
          )
          isPartnerLinked = Boolean(agencies.data?.some(a => a.id === ZK_TECH_PROVIDER_BM_ID))
        } catch (_) {}
      }

      const hasCoexistencePath = Boolean(input.wabaId && metaWabaDetails?.id)
      const recommendedPath = hasCoexistencePath ? "PARTNER_COEXISTENCE" : "CROSS_WABA_TRANSFER"

      return NextResponse.json({
        ok: true,
        phone: cleanNumber,
        formattedPhone: `+${cc} ${nationalNumber}`,
        existingInDb: existingInDb
          ? {
              id: existingInDb.id,
              organization: existingInDb.waba?.organization?.name || "Unknown Workspace",
              status: existingInDb.status,
            }
          : null,
        metaWaba: metaWabaDetails,
        metaPhone: metaPhoneDetails,
        isPartnerLinked,
        techProviderId: ZK_TECH_PROVIDER_BM_ID,
        recommendedPath,
        pathExplanations: {
          PARTNER_COEXISTENCE: {
            title: "Path A: Zero-Downtime Partner WABA Coexistence (Recommended)",
            description: "Links client WABA to Zkandhavel Infotech Tech Provider without moving the phone number. 0 seconds downtime, no OTP verification needed, templates and quality ratings preserved.",
            readyToLink: Boolean(metaWabaDetails?.id && metaPhoneDetails?.id),
          },
          CROSS_WABA_TRANSFER: {
            title: "Path B: Cross-BSP Number Transfer",
            description: "Moves the phone number out of an existing 3rd-party WABA into Zkandhavel Infotech's WABA using Meta's official migration API. Requires SMS OTP verification.",
            readyToTransfer: true,
          },
        },
        deepLinks: {
          partnerAssign: input.businessId
            ? `https://business.facebook.com/latest/settings/partners?business_id=${input.businessId}`
            : `https://business.facebook.com/latest/settings/partners`,
          wabaSettings: input.wabaId
            ? `https://business.facebook.com/wa/manage/phone-numbers/?waba_id=${input.wabaId}`
            : `https://business.facebook.com/wa/manage/home/`,
        },
      })
    }

    // =========================================================================
    // ACTION 2: ZERO-DOWNTIME PARTNER COEXISTENCE LINKING
    // =========================================================================
    if (input.action === "partner_link") {
      const cleanNumber = input.phoneNumber.replace(/[\s\-\(\)\+]/g, "")

      // 1. Locate or create WABA record in ZKWAConnect database
      let waba = await prisma.waba.findFirst({
        where: {
          organizationId: targetOrgId,
          wabaId: input.targetWabaId,
        },
      })

      if (!waba) {
        waba = await prisma.waba.create({
          data: {
            organizationId: targetOrgId,
            wabaId: input.targetWabaId,
            name: input.displayName || `Migrated WABA ${input.targetWabaId}`,
            status: "CONNECTED",
          },
        })
      }

      // 2. Locate or create PhoneNumber record in ZKWAConnect database
      let phone = await prisma.phoneNumber.findFirst({
        where: {
          OR: [{ phoneNumberId: input.targetPhoneId }, { phoneNumber: cleanNumber }],
        },
      })

      if (phone) {
        phone = await prisma.phoneNumber.update({
          where: { id: phone.id },
          data: {
            wabaId: waba.id,
            phoneNumberId: input.targetPhoneId,
            phoneNumber: cleanNumber,
            displayName: input.displayName || phone.displayName || cleanNumber,
            status: "CONNECTED",
          },
        })
      } else {
        phone = await prisma.phoneNumber.create({
          data: {
            wabaId: waba.id,
            phoneNumberId: input.targetPhoneId,
            phoneNumber: cleanNumber,
            displayName: input.displayName || cleanNumber,
            status: "CONNECTED",
          },
        })
      }

      // 3. Assign ZK Tech Provider as Partner on WABA with MANAGE tasks (Credit Line & WABA Management)
      const partnerResult = await assignWabaPartner(input.targetWabaId, ZK_TECH_PROVIDER_BM_ID, accessToken)

      // 4. Evict legacy BSP apps (e.g. AiSensy) from hijacking webhooks
      const evictionResult = await evictLegacyBspApps(input.targetWabaId, accessToken)

      // 5. Subscribe ZKWAConnect Meta Webhooks for this WABA
      try {
        await subscribeWaba(input.targetWabaId, accessToken)
      } catch (subErr) {
        console.warn("[MIGRATION_WEBHOOK_SUBSCRIBE_NOTE]", subErr)
      }

      // 6. Automatically synchronize all approved message templates into local database
      const syncResult = await syncWabaTemplates(targetOrgId, input.targetWabaId, accessToken)

      // 7. Attempt automatic 2-step verification registration with standard PIN (123456)
      let pinResetRequired = false
      let alreadyRegistered = false
      try {
        await metaGraph<{ success?: boolean }>(
          `${input.targetPhoneId}/register`,
          accessToken,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              pin: "123456",
            }),
          }
        )
      } catch (regErr: any) {
        const errMsg = (regErr?.message || "").toLowerCase()
        if (regErr?.code === 133010 || errMsg.includes("133010") || errMsg.includes("pin")) {
          pinResetRequired = true
        } else if (regErr?.code === 133006 || errMsg.includes("already registered")) {
          alreadyRegistered = true
        } else {
          console.warn("[MIGRATION_AUTO_REGISTER_NOTE]", regErr?.message || regErr)
        }
      }

      // 8. Log Migration Audit Event
      await prisma.webhookEvent.create({
        data: {
          organizationId: targetOrgId,
          wabaId: input.targetWabaId,
          eventType: "MIGRATION_PARTNER_LINKED",
          externalEventId: input.targetPhoneId,
          payload: {
            method: "ZERO_DOWNTIME_COEXISTENCE",
            phone: cleanNumber,
            wabaId: input.targetWabaId,
            phoneId: input.targetPhoneId,
            techProviderId: ZK_TECH_PROVIDER_BM_ID,
            partnerAssigned: partnerResult.success,
            evictedApps: evictionResult.evicted,
            syncedTemplatesCount: syncResult.count,
            pinResetRequired,
            alreadyRegistered,
            migratedAt: new Date().toISOString(),
          },
          status: "PROCESSED",
          processedAt: new Date(),
        },
      })

      return NextResponse.json({
        ok: true,
        message: `✓ Number +${cleanNumber} successfully migrated to Zkandhavel Infotech Tech Provider with zero downtime!`,
        wabaId: waba.wabaId,
        phoneNumberId: phone.phoneNumberId,
        status: "CONNECTED",
        partnerAssigned: partnerResult.success,
        evictedLegacyApps: evictionResult.evicted,
        syncedTemplatesCount: syncResult.count,
        pinResetRequired,
        alreadyRegistered,
      })
    }

    // =========================================================================
    // ACTION 3: REQUEST OTP FOR CROSS-WABA NUMBER TRANSFER
    // =========================================================================
    if (input.action === "request_otp") {
      const cleanNumber = input.phoneNumber.replace(/[\s\-\(\)\+]/g, "")
      const cc = input.countryCode.replace(/\D/g, "")
      const rawNumber = cleanNumber.startsWith(cc) ? cleanNumber.slice(cc.length) : cleanNumber

      // Call Meta Graph API to add number with migrate_phone_number flag
      const result = await metaGraph<{ id: string }>(
        `${input.targetWabaId}/phone_numbers`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cc,
            phone_number: rawNumber,
            verified_name: input.displayName,
            migrate_phone_number: true,
          }),
        }
      )

      const phoneNumberId = result?.id

      if (!phoneNumberId) {
        return NextResponse.json(
          { error: "Meta did not return a valid Phone Number ID for migration." },
          { status: 400 }
        )
      }

      // Trigger verification code (SMS or Voice)
      await metaGraph(
        `${phoneNumberId}/request_code`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code_method: input.codeMethod,
            language: "en",
          }),
        }
      )

      return NextResponse.json({
        ok: true,
        message: `✓ Verification code sent via ${input.codeMethod} to +${cleanNumber}! Enter the 6-digit code to complete transfer.`,
        phoneNumberId,
        phone: cleanNumber,
      })
    }

    // =========================================================================
    // ACTION 4: VERIFY OTP & PROVISION 2-STEP PIN
    // =========================================================================
    if (input.action === "verify_otp") {
      // 1. Verify code on Meta
      await metaGraph(
        `${input.phoneNumberId}/verify_code`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: input.code }),
        }
      )

      // 2. Register phone with 2-Step PIN
      await metaGraph(
        `${input.phoneNumberId}/register`,
        accessToken,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            pin: input.pin,
          }),
        }
      )

      // 3. Update database record to CONNECTED
      const phone = await prisma.phoneNumber.findFirst({
        where: {
          OR: [{ phoneNumberId: input.phoneNumberId }, { id: input.phoneNumberId }],
        },
      })

      if (phone) {
        await prisma.phoneNumber.update({
          where: { id: phone.id },
          data: { status: "CONNECTED" },
        })
      }

      return NextResponse.json({
        ok: true,
        message: "✓ Phone number successfully verified, 2-Step PIN registered, and transferred to ZKWAConnect!",
        phoneNumberId: input.phoneNumberId,
        status: "CONNECTED",
      })
    }

    // =========================================================================
    // ACTION 5: CREATE BRAND NEW WABA DIRECTLY UNDER BUSINESS PORTFOLIO
    // =========================================================================
    if (input.action === "create_waba") {
      const conn = await prisma.metaConnection.findFirst({
        where: { organizationId: targetOrgId, status: "CONNECTED" },
        orderBy: { updatedAt: "desc" },
      })
      const targetBizId = input.businessId?.trim() || conn?.businessManagerId || ZK_TECH_PROVIDER_BM_ID

      try {
        const createRes = await metaGraph<{ id: string }>(
          `${targetBizId}/owned_whatsapp_business_accounts`,
          accessToken,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: input.name.trim(),
              currency: input.currency || "INR",
              timezone_id: input.timezoneId || "1",
            }),
          }
        )

        const newWabaId = createRes?.id
        if (!newWabaId) {
          throw new Error("Meta Graph API did not return a valid WABA ID.")
        }

        // Subscribe our Meta App to this new WABA so webhooks are delivered
        await subscribeWaba(newWabaId, accessToken).catch((subErr) => {
          console.warn("[SUBSCRIBE_NEW_WABA_WARN]", subErr)
        })

        // Also assign ZK Tech Provider partner if created under a client business
        if (targetBizId !== ZK_TECH_PROVIDER_BM_ID) {
          await assignWabaPartner(newWabaId, ZK_TECH_PROVIDER_BM_ID, accessToken).catch(() => {})
        }

        // Save to Database
        let waba = await prisma.waba.findFirst({
          where: { organizationId: targetOrgId, wabaId: newWabaId },
        })

        if (!waba) {
          waba = await prisma.waba.create({
            data: {
              organizationId: targetOrgId,
              wabaId: newWabaId,
              name: input.name.trim(),
              status: "CONNECTED",
              metaBusinessId: targetBizId,
            },
          })
        }

        return NextResponse.json({
          ok: true,
          wabaId: newWabaId,
          businessId: targetBizId,
          name: input.name.trim(),
          message: `✓ Successfully created new WhatsApp Business Account in Meta: "${input.name}" (WABA ID: ${newWabaId}) under Portfolio ${targetBizId}!`,
        })
      } catch (err: any) {
        return NextResponse.json(
          {
            error: err.message || "Failed to create WABA in Meta. Check portfolio permissions.",
            details: "Ensure your Meta token has whatsapp_business_management and business_management permissions.",
          },
          { status: 400 }
        )
      }
    }

    // =========================================================================
    // ACTION 6: CREATE / REGISTER PHONE NUMBER UNDER WABA
    // =========================================================================
    if (input.action === "create_phone") {
      const cleanNumber = input.phoneNumber.replace(/[\s\-\(\)\+]/g, "")
      try {
        const addPhoneRes = await metaGraph<{ id: string }>(
          `${input.wabaId}/phone_numbers`,
          accessToken,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              cc: input.countryCode || "91",
              phone_number: cleanNumber,
              verified_name: input.displayName || cleanNumber,
            }),
          }
        )

        const newPhoneId = addPhoneRes?.id
        if (!newPhoneId) {
          throw new Error("Meta Graph API did not return a valid Phone Number ID.")
        }

        // Register two-step verification PIN with Meta
        if (input.pin) {
          await metaGraph(
            `${newPhoneId}/register`,
            accessToken,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                messaging_product: "whatsapp",
                pin: input.pin,
              }),
            }
          ).catch((regErr) => {
            console.warn("[REGISTER_PIN_WARN]", regErr)
          })
        }

        // Save phone number to database
        const wabaRecord = await prisma.waba.findFirst({
          where: { organizationId: targetOrgId, wabaId: input.wabaId },
        })

        if (wabaRecord) {
          await prisma.phoneNumber.upsert({
            where: { phoneNumberId: newPhoneId },
            create: {
              wabaId: wabaRecord.id,
              phoneNumberId: newPhoneId,
              phoneNumber: cleanNumber,
              displayName: input.displayName || cleanNumber,
              status: "CONNECTED",
            },
            update: {
              wabaId: wabaRecord.id,
              phoneNumber: cleanNumber,
              displayName: input.displayName || cleanNumber,
              status: "CONNECTED",
            },
          })
        }

        return NextResponse.json({
          ok: true,
          phoneId: newPhoneId,
          wabaId: input.wabaId,
          message: `✓ Successfully provisioned Phone Number ID: ${newPhoneId} under WABA ${input.wabaId}!`,
        })
      } catch (err: any) {
        return NextResponse.json(
          {
            error: err.message || "Failed to provision Phone Number in Meta.",
          },
          { status: 400 }
        )
      }
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 })
  } catch (error: any) {
    console.error("[MIGRATION_API_ERROR]", error)
    return NextResponse.json(
      {
        error: error?.message || "Migration operation failed.",
      },
      { status: 500 }
    )
  }
}
