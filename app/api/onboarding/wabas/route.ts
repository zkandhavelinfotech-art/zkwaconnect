import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { subscribeWaba } from "@/lib/meta/waba"
import { activateWaba } from "@/lib/onboarding/activate-waba"
import { resolveWorkspaceBusinessId, workspaceBusinessId } from "@/lib/meta/workspace-assets"
import { diagnoseMetaAssetFailure } from "@/lib/meta/setup-diagnostics"

export const runtime = "nodejs"

type Business = { id: string; name: string; verification_status?: string }
type Waba = { id: string; name: string; currency?: string; timezone_id?: string; account_review_status?: string }
type Phone = { id: string; display_phone_number: string; verified_name?: string; quality_rating?: string; code_verification_status?: string }
type Edge<T> = { data: T[] }

function message(error: unknown) {
  return diagnoseMetaAssetFailure(error)
}

// Lists every WhatsApp Business Account the connected Meta user can reach, grouped by business portfolio.
export async function GET() {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    const accessToken = await getMetaAccessToken(organizationId)
    if (!accessToken) return NextResponse.json({ error: "Connect your Meta account first." }, { status: 409 })
    let selectedBusinessId = await workspaceBusinessId(organizationId)
    if (!selectedBusinessId) {
      selectedBusinessId = await resolveWorkspaceBusinessId(organizationId, accessToken).catch(() => null)
    }
    if (!selectedBusinessId) {
      return NextResponse.json({ businesses: [], wabas: [], errors: [], needsPortfolioSelection: true })
    }

    const errors: string[] = []
    console.log("[WABA-SETUP] Fetching the selected workspace Business Portfolio.")
    
    // Check permissions granted to this token
    metaGraph<{ data: { permission: string; status: string }[] }>("me/permissions", accessToken)
      .then(p => console.log("[WABA-SETUP] Granted permissions:", p.data.filter(x => x.status === "granted").map(x => x.permission).join(", ")))
      .catch(err => console.log("[WABA-SETUP] Failed to read permissions:", message(err)))

    let businesses = await metaGraph<Edge<Business>>("me/businesses?fields=id,name,verification_status&limit=100", accessToken)
      .catch(() => metaGraph<Edge<Business>>("me/businesses?fields=id,name&limit=100", accessToken))
      .catch(err => {
        console.error("[WABA-SETUP] Failed to query me/businesses:", message(err))
        return { data: [] }
      })

    businesses = { ...businesses, data: businesses.data.filter(business => business.id === selectedBusinessId) }
    if (!businesses.data.length) {
      const selectedBusiness = await metaGraph<Business>(`${selectedBusinessId}?fields=id,name,verification_status`, accessToken).catch(() => null)
      if (selectedBusiness) businesses.data = [selectedBusiness]
    }

    console.log("[WABA-SETUP] Found businesses:", JSON.stringify(businesses.data))

    const listWabas = async (business: Business, edge: "owned" | "client") => {
      const path = `${business.id}/${edge}_whatsapp_business_accounts`
      // Retry with basic fields so one unsupported field never hides an account.
      return metaGraph<Edge<Waba>>(`${path}?fields=id,name,currency,timezone_id,account_review_status&limit=100`, accessToken)
        .catch(() => metaGraph<Edge<Waba>>(`${path}?fields=id,name&limit=100`, accessToken))
        .then(result => result.data.map(waba => ({ ...waba, ownership: edge })))
        .catch(error => { if (edge === "owned") errors.push(`${business.name}: ${message(error)}`); return [] })
    }

    const seen = new Set<string>()
    const groups = await Promise.all(businesses.data.map(async business => {
      const found = (await Promise.all([listWabas(business, "owned"), listWabas(business, "client")])).flat()
        .filter(waba => !seen.has(waba.id) && seen.add(waba.id))
      return { business, wabas: found }
    }))

    const allIds = groups.flatMap(group => group.wabas.map(waba => waba.id))
    const saved = await prisma.waba.findMany({ where: { wabaId: { in: allIds } }, select: { wabaId: true, organizationId: true, status: true } })

    const result = await Promise.all(groups.map(async ({ business, wabas }) => ({
      id: business.id, name: business.name, verificationStatus: business.verification_status || null,
      wabas: await Promise.all(wabas.map(async waba => {
        const phones = await metaGraph<Edge<Phone>>(`${waba.id}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status&limit=50`, accessToken)
          .then(edge => edge.data).catch(() => null)
        const row = saved.find(item => item.wabaId === waba.id)
        return {
          id: waba.id, name: waba.name, currency: waba.currency || null, timezone: waba.timezone_id || null,
          reviewStatus: waba.account_review_status || null, ownership: waba.ownership, phones,
          active: row?.organizationId === organizationId && row.status === "CONNECTED",
          linkedElsewhere: Boolean(row && row.organizationId !== organizationId),
        }
      })),
    })))

    // Kept for older clients: a flat list in the original shape.
    const flat = result.flatMap(group => group.wabas.map(waba => ({ id: waba.id, name: waba.name, currency: waba.currency, timezone_id: waba.timezone,
      businessId: group.id, businessName: group.name })))
    return NextResponse.json({ businesses: result, wabas: flat, errors })
  } catch (error) {
    return NextResponse.json({ error: message(error) }, { status: 502 })
  }
}

