import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { metaLoginConfig } from "@/lib/meta/config"
import { exchangeCode, saveMetaConnection } from "@/lib/meta/connection"
import { subscribeWaba } from "@/lib/meta/waba"
import { activateWaba } from "@/lib/onboarding/activate-waba"
import { embeddedSignupSelectionError, WHATSAPP_CONNECTION_SCOPES } from "@/lib/meta/connection-policy"

export const runtime = "nodejs"

const schema = z.object({
  code: z.string().min(10).max(2000),
  wabaId: z.string().regex(/^\d{5,30}$/).nullable().optional(),
  phoneNumberId: z.string().regex(/^\d{5,30}$/).nullable().optional(),
  businessId: z.string().regex(/^\d{5,30}$/).nullable().optional(),
  isOnBizApp: z.boolean().optional(),
  messagingAccountIds: z.array(z.string().regex(/^\d{5,30}$/)).max(10).optional(),
})

type MetaWaba = { id: string; name: string; currency?: string; timezone_id?: string; owner_business_info?: { id?: string; name?: string } }
type MetaPhone = { id: string; display_phone_number: string; verified_name?: string; code_verification_status?: string }

// Completes Meta's Embedded Signup: the popup returns an auth code plus the WABA and phone the business chose.
export async function POST(request: Request) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    if (!(await metaLoginConfig()).ready) return NextResponse.json({ error: "Facebook login isn't set up on this server yet." }, { status: 409 })
    const input = schema.parse(await request.json())
    if (!input.phoneNumberId) return NextResponse.json({
      error: "Meta did not return a verified phone number for this signup. Your existing connection was kept. Restart Embedded Signup and complete phone verification.",
    }, { status: 422 })

    const token = await exchangeCode(input.code)

    // v5 always returns messaging account IDs on FINISH. Do not replace a
    // working tenant token if the browser missed or sent an incomplete session event.
    if (!input.wabaId) return NextResponse.json({
      error: "Meta finished without returning a WhatsApp messaging account. Your existing connection was kept. Restart Embedded Signup or use Connect an existing WhatsApp account.",
    }, { status: 422 })

    const candidateWabaIds = [...new Set([input.wabaId, ...(input.messagingAccountIds || [])])]
    let waba: MetaWaba | null = null
    let phone: MetaPhone | null = null
    for (const candidateId of candidateWabaIds) {
      const candidate = await metaGraph<MetaWaba>(`${candidateId}?fields=id,name,currency,timezone_id,owner_business_info`, token.accessToken)
      if (input.phoneNumberId) {
        const candidatePhones = await metaGraph<{ data: Array<{ id: string }> }>(`${candidate.id}/phone_numbers?fields=id&limit=100`, token.accessToken)
        if (!candidatePhones.data.some(item => item.id === input.phoneNumberId)) continue
        waba = candidate
        phone = await metaGraph<MetaPhone>(`${input.phoneNumberId}?fields=id,display_phone_number,verified_name,code_verification_status`, token.accessToken)
        break
      }
      waba = candidate
      break
    }
    if (!waba || !phone) return NextResponse.json({ error: "Meta did not associate the verified phone number with a returned WhatsApp messaging account." }, { status: 403 })
    const selectedBusinessId = input.businessId || waba.owner_business_info?.id || null
    const selectionError = embeddedSignupSelectionError({ wabaId: waba.id, returnedWabaIds: candidateWabaIds,
      phoneNumberId: input.phoneNumberId, returnedPhoneNumberIds: [phone.id], selectedBusinessId,
      ownerBusinessId: waba.owner_business_info?.id || null })
    if (selectionError) return NextResponse.json({ error: selectionError }, { status: 403 })
    const existing = await prisma.waba.findUnique({ where: { wabaId: waba.id } })
    if (existing && existing.organizationId !== organizationId)
      return NextResponse.json({ error: "This WhatsApp account is already linked to another ZKWAConnect workspace." }, { status: 409 })
    if (phone) {
      const currentPhone = await prisma.phoneNumber.findUnique({ where: { phoneNumberId: phone.id }, select: { wabaId: true, waba: { select: { organizationId: true } } } })
      if (currentPhone && currentPhone.waba.organizationId !== organizationId)
        return NextResponse.json({ error: "This phone number is already linked to another ZKWAConnect workspace." }, { status: 409 })
      if (currentPhone && (!existing || currentPhone.wabaId !== existing.id))
        return NextResponse.json({ error: "This phone number is linked to a different WhatsApp account in this workspace." }, { status: 409 })
    }
    // Validate asset ownership before replacing a working tenant connection.
    await saveMetaConnection(organizationId, token, { authorizationPurpose: "WHATSAPP", loginConfigId: process.env.NEXT_PUBLIC_META_CONFIG_ID || undefined,
      requiredScopes: WHATSAPP_CONNECTION_SCOPES })
    const activation = await activateWaba({ organizationId, businessId: selectedBusinessId, waba, accessToken: token.accessToken })
    if (input.isOnBizApp) await prisma.onboarding.updateMany({ where: { organizationId }, data: {
      coexistenceStatus: "ON_BIZ_APP", coexistenceCheckedAt: new Date(),
    } })

    const warnings: string[] = []
    if (activation.welcomeTemplateWarning) warnings.push(`Welcome template submission pending: ${activation.welcomeTemplateWarning}`)
    await subscribeWaba(waba.id, token.accessToken)
      .catch(error => warnings.push(`Webhook subscription failed (${error instanceof Error ? error.message : "error"}). Retry from Settings → WhatsApp.`))

    if (phone) {
      const saved = await prisma.waba.findUniqueOrThrow({ where: { wabaId: waba.id } })
      const current = await prisma.phoneNumber.findUnique({ where: { phoneNumberId: phone.id } })
      if (current?.status !== "CONNECTED") {
        // CODE_VERIFIED: Meta verified ownership in the popup; it still needs registering with a PIN.
        const verificationStatus = phone.code_verification_status === "VERIFIED" ? "CODE_VERIFIED" : null
        if (current) {
          const changed = await prisma.phoneNumber.updateMany({
            where: { id: current.id, wabaId: saved.id, waba: { organizationId } },
            data: { phoneNumber: phone.display_phone_number, displayName: phone.verified_name, status: "PENDING", verificationStatus },
          })
          if (changed.count !== 1) return NextResponse.json({ error: "Phone ownership changed while finishing Meta signup. Refresh and reconnect the selected account." }, { status: 409 })
        } else {
          await prisma.phoneNumber.create({ data: { wabaId: saved.id, phoneNumberId: phone.id, phoneNumber: phone.display_phone_number,
            displayName: phone.verified_name, status: "PENDING", verificationStatus } })
        }
      }
    }

    return NextResponse.json({
      ok: true, warnings, welcomeTemplateStatus: activation.welcomeTemplateStatus, redirect: "/onboarding/phone-registration",
      waba: { id: waba.id, name: waba.name, business: waba.owner_business_info?.name || null },
      phone: phone ? { id: phone.id, display: phone.display_phone_number, name: phone.verified_name || null } : null,
      message: `Connected ${waba.name}${phone ? ` with ${phone.display_phone_number}` : ""}. Choose a PIN to activate the number.`,
      signup: { version: "v5", isOnBizApp: input.isOnBizApp === true, messagingAccountIds: input.messagingAccountIds || (input.wabaId ? [input.wabaId] : []) },
    })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Embedded Signup could not be completed." }, { status: 400 })
  }
}
