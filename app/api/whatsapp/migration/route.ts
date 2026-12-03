import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { subscribeWaba, assignWabaPartner } from "@/lib/meta/waba"
import { syncWabaTemplates } from "@/lib/whatsapp/template-sync"

export const runtime = "nodejs"

const ZK_TECH_PROVIDER_BM_ID = process.env.META_AGENCY_BUSINESS_ID || ""

const precheckSchema = z.object({
  action: z.literal("precheck"),
  phone: z.string().min(8).max(20),
  wabaId: z.string().optional(),
  businessId: z.string().optional(),
  currentBsp: z.string().optional().default("OTHER"),
  countryCode: z.string().regex(/^\d{1,4}$/).default("91"),
})

// Coexistence is enabled only by Meta's official Embedded Signup configuration.
// It is not a number-transfer or partner-assignment API operation.
const coexistenceCheckSchema = z.object({
  action: z.literal("coexistence_check"),
  phone: z.string().min(8).max(20),
  ownerAuthorized: z.literal(true),
  businessAppStillActive: z.literal(true),
})

const partnerLinkSchema = z.object({
  action: z.literal("partner_link"),
  targetWabaId: z.string().min(5),
  targetPhoneId: z.string().min(5),
  phoneNumber: z.string().min(8),
  displayName: z.string().optional(),
  pin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN."),
  confirmPartnerLink: z.literal(true),
})

const requestOtpSchema = z.object({
  action: z.literal("request_otp"),
  targetWabaId: z.string().min(5),
  phoneNumber: z.string().min(8),
  countryCode: z.string().default("91"),
  displayName: z.string().default("WhatsApp Business"),
  codeMethod: z.enum(["SMS", "VOICE"]).default("SMS"),
  confirmTransfer: z.literal(true),
})

const verifyOtpSchema = z.object({
  action: z.literal("verify_otp"),
  phoneNumberId: z.string().min(5),
  code: z.string().min(4).max(10),
  pin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN."),
})

const createWabaSchema = z.object({
  action: z.literal("create_waba"),
  name: z.string().min(2),
  businessId: z.string().optional(),
  currency: z.string().default("INR"),
  timezoneId: z.string().default("1"),
})

const createPhoneSchema = z.object({
  action: z.literal("create_phone"),
  wabaId: z.string().min(5),
  phoneNumber: z.string().min(8),
  countryCode: z.string().default("91"),
  displayName: z.string().min(2),
  pin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN."),
})

const requestSchema = z.discriminatedUnion("action", [
  precheckSchema,
  coexistenceCheckSchema,
  partnerLinkSchema,
  requestOtpSchema,
  verifyOtpSchema,
  createWabaSchema,
  createPhoneSchema,
])

