import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { metaLoginConfig } from "@/lib/meta/config"
import { exchangeCode, saveMetaConnection } from "@/lib/meta/connection"
import { subscribeWaba } from "@/lib/meta/waba"
import { activateWaba } from "@/lib/onboarding/activate-waba"
import { recordLifecycleLog } from "@/lib/whatsapp/lifecycle"
import { sanitizeMetaError } from "@/lib/whatsapp/error-sanitizer"
import { embeddedSignupSelectionError, WHATSAPP_CONNECTION_SCOPES } from "@/lib/meta/connection-policy"

export const runtime = "nodejs"

const schema = z.object({
  code: z.string().min(10).max(2000).optional(),
  wabaId: z.string().regex(/^\d{5,30}$/).nullable().optional(),
  phoneNumberId: z.string().regex(/^\d{5,30}$/).nullable().optional(),
  businessId: z.string().regex(/^\d{5,30}$/).nullable().optional(),
  isOnBizApp: z.boolean().optional(),
  messagingAccountIds: z.array(z.string().regex(/^\d{5,30}$/)).max(10).optional(),
  registrationPin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN.").optional(),
  sessionId: z.string().optional(),
})

type MetaWaba = {
  id: string
  name: string
  currency?: string
  timezone_id?: string
  owner_business_info?: { id?: string; name?: string }
}

type MetaPhone = {
  id: string
  display_phone_number: string
  verified_name?: string
  code_verification_status?: string
  quality_rating?: string
  status?: string
}

