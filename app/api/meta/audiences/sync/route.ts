import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { requireMember } from "@/lib/auth/member"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { segmentWhere } from "@/lib/contacts/filters"
import { metaGraph } from "@/lib/meta/graph"
import {
  getOrCreateCustomAudience,
  uploadUsersToCustomAudience,
  createLookalikeAudience,
  saveAudienceCatalog,
  getSyncedAudiences,
  type CustomAudienceRecord,
} from "@/lib/meta/audiences"

export async function GET() {
  try {
    const { organizationId } = await requireMember()

    const audiences = await getSyncedAudiences(organizationId)

    // Load available ad accounts
    const catRes = await prisma.platformSetting.findUnique({ where: { key: `meta_ad_accounts_catalog_${organizationId}` } }).catch(() => null)
    let adAccounts: any[] = []
    if (catRes?.value) {
      adAccounts = typeof catRes.value === "string" ? JSON.parse(catRes.value) : catRes.value
      if (!Array.isArray(adAccounts)) adAccounts = []
    }

    // Total contact counts
    const totalContacts = await prisma.contact.count({ where: { organizationId } }).catch(() => 0)

    return NextResponse.json({
      ok: true,
      audiences,
      adAccounts,
      totalContacts,
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load audiences"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const { organizationId } = await requireMember({ manager: true })

    const body = await req.json().catch(() => ({}))
    const action = String(body.action || "sync_custom_audience").trim()
    const adAccountId = String(body.adAccountId || "").trim()
    if (!/^act_\d+$/.test(adAccountId)) return NextResponse.json({ error: "Select an accessible Meta ad account." }, { status: 400 })
    const token = await getMetaAccessToken(organizationId)
    if (!token) return NextResponse.json({ error: "Connect Meta before managing audiences." }, { status: 409 })
    const liveAccounts = await metaGraph<{ data: Array<{ id: string; name?: string; business?: { id?: string } }>}>("me/adaccounts?fields=id,name,business&limit=100", token)
    const { accounts } = await getScopedAdAccounts(organizationId, liveAccounts.data)
    if (!accounts.some(account => account.id === adAccountId)) return NextResponse.json({ error: "This ad account is not assigned to the active workspace." }, { status: 403 })

    // 1-CLICK LOOKALIKE AUDIENCE GENERATION
    if (action === "create_lookalike") {
      const seedAudienceId = String(body.seedAudienceId || "").trim()
      if (!/^\d+$/.test(seedAudienceId)) return NextResponse.json({ error: "Select a real Meta Custom Audience as the Lookalike source." }, { status: 400 })
      const seed = await metaGraph<{ id: string; account_id?: string }>(`${seedAudienceId}?fields=id,account_id`, token)
      const normalizeAccountId = (value: string) => value.replace(/^act_/, "")
      if (seed.id !== seedAudienceId || normalizeAccountId(seed.account_id || "") !== normalizeAccountId(adAccountId))
        return NextResponse.json({ error: "The Lookalike source audience must belong to the selected workspace ad account." }, { status: 403 })
      const ratio = Number(body.ratio) || 0.01 // 1% Lookalike default
      const country = String(body.country || "IN").trim().toUpperCase()
      const percentage = Math.round(ratio * 100)
      const lookalikeName = String(
        body.lookalikeName || `ZKWA - ${percentage}% Lookalike (WhatsApp Buyers & High-Intent Leads)`
      ).trim()

      const lal = await createLookalikeAudience(
        organizationId,
        adAccountId,
        seedAudienceId,
        lookalikeName,
        ratio,
        country
      )

      return NextResponse.json({
        ok: true,
        audienceId: lal.id,
        audienceName: lal.name,
        adAccountId,
        percentage: `${percentage}%`,
        country,
        message: `🎉 Successfully created Meta ${percentage}% Lookalike Audience "${lal.name}" based on WhatsApp high-intent buyers!`,
      })
    }

    const syncType = (body.type || "ALL_CONTACTS") as "ALL_CONTACTS" | "SEGMENT" | "SELECTED"
    const audienceName = String(body.audienceName || `ZKWA - WhatsApp Contacts (${new Date().toLocaleDateString("en-IN")})`).trim()
    
    // 1. Fetch contacts based on selection
    let contacts: Array<{ phone: string; email: string | null; name: string | null }> = []

    if (syncType === "SELECTED" && Array.isArray(body.contactIds) && body.contactIds.length > 0) {
      if (body.contactIds.length > 10_000 || body.contactIds.some((id: unknown) => typeof id !== "string" || id.length > 191))
        return NextResponse.json({ error: "Select up to 10,000 valid contacts from this workspace." }, { status: 400 })
      contacts = await prisma.contact.findMany({
        where: { organizationId, id: { in: body.contactIds } },
        select: { phone: true, email: true, name: true },
      })
    } else if (syncType === "SEGMENT" && body.segmentId) {
      contacts = await prisma.contact.findMany({
        // Resolve the segment inside this tenant and apply its actual filters.
        // An unscoped findUnique here allowed IDs from another tenant to be
        // accepted, then silently uploaded every contact in the active tenant.
        where: await segmentWhere(organizationId, String(body.segmentId)),
        select: { phone: true, email: true, name: true },
      })
    } else if (syncType === "SEGMENT") {
      return NextResponse.json({ error: "Select a saved segment in this workspace." }, { status: 400 })
    } else if (syncType === "SELECTED") {
      return NextResponse.json({ error: "Select at least one contact from this workspace." }, { status: 400 })
    } else if (syncType !== "ALL_CONTACTS") {
      return NextResponse.json({ error: "Choose a supported contact audience source." }, { status: 400 })
    } else {
      // ALL_CONTACTS
      contacts = await prisma.contact.findMany({
        where: { organizationId },
        select: { phone: true, email: true, name: true },
        take: 10000,
      })
    }

    if (contacts.length === 0) {
      return NextResponse.json({
        error: "No contacts found to sync. Add or import contacts first.",
      }, { status: 400 })
    }

    // 2. Create or find Meta Custom Audience
    const audience = await getOrCreateCustomAudience(
      organizationId,
      adAccountId,
      audienceName,
      `ZKWAConnect synced ${contacts.length} WhatsApp contacts for retargeting`
    )

    // 3. Upload hashed users
    const uploadResult = await uploadUsersToCustomAudience(organizationId, audience.id, contacts)

    // 4. Save to audience catalog
    const audienceRecord: CustomAudienceRecord = {
      id: audience.id,
      name: audience.name,
      description: `Synced ${contacts.length} contacts via ZKWAConnect`,
      adAccountId,
      approximateCount: uploadResult.usersReceived || contacts.length,
      lastSyncedAt: new Date().toISOString(),
      type: syncType,
      segmentName: body.segmentName,
    }

    await saveAudienceCatalog(organizationId, audienceRecord)

    return NextResponse.json({
      ok: true,
      audienceId: audience.id,
      audienceName: audience.name,
      adAccountId,
      contactsProcessed: contacts.length,
      usersReceived: uploadResult.usersReceived || contacts.length,
      fbtraceId: uploadResult.fbtraceId,
      message: `Successfully synchronized ${contacts.length} contacts to Meta Custom Audience "${audience.name}"!`,
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Custom audience sync failed"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