// GET /api/whatsapp/migration
// Returns preset client profiles and migration diagnostic capabilities
export async function GET() {
  const organizationId = await getOnboardingOrganizationId()
  if (!organizationId) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })

  return NextResponse.json({
    ok: true,
    techProvider: {
      name: "Zkandhavel Infotech Private Limited",
      businessId: ZK_TECH_PROVIDER_BM_ID,
      role: "Meta Tech Provider / Solution Provider",
    },
    presets: [],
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
    const activeOrgId = (await getOnboardingOrganizationId()) || ""

    const body = await request.json()
    const input = requestSchema.parse(body)
    const targetOrgId = activeOrgId

    if (!targetOrgId) {
      return NextResponse.json({ error: "No target organization workspace selected." }, { status: 400 })
    }
    if (input.action === "coexistence_check") {
      const cleanPhone = input.phone.replace(/[\s\-\(\)\+]/g, "")
      const configId = process.env.META_COEXISTENCE_CONFIG_ID || ""
      const embeddedSignupReady = Boolean(process.env.META_APP_ID && configId)
      await prisma.onboarding.updateMany({
        where: { organizationId: targetOrgId },
        data: {
          migrationPhone: cleanPhone,
          migrationStatus: "COEXISTENCE_CHECKED",
          migrationAuthorizedAt: new Date(),
          coexistenceStatus: embeddedSignupReady ? "READY_FOR_EMBEDDED_SIGNUP" : "CONFIGURATION_REQUIRED",
          coexistenceCheckedAt: new Date(),
          coexistenceSyncStatus: "META_DECIDES_AFTER_SIGNUP",
        },
      })
      await prisma.webhookEvent.create({
        data: {
          organizationId: targetOrgId,
          eventType: "BUSINESS_APP_COEXISTENCE_CHECKED",
          payload: { phone: cleanPhone, ownerAuthorized: true, businessAppStillActive: true, embeddedSignupReady },
          status: "PROCESSED",
          processedAt: new Date(),
        },
      })
      return NextResponse.json({
        ok: true,
        status: embeddedSignupReady ? "READY_FOR_EMBEDDED_SIGNUP" : "CONFIGURATION_REQUIRED",
        embeddedSignupReady,
        message: embeddedSignupReady
          ? "Your Business App remains active. Continue with the official Meta Embedded Signup coexistence option; ZKWAConnect will not transfer or deregister the number."
          : "Coexistence is recorded, but this platform's Meta Embedded Signup configuration is not ready. An administrator must configure the approved coexistence configuration ID.",
        nextStep: embeddedSignupReady ? "/onboarding/meta-connect" : "/admin/meta-setup",
        limitations: [
          "Eligibility and available history/contact sync are decided by Meta during Embedded Signup.",
          "Do not delete or deregister the WhatsApp Business App account.",
          "If Meta does not offer coexistence, use a separately authorized migration path instead.",
        ],
      })
    }

    if (!ZK_TECH_PROVIDER_BM_ID)
      return NextResponse.json({ error: "Existing-WABA migration is unavailable until META_AGENCY_BUSINESS_ID is configured." }, { status: 503 })

    const onboarding = await prisma.onboarding.findUnique({ where: { organizationId: targetOrgId } })
    if (input.action === "partner_link" && ["PARTNER_LINKED", "COMPLETED"].includes(onboarding?.migrationStatus || ""))
      return NextResponse.json({ error: "This migration has already been linked. Refresh the onboarding status instead of repeating it." }, { status: 409 })
    if (input.action === "request_otp" && onboarding?.migrationStatus === "OTP_SENT" && onboarding.updatedAt > new Date(Date.now() - 5 * 60_000))
      return NextResponse.json({ error: "A migration code was recently sent. Wait five minutes before requesting another." }, { status: 429 })
    if (input.action === "verify_otp" && onboarding?.migrationStatus === "COMPLETED")
      return NextResponse.json({ ok: true, status: "CONNECTED", message: "This migration is already complete." })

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
      const cc = input.countryCode
      const nationalNumber = cleanNumber.startsWith(cc) ? cleanNumber.slice(cc.length) : cleanNumber

      // 1. Check if number is already in database
      const existingInDb = await prisma.phoneNumber.findFirst({
        where: {
          OR: [{ phoneNumber: cleanNumber }, { phoneNumber: `+${cleanNumber}` }],
        },
        include: { waba: { select: { organizationId: true } } },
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

      // 3. Check whether the configured Tech Provider has partner access.
      if (input.businessId) {
        try {
          const agencies = await metaGraph<{ data: any[] }>(
            `${input.businessId}/agencies?fields=id,name`,
            accessToken
          )
          isPartnerLinked = Boolean(agencies.data?.some(a => a.id === ZK_TECH_PROVIDER_BM_ID))
        } catch (_) {}
      }

      const hasExistingWaba = Boolean(input.wabaId && metaWabaDetails?.id)
      const recommendedPath = hasExistingWaba ? "EXISTING_WABA_MIGRATION" : "CROSS_WABA_TRANSFER"

      return NextResponse.json({
        ok: true,
        phone: cleanNumber,
        formattedPhone: `+${cc} ${nationalNumber}`,
        existingInDb: existingInDb
          ? {
              id: existingInDb.id,
              organization: existingInDb.waba?.organizationId === targetOrgId ? "this workspace" : "another workspace",
              status: existingInDb.status,
            }
          : null,
        metaWaba: metaWabaDetails,
        metaPhone: metaPhoneDetails,
        isPartnerLinked,
        techProviderId: ZK_TECH_PROVIDER_BM_ID,
        recommendedPath,
        pathExplanations: {
          EXISTING_WABA_MIGRATION: {
            title: "Path A: Existing WABA partner access or migration",
            description: "This is not WhatsApp Business App coexistence. It manages access to an existing Cloud API WABA. Existing provider access remains unchanged until a separately approved cutover.",
            readyToLink: Boolean(metaWabaDetails?.id && metaPhoneDetails?.id),
          },
          CROSS_WABA_TRANSFER: {
            title: "Path B: Cross-BSP Number Transfer",
            description: "Transfers an eligible phone number to the selected WABA through Meta. Requires owner authorization and SMS or voice verification and may involve a brief cutover.",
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
      const metaPhones = await metaGraph<{ data: { id: string; display_phone_number?: string }[] }>(
        `${input.targetWabaId}/phone_numbers?fields=id,display_phone_number`, accessToken
      )
      if (!metaPhones.data?.some(item => item.id === input.targetPhoneId))
        return NextResponse.json({ error: "The selected phone does not belong to the selected WABA." }, { status: 400 })
      const claimedWaba = await prisma.waba.findUnique({ where: { wabaId: input.targetWabaId } })
      if (claimedWaba && claimedWaba.organizationId !== targetOrgId)
        return NextResponse.json({ error: "This WABA belongs to another workspace." }, { status: 409 })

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
            status: "PENDING",
          },
        })
      }

      // 2. Locate or create PhoneNumber record in ZKWAConnect database
      const existingPhone = await prisma.phoneNumber.findFirst({
        where: {
          OR: [{ phoneNumberId: input.targetPhoneId }, { phoneNumber: cleanNumber }],
        },
        include: { waba: { select: { organizationId: true } } },
      })

      if (existingPhone && existingPhone.waba.organizationId !== targetOrgId)
        return NextResponse.json({ error: "This phone number belongs to another workspace." }, { status: 409 })

      const phone = existingPhone
        ? await prisma.phoneNumber.update({
          where: { id: existingPhone.id },
          data: {
            wabaId: waba.id,
            phoneNumberId: input.targetPhoneId,
            phoneNumber: cleanNumber,
            displayName: input.displayName || existingPhone.displayName || cleanNumber,
            status: "PENDING",
          },
        })
        : await prisma.phoneNumber.create({
          data: {
            wabaId: waba.id,
            phoneNumberId: input.targetPhoneId,
            phoneNumber: cleanNumber,
            displayName: input.displayName || cleanNumber,
            status: "PENDING",
          },
        })

      // 3. Assign ZK Tech Provider as Partner on WABA with MANAGE tasks (Credit Line & WABA Management)
      const partnerResult = await assignWabaPartner(input.targetWabaId, ZK_TECH_PROVIDER_BM_ID, accessToken)

      // Existing provider apps are never removed automatically. Provider access
      // changes require a separate, audited administrator action after cutover.

      // 4. Subscribe ZKWAConnect Meta Webhooks for this WABA
      try {
        await subscribeWaba(input.targetWabaId, accessToken)
      } catch (subErr) {
        console.warn("[MIGRATION_WEBHOOK_SUBSCRIBE_NOTE]", subErr)
      }

      // 5. Automatically synchronize all approved message templates into local database
      const syncResult = await syncWabaTemplates(targetOrgId, input.targetWabaId, accessToken)

      // 6. Register using the customer-selected two-step verification PIN.
      let pinResetRequired = false
      let alreadyRegistered = false
      let registeredNow = false
      try {
        await metaGraph<{ success?: boolean }>(
          `${input.targetPhoneId}/register`,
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
        registeredNow = true
      } catch (regErr: any) {
        const errMsg = (regErr?.message || "").toLowerCase()
        if (regErr?.code === 133010 || errMsg.includes("133010") || errMsg.includes("pin")) {
          pinResetRequired = true
        } else if (regErr?.code === 133006 || errMsg.includes("already registered")) {
          alreadyRegistered = true
        } else {
          throw regErr
        }
      }
      const phoneReady = registeredNow || alreadyRegistered

      // 7. Log Migration Audit Event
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
            evictedApps: [],
            syncedTemplatesCount: syncResult.count,
            pinResetRequired,
            alreadyRegistered,
            migratedAt: new Date().toISOString(),
          },
          status: "PROCESSED",
          processedAt: new Date(),
        },
      })
      await prisma.$transaction([
        prisma.waba.update({ where: { id: waba.id }, data: { status: "CONNECTED" } }),
        prisma.phoneNumber.update({ where: { id: phone.id }, data: { status: phoneReady ? "CONNECTED" : "PENDING", verificationStatus: phoneReady ? "VERIFIED" : "PIN_REQUIRED" } }),
        prisma.onboarding.updateMany({ where: { organizationId: targetOrgId }, data: {
          migrationStatus: "PARTNER_LINKED", migrationAuthorizedAt: new Date(), wabaCreated: true,
          phoneRegistered: phoneReady, phoneVerified: phoneReady,
        } }),
      ])

      return NextResponse.json({
        ok: true,
        message: `Number +${cleanNumber} was linked to the Zkandhavel Infotech Tech Provider. Previous-provider access was left unchanged for a controlled cutover.`,
        wabaId: waba.wabaId,
        phoneNumberId: phone.phoneNumberId,
        status: phoneReady ? "CONNECTED" : "PIN_REQUIRED",
        partnerAssigned: partnerResult.success,
        evictedLegacyApps: [],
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
      const existingTargetWaba = await prisma.waba.findUnique({ where: { wabaId: input.targetWabaId } })
      if (existingTargetWaba && existingTargetWaba.organizationId !== targetOrgId)
        return NextResponse.json({ error: "This WABA belongs to another workspace." }, { status: 409 })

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

      const targetWaba = existingTargetWaba
        ? await prisma.waba.update({ where: { id: existingTargetWaba.id }, data: { status: "PENDING" } })
        : await prisma.waba.create({ data: { organizationId: targetOrgId, wabaId: input.targetWabaId, name: input.displayName, status: "PENDING" } })
      await prisma.phoneNumber.upsert({ where: { phoneNumberId }, create: {
        wabaId: targetWaba.id, phoneNumberId, phoneNumber: cleanNumber, displayName: input.displayName, countryCode: cc,
        status: "PENDING", verificationStatus: "CODE_REQUESTED",
      }, update: { wabaId: targetWaba.id, phoneNumber: cleanNumber, countryCode: cc, status: "PENDING", verificationStatus: "CODE_REQUESTED" } })
      await prisma.onboarding.updateMany({ where: { organizationId: targetOrgId }, data: {
        migrationStatus: "OTP_SENT", migrationAuthorizedAt: new Date(), wabaCreated: true, phoneRegistered: false, phoneVerified: false,
      } })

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
          waba: { organizationId: targetOrgId },
        },
      })

      if (!phone) return NextResponse.json({ error: "This migration phone does not belong to the active workspace." }, { status: 403 })
      await prisma.$transaction([
        prisma.phoneNumber.update({ where: { id: phone.id }, data: { status: "CONNECTED", verificationStatus: "VERIFIED" } }),
        prisma.waba.update({ where: { id: phone.wabaId }, data: { status: "CONNECTED" } }),
        prisma.onboarding.updateMany({ where: { organizationId: targetOrgId }, data: {
          migrationStatus: "COMPLETED", phoneRegistered: true, phoneVerified: true, currentStep: "PHONE_VERIFIED", status: "PHONE_VERIFIED",
        } }),
      ])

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