const selectSchema = z.object({
  wabaId: z.string().regex(/^\d{5,30}$/),
  businessId: z.string().optional().nullable(),
})

// Makes the chosen WABA this workspace's single active WhatsApp Business API account.
export async function POST(request: Request) {
  try {
    const organizationId = await getOnboardingOrganizationId()
    if (!organizationId) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    const accessToken = await getMetaAccessToken(organizationId)
    if (!accessToken) return NextResponse.json({ error: "Connect your Meta account first." }, { status: 409 })
    const input = selectSchema.parse(await request.json())

    const selectedBusinessId = await workspaceBusinessId(organizationId)
    if (!selectedBusinessId)
      return NextResponse.json({ error: "Choose this workspace’s Meta Business Portfolio before linking a WhatsApp account." }, { status: 409 })
    if (input.businessId && input.businessId !== selectedBusinessId)
      return NextResponse.json({ error: "That Business Portfolio is not linked to this client workspace." }, { status: 403 })

    const waba = await metaGraph<Waba>(`${input.wabaId}?fields=id,name,currency,timezone_id`, accessToken)
    if (selectedBusinessId) {
      const [owned, client] = await Promise.all([
        metaGraph<Edge<Waba>>(`${selectedBusinessId}/owned_whatsapp_business_accounts?fields=id&limit=100`, accessToken).catch(() => ({ data: [] as Waba[] })),
        metaGraph<Edge<Waba>>(`${selectedBusinessId}/client_whatsapp_business_accounts?fields=id&limit=100`, accessToken).catch(() => ({ data: [] as Waba[] })),
      ])
      if (![...owned.data, ...client.data].some(item => item.id === waba.id))
        return NextResponse.json({ error: "That WhatsApp account does not belong to this workspace’s selected Business Portfolio." }, { status: 403 })
    }
    const existing = await prisma.waba.findUnique({ where: { wabaId: waba.id } })
    if (existing && existing.organizationId !== organizationId)
      return NextResponse.json({ error: "This WhatsApp account is assigned to another workspace. Ask a Super Admin to disable it there and assign it to this workspace from Admin → Onboarding → WhatsApp Number Ownership." }, { status: 409 })

    const bId = selectedBusinessId || (input.businessId && input.businessId !== "direct" ? input.businessId : null)
    const activated = await activateWaba({ organizationId, businessId: bId, waba, accessToken })
    const hasRegisteredPhone = activated.phoneReady

    // Without this subscription Meta never sends this WABA's incoming messages to our webhook.
    let warning: string | undefined
    try { await subscribeWaba(waba.id, accessToken) }
    catch (error) { warning = `WhatsApp account saved, but webhook subscription failed: ${message(error)}. Retry from Settings → WhatsApp.` }

    const redirect = hasRegisteredPhone ? "/onboarding/complete" : "/onboarding/phone-registration"
    if (activated.welcomeTemplateWarning) warning = [warning, `Welcome template submission pending: ${activated.welcomeTemplateWarning}`].filter(Boolean).join(" ")
    return NextResponse.json({ ok: true, wabaId: waba.id, name: waba.name, warning,
      welcomeTemplateStatus: activated.welcomeTemplateStatus, redirect })
  } catch (error) {
    return NextResponse.json({ error: message(error) }, { status: 400 })
  }
}