// POST /api/whatsapp/onboarding/callback
// Handles completed Embedded Signup v5 callback, exchanges credentials, provisions WABA & Phone ID.
export async function POST(request: Request) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized. Please sign in to continue." }, { status: 401 })
    }

    if (!(await metaLoginConfig()).ready) {
      return NextResponse.json({ error: "Facebook Login is not configured on this server." }, { status: 409 })
    }

    const input = schema.parse(await request.json())

    // 1. Token Exchange if auth code provided
    let accessToken: string | null = null
    let expiresIn: number | undefined
    if (input.code) {
      const token = await exchangeCode(input.code)
      accessToken = token.accessToken
      expiresIn = token.expiresIn
    } else {
      accessToken = await getMetaAccessToken(organizationId)
    }

    if (!accessToken) {
      return NextResponse.json(
        { error: "No active Meta authorization token found. Please restart Facebook login.", status: "ACTION_REQUIRED" },
        { status: 400 }
      )
    }

    let targetWabaId = input.wabaId || null
    let targetPhoneId = input.phoneNumberId || null

    // A login may authorize several portfolios and WABAs. Never silently pick the
    // first asset returned by Graph: the customer must explicitly select the WABA
    // in the asset-selection step before this callback can provision it.
    if (!targetWabaId) {
      if (input.code) {
        await saveMetaConnection(organizationId, { accessToken, expiresIn }, { authorizationPurpose: "WHATSAPP", requiredScopes: WHATSAPP_CONNECTION_SCOPES })
        await recordLifecycleLog({ organizationId, eventType: "TOKEN_EXCHANGED", statusTo: "BUSINESS_SELECTION",
          sanitizedMessage: "Facebook authorization was saved securely; a WhatsApp account still needs to be selected." })
      }
      return NextResponse.json({
        ok: true,
        status: "WABA_CREATION_PENDING",
        redirect: "/onboarding",
        message: "Meta authorization succeeded. Select the Business Portfolio and WhatsApp account you want to connect before phone setup.",
      })
    }

    // 3. Retrieve WABA details from Meta Graph API
    const waba = await metaGraph<MetaWaba>(
      `${targetWabaId}?fields=id,name,currency,timezone_id,owner_business_info`,
      accessToken
    )
    const selectedBusinessId = input.businessId || waba.owner_business_info?.id || null
    if (input.businessId && waba.owner_business_info?.id && input.businessId !== waba.owner_business_info.id)
      return NextResponse.json({ error: "The selected Business Portfolio does not own the WhatsApp account returned by Meta." }, { status: 403 })

    // Ensure WABA is not hijacked across organizations
    const existing = await prisma.waba.findUnique({ where: { wabaId: waba.id } })
    if (existing && existing.organizationId !== organizationId) {
      return NextResponse.json(
        { error: "This WhatsApp Business Account is assigned to another workspace. Ask a Super Admin to disable it there and assign it to this workspace from Admin → Onboarding → WhatsApp Number Ownership.", status: "FAILED" },
        { status: 409 }
      )
    }

    if (!targetPhoneId) {
      const phoneList = await metaGraph<{ data?: { id: string }[] }>(`${waba.id}/phone_numbers?fields=id&limit=100`, accessToken)
      targetPhoneId = phoneList.data?.[0]?.id || null
    }

    if (targetPhoneId) {
      const selectedPhones = await metaGraph<{ data?: Array<{ id: string }> }>(`${waba.id}/phone_numbers?fields=id&limit=100`, accessToken)
      if (!(selectedPhones.data || []).some(item => item.id === targetPhoneId))
        return NextResponse.json({ error: "The selected phone number is not part of the WhatsApp account returned by Meta." }, { status: 403 })
      const currentPhone = await prisma.phoneNumber.findUnique({ where: { phoneNumberId: targetPhoneId }, select: { waba: { select: { organizationId: true } } } })
      if (currentPhone && currentPhone.waba.organizationId !== organizationId)
        return NextResponse.json({ error: "This phone number is linked to another workspace." }, { status: 409 })
    }

    if (input.code) {
      await saveMetaConnection(organizationId, { accessToken, expiresIn }, { authorizationPurpose: "WHATSAPP", requiredScopes: WHATSAPP_CONNECTION_SCOPES })
      await recordLifecycleLog({
        organizationId,
        eventType: "TOKEN_EXCHANGED",
        statusTo: "META_AUTH_PENDING",
        sanitizedMessage: "Facebook OAuth token exchanged and encrypted.",
      })
    }

    // Activate WABA against tenant
    const activation = await activateWaba({
      organizationId,
      businessId: selectedBusinessId,
      waba,
      accessToken,
    })

    await recordLifecycleLog({
      organizationId,
      eventType: "WABA_ACTIVATED",
      statusTo: "PHONE_NUMBER_PENDING",
      sanitizedMessage: `WhatsApp Business Account ${waba.name} (WABA ID: ${waba.id}) connected.`,
    })

    const warnings: string[] = []
    if (activation.welcomeTemplateWarning) warnings.push(`Welcome template submission pending: ${activation.welcomeTemplateWarning}`)

    // 4. Subscribe to Webhook events
    try {
      await subscribeWaba(waba.id, accessToken)
      await recordLifecycleLog({
        organizationId,
        eventType: "WEBHOOK_SUBSCRIBED",
        statusTo: "PHONE_NUMBER_PENDING",
        sanitizedMessage: `Meta Webhook events subscribed for WABA ${waba.id}.`,
      })
    } catch (err: any) {
      warnings.push(`Webhook subscription pending (${err?.message || "retry in settings"}).`)
    }

    // 5. Retrieve and Register Phone Number via Cloud API
    let phoneRecord: MetaPhone | null = null
    let registeredSuccess = false

    if (targetPhoneId) {
      try {
        phoneRecord = await metaGraph<MetaPhone>(
          `${targetPhoneId}?fields=id,display_phone_number,verified_name,code_verification_status,quality_rating,status`,
          accessToken
        )

        if (phoneRecord) {
          const savedWaba = await prisma.waba.findUniqueOrThrow({ where: { wabaId: waba.id } })

          // Never register a customer number with a product-wide default PIN.
          // The customer supplies their chosen PIN in the phone registration step.
          registeredSuccess = phoneRecord.status === "CONNECTED"
          if (input.registrationPin && !registeredSuccess) {
            try {
              await metaGraph<{ success?: boolean }>(`${phoneRecord.id}/register`, accessToken, {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ messaging_product: "whatsapp", pin: input.registrationPin }),
              })
              registeredSuccess = true
            } catch (error) {
              warnings.push(`Phone registration is still pending: ${sanitizeMetaError(error).clientMessage}`)
            }
          }

          const phoneStatus = registeredSuccess ? "CONNECTED" : "PENDING"
          const verificationStatus = phoneRecord.code_verification_status === "VERIFIED" ? "VERIFIED" : "CODE_VERIFIED"

          const currentPhone = await prisma.phoneNumber.findUnique({ where: { phoneNumberId: phoneRecord.id }, select: { id: true, wabaId: true } })
          if (currentPhone && currentPhone.wabaId !== savedWaba.id) {
            warnings.push("Phone number is already assigned to another workspace or WABA. No local phone changes were made.")
          } else {
            let phoneSaved = true
            if (currentPhone) {
              const changed = await prisma.phoneNumber.updateMany({
                where: { id: currentPhone.id, wabaId: savedWaba.id, waba: { organizationId } },
                data: { phoneNumber: phoneRecord.display_phone_number, displayName: phoneRecord.verified_name || waba.name,
                  status: phoneStatus, verificationStatus, qualityRating: phoneRecord.quality_rating || "UNKNOWN" },
              })
              phoneSaved = changed.count === 1
            } else {
              await prisma.phoneNumber.create({ data: { wabaId: savedWaba.id, phoneNumberId: phoneRecord.id,
                phoneNumber: phoneRecord.display_phone_number, displayName: phoneRecord.verified_name || waba.name,
                status: phoneStatus, verificationStatus, qualityRating: phoneRecord.quality_rating || "UNKNOWN" } })
            }
            if (!phoneSaved) warnings.push("Phone ownership changed during Meta onboarding. Refresh and check the phone assignment.")

            if (phoneSaved && registeredSuccess) {
              await prisma.onboarding.updateMany({
                where: { organizationId },
                data: { phoneRegistered: true, phoneVerified: true, currentStep: "COMPLETED", status: "COMPLETED", completedAt: new Date() },
              })
            }

            if (phoneSaved) await recordLifecycleLog({
              organizationId,
              eventType: registeredSuccess ? "PHONE_REGISTERED" : "REGISTRATION_PENDING",
              statusTo: registeredSuccess ? "CONNECTED" : "REGISTRATION_PENDING",
              sanitizedMessage: registeredSuccess
                ? `Phone ${phoneRecord.display_phone_number} successfully registered via Cloud API.`
                : `Phone ${phoneRecord.display_phone_number} verified via OTP. Final PIN activation pending.`,
            })
          }
        }
      } catch (err: any) {
        warnings.push(`Phone number sync note: ${err?.message || "requires manual registration PIN"}`)
      }
    }

    // 6. Zero-copy agency partner linking for Zkandhavel Infotech
    const agencyPartnerId = process.env.META_AGENCY_BUSINESS_ID || ""
    const clientBizId = waba.owner_business_info?.id
    if (clientBizId && agencyPartnerId) {
      try {
        await metaGraph<{ success?: boolean }>(
          `${clientBizId}/agencies`,
          accessToken,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              business: agencyPartnerId,
              permitted_tasks: ["MANAGE", "CREATE_CONTENT", "MESSAGING", "MODERATE", "ADVERTISE", "ANALYZE"],
            }),
          }
        )
      } catch {
        // Non-blocking partner note
      }
    }

    const finalStatus = registeredSuccess ? "CONNECTED" : "REGISTRATION_PENDING"
    if (input.isOnBizApp) {
      await prisma.onboarding.updateMany({ where: { organizationId }, data: {
        coexistenceStatus: "ON_BIZ_APP", coexistenceCheckedAt: new Date(),
      } })
    }

    return NextResponse.json({
      ok: true,
      status: finalStatus,
      waba: {
        id: waba.id,
        name: waba.name,
        businessId: waba.owner_business_info?.id || null,
        businessName: waba.owner_business_info?.name || null,
      },
      phone: phoneRecord
        ? {
            id: phoneRecord.id,
            phoneNumber: phoneRecord.display_phone_number,
            displayName: phoneRecord.verified_name || waba.name,
            registered: registeredSuccess,
            qualityRating: phoneRecord.quality_rating || "PENDING",
          }
        : null,
      warnings,
      welcomeTemplate: activation.welcomeTemplateStatus ? { status: activation.welcomeTemplateStatus } : null,
      message: registeredSuccess
        ? `WhatsApp Number ${phoneRecord?.display_phone_number || ""} is fully connected and ready to send messages!`
        : "WABA connected. Phone registration pending.",
    })
  } catch (error: any) {
    console.error("[WHATSAPP_ONBOARDING_CALLBACK_ERROR]", error)
    const sanitized = sanitizeMetaError(error)
    try {
      const organizationId = await getOnboardingOrganizationId()
      if (organizationId) {
        await recordLifecycleLog({
          organizationId,
          eventType: "CALLBACK_ERROR",
          statusTo: sanitized.suggestedStatus || "FAILED",
          rawError: error,
          sanitizedMessage: sanitized.clientMessage,
        })
      }
    } catch {}

    return NextResponse.json(
      {
        error: sanitized.clientMessage || error?.message || "Failed to process onboarding callback.",
        title: sanitized.title,
        status: sanitized.suggestedStatus || "FAILED",
        actionLabel: sanitized.actionLabel,
        actionUrl: sanitized.actionUrl,
      },
      { status: 500 }
    )
  }
}
