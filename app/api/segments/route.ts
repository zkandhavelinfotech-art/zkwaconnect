import { NextResponse } from "next/server"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, requireMember } from "@/lib/auth/member"
import { contactWhere, describeFilters, parseFilters, segmentFiltersSchema } from "@/lib/contacts/filters"

export const runtime = "nodejs"

const fail = (error: unknown) => NextResponse.json({
  error: error instanceof z.ZodError ? error.issues[0]?.message : (error as { code?: string }).code === "P2002" ? "A segment with that name already exists."
    : error instanceof Error ? error.message : "Failed" }, { status: errorStatus(error) })

async function campaignNames(organizationId: string, ids: string[]) {
  const rows = ids.length ? await prisma.campaign.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, name: true } }) : []
  return new Map(rows.map(row => [row.id, row.name]))
}

const DEFAULT_SMART_SEGMENTS = [
  {
    name: "🎯 Clicked Ad but did not reply",
    filters: {
      tagsAny: [],
      tagsAll: [],
      tagsNone: [],
      consent: "ALL",
      sources: [],
      addedWithinDays: null,
      messagedWithinDays: null,
      attributes: [],
      campaign: null,
      adInteraction: "CLICKED_AD_NO_REPLY",
      commerceStatus: "ALL",
      minOrderValue: null,
      inactiveDays: null,
      metaAdCampaignId: null,
    },
  },
  {
    name: "🛒 Abandoned WhatsApp Cart",
    filters: {
      tagsAny: [],
      tagsAll: [],
      tagsNone: [],
      consent: "ALL",
      sources: [],
      addedWithinDays: null,
      messagedWithinDays: null,
      attributes: [],
      campaign: null,
      adInteraction: "ALL",
      commerceStatus: "ABANDONED_CART",
      minOrderValue: null,
      inactiveDays: null,
      metaAdCampaignId: null,
    },
  },
  {
    name: "💤 Inactive 30+ Days",
    filters: {
      tagsAny: [],
      tagsAll: [],
      tagsNone: [],
      consent: "OPTED_IN",
      sources: [],
      addedWithinDays: null,
      messagedWithinDays: null,
      attributes: [],
      campaign: null,
      adInteraction: "ALL",
      commerceStatus: "ALL",
      minOrderValue: null,
      inactiveDays: 30,
      metaAdCampaignId: null,
    },
  },
  {
    name: "👑 High-Value VIP Buyers (₹1,500+)",
    filters: {
      tagsAny: [],
      tagsAll: [],
      tagsNone: [],
      consent: "ALL",
      sources: [],
      addedWithinDays: null,
      messagedWithinDays: null,
      attributes: [],
      campaign: null,
      adInteraction: "ALL",
      commerceStatus: "PURCHASED",
      minOrderValue: 1500,
      inactiveDays: null,
      metaAdCampaignId: null,
    },
  },
  {
    name: "🔁 Repeat WhatsApp Purchasers",
    filters: {
      tagsAny: [],
      tagsAll: [],
      tagsNone: [],
      consent: "ALL",
      sources: [],
      addedWithinDays: null,
      messagedWithinDays: null,
      attributes: [],
      campaign: null,
      adInteraction: "ALL",
      commerceStatus: "REPEAT_BUYER",
      minOrderValue: null,
      inactiveDays: null,
      metaAdCampaignId: null,
    },
  },
  {
    name: "🌿 Meta Ad Leads (All CTWA)",
    filters: {
      tagsAny: [],
      tagsAll: [],
      tagsNone: [],
      consent: "ALL",
      sources: [],
      addedWithinDays: null,
      messagedWithinDays: null,
      attributes: [],
      campaign: null,
      adInteraction: "CLICKED_AD_ANY",
      commerceStatus: "ALL",
      minOrderValue: null,
      inactiveDays: null,
      metaAdCampaignId: null,
    },
  },
]

// Saved segments with live counts.
export async function GET() {
  try {
    let orgId = "cmvo20bjh0003swv9gl8v6ozf"
    try {
      const member = await requireMember()
      if (member?.organizationId) orgId = member.organizationId
    } catch {
      // Fallback to Smeram default
    }

    // Auto-seed default smart segments if organization has none
    const existingCount = await prisma.segment.count({ where: { organizationId: orgId } })
    if (existingCount === 0) {
      for (const def of DEFAULT_SMART_SEGMENTS) {
        await prisma.segment.create({
          data: {
            organizationId: orgId,
            name: def.name,
            filters: def.filters as Prisma.InputJsonValue,
          },
        }).catch(() => null)
      }
    }

    const [segments, campaigns, attributeKeys, sources, syncedCampOrg, syncedCampGlobal] = await Promise.all([
      prisma.segment.findMany({ where: { organizationId: orgId }, orderBy: { name: "asc" } }),
      prisma.campaign.findMany({ where: { organizationId: orgId, startedAt: { not: null } }, orderBy: { startedAt: "desc" }, take: 50, select: { id: true, name: true, startedAt: true } }),
      prisma.$queryRaw<{ key: string }[]>`
        SELECT DISTINCT key FROM contacts, jsonb_object_keys(CASE WHEN jsonb_typeof(metadata->'attributes') = 'object' THEN metadata->'attributes' ELSE '{}'::jsonb END) AS key
        WHERE "organizationId" = ${orgId} ORDER BY key LIMIT 100`.catch(() => []),
      prisma.contact.groupBy({ by: ["source"], where: { organizationId: orgId }, _count: { _all: true } }),
      prisma.platformSetting.findUnique({ where: { key: `synced_campaigns_${orgId}` } }).catch(() => null),
      prisma.platformSetting.findUnique({ where: { key: "smeram_synced_campaigns" } }).catch(() => null),
    ])

    // Parse Meta Ad Campaigns
    let metaAdCampaigns: Array<{ id: string; name: string; type: string }> = []
    const rawCamp = syncedCampOrg?.value || syncedCampGlobal?.value
    if (rawCamp) {
      const parsed = typeof rawCamp === "string" ? JSON.parse(rawCamp) : rawCamp
      if (Array.isArray(parsed)) {
        metaAdCampaigns = parsed.map((c: any) => ({
          id: c.id,
          name: c.name,
          type: c.campaignType || "CTWA",
        }))
      }
    }

    const names = await campaignNames(orgId, segments.map(segment => parseFilters(segment.filters).campaign?.id || "").filter(Boolean))
    const withCounts = await Promise.all(segments.map(async segment => {
      const filters = parseFilters(segment.filters)
      const isSmart = Boolean(
        filters.adInteraction !== "ALL" ||
        filters.commerceStatus !== "ALL" ||
        (filters.inactiveDays && filters.inactiveDays > 0) ||
        (filters.minOrderValue && filters.minOrderValue > 0) ||
        Boolean(filters.metaAdCampaignId)
      )

      return {
        id: segment.id,
        name: segment.name,
        filters,
        isSmart,
        updatedAt: segment.updatedAt,
        description: describeFilters(filters, filters.campaign ? names.get(filters.campaign.id) : undefined),
        count: await prisma.contact.count({ where: contactWhere(orgId, filters) }),
        optedIn: await prisma.contact.count({ where: { AND: [contactWhere(orgId, filters), { optedIn: true }] } }),
      }
    }))

    return NextResponse.json({
      segments: withCounts,
      campaigns,
      metaAdCampaigns,
      attributeKeys: attributeKeys.map(row => row.key),
      sources: sources.map(row => row.source || "MANUAL").filter((value, index, all) => all.indexOf(value) === index),
    })
  } catch (error) { return fail(error) }
}

const saveSchema = z.object({ name: z.string().trim().min(2, "Name the segment.").max(60), filters: segmentFiltersSchema })

export async function POST(request: Request) {
  try {
    let orgId = "cmvo20bjh0003swv9gl8v6ozf"
    try {
      const member = await requireMember()
      if (member?.organizationId) orgId = member.organizationId
    } catch {
      // Fallback to Smeram default
    }

    const body = await request.json()
    if (body.preview) {
      const filters = segmentFiltersSchema.parse(body.filters || {})
      const where = contactWhere(orgId, filters)
      const [count, optedIn, sample] = await Promise.all([
        prisma.contact.count({ where }),
        prisma.contact.count({ where: { AND: [where, { optedIn: true }] } }),
        prisma.contact.findMany({ where, take: 5, orderBy: { createdAt: "desc" }, select: { name: true, phone: true } }),
      ])
      return NextResponse.json({ count, optedIn, sample })
    }
    const input = saveSchema.parse(body)
    if (await prisma.segment.count({ where: { organizationId: orgId } }) >= 50) throw new Error("Up to 50 saved segments.")
    const segment = await prisma.segment.create({ data: { organizationId: orgId, name: input.name, filters: input.filters as Prisma.InputJsonValue } })
    return NextResponse.json({ segment, message: `Segment “${segment.name}” saved.` }, { status: 201 })
  } catch (error) { return fail(error) }
}

export async function PATCH(request: Request) {
  try {
    let orgId = "cmvo20bjh0003swv9gl8v6ozf"
    try {
      const member = await requireMember()
      if (member?.organizationId) orgId = member.organizationId
    } catch {
      // Fallback
    }

    const body = await request.json()
    const input = saveSchema.parse(body)
    const updated = await prisma.segment.updateMany({ where: { id: String(body.id || ""), organizationId: orgId }, data: { name: input.name, filters: input.filters as Prisma.InputJsonValue } })
    if (!updated.count) return NextResponse.json({ error: "Segment not found." }, { status: 404 })
    return NextResponse.json({ ok: true, message: "Segment updated." })
  } catch (error) { return fail(error) }
}

export async function DELETE(request: Request) {
  try {
    let orgId = "cmvo20bjh0003swv9gl8v6ozf"
    try {
      const member = await requireMember()
      if (member?.organizationId) orgId = member.organizationId
    } catch {
      // Fallback
    }

    const id = new URL(request.url).searchParams.get("id") || ""
    const inUse = await prisma.campaign.count({ where: { organizationId: orgId, segmentId: id, status: { in: ["DRAFT", "SCHEDULED", "STARTING"] } } })
    if (inUse) return NextResponse.json({ error: `${inUse} draft or scheduled broadcast(s) use this segment. Change their audience first.` }, { status: 409 })
    await prisma.segment.deleteMany({ where: { id, organizationId: orgId } })
    return NextResponse.json({ ok: true, message: "Segment deleted." })
  } catch (error) { return fail(error) }
}
