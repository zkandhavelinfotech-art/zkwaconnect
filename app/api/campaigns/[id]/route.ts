import { NextResponse } from "next/server"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { getSession } from "@/lib/auth/session"
import { campaignStats } from "@/lib/campaigns/stats"

export const runtime = "nodejs"

const FILTERS: Record<string, Prisma.CampaignRecipientWhereInput> = {
  all: {},
  queued: { status: { in: ["QUEUED", "SENDING"] } },
  sent: { status: { in: ["SENT", "DELIVERED", "READ"] } },
  delivered: { status: { in: ["DELIVERED", "READ"] } },
  read: { status: "READ" },
  replied: { repliedAt: { not: null } },
  clicked: { clickedAt: { not: null } },
  failed: { status: "FAILED" },
  skipped: { status: "SKIPPED" },
}
const PAGE_SIZE = 50

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value)
  // Prefix formula-like values so spreadsheets don't execute them.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

// Broadcast report: totals, failure reasons and the recipient list (paged, or as CSV).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  const membership = session?.user.memberships.find(item => item.status === "ACTIVE")
  if (!membership) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const campaign = await prisma.campaign.findFirst({ where: { id, organizationId: membership.organizationId },
    include: { phoneNumber: { select: { displayName: true, phoneNumber: true } }, template: { select: { name: true, language: true, status: true, content: true, category: true } } } })
  if (!campaign) return NextResponse.json({ error: "Broadcast not found." }, { status: 404 })

  const url = new URL(request.url)
  const filter = FILTERS[url.searchParams.get("status") || "all"] || FILTERS.all
  const q = (url.searchParams.get("q") || "").trim()
  const where: Prisma.CampaignRecipientWhereInput = { campaignId: id, ...filter,
    ...(q ? { OR: [{ phone: { contains: q.replace(/\D/g, "") || q } }, { name: { contains: q } }] } : {}) }

  if (url.searchParams.get("format") === "csv") {
    const header = ["Name", "Phone", "Status", "Replied", "Clicked", "Sent at", "Delivered at", "Read at", "Replied at", "Clicked at", "Error code", "Error", "Attempts"]
    const lines = [header.join(",")]
    let cursor: string | undefined
    for (;;) {
      const rows = await prisma.campaignRecipient.findMany({ where, orderBy: { id: "asc" }, take: 2000, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) })
      for (const row of rows) lines.push([row.name, row.phone, row.status, row.repliedAt ? "yes" : "", row.clickedAt ? "yes" : "", row.sentAt, row.deliveredAt, row.readAt, row.repliedAt, row.clickedAt,
        row.errorCode, row.errorMessage, row.attempts].map(csvCell).join(","))
      if (rows.length < 2000) break
      cursor = rows[rows.length - 1].id
    }
    const filename = `${campaign.name.replace(/[^\w-]+/g, "_").slice(0, 60) || "broadcast"}-report.csv`
    return new Response("\uFEFF" + lines.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" } })
  }

  const page = Math.max(1, Number(url.searchParams.get("page")) || 1)
  const [stats, matching, recipients, reasons] = await Promise.all([
    campaignStats([id]),
    prisma.campaignRecipient.count({ where }),
    prisma.campaignRecipient.findMany({ where, orderBy: [{ sentAt: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      select: { id: true, name: true, phone: true, status: true, attempts: true, errorCode: true, errorMessage: true, sentAt: true, deliveredAt: true, readAt: true, repliedAt: true, clickedAt: true, failedAt: true, nextAttemptAt: true } }),
    prisma.campaignRecipient.groupBy({ by: ["errorCode", "errorMessage"], where: { campaignId: id, status: { in: ["FAILED", "SKIPPED"] } },
      _count: { _all: true }, orderBy: { _count: { id: "desc" } }, take: 10 }),
  ])
  return NextResponse.json({
    campaign, stats: stats.get(id), recipients, page, pageSize: PAGE_SIZE, matching,
    reasons: reasons.map(reason => ({ code: reason.errorCode, message: reason.errorMessage, count: reason._count._all })),
  })
}

const updateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phoneNumberId: z.string().min(1).optional(),
  templateId: z.string().min(1).optional(),
  audienceType: z.enum(["ALL", "TAGS"]).optional(),
  audienceLabels: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  templateParameters: z.record(z.string().regex(/^\d{1,2}$/), z.string().max(1024)).optional(),
  scheduledAt: z.string().nullable().optional(),
})

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    const membership = session?.user.memberships.find(item => item.status === "ACTIVE")
    if (!membership) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { organizationId } = membership
    const { id } = await params

    const campaign = await prisma.campaign.findFirst({
      where: { id, organizationId },
      include: { template: true, phoneNumber: true },
    })
    if (!campaign) return NextResponse.json({ error: "Campaign not found." }, { status: 404 })

    if (!["DRAFT", "SCHEDULED", "PAUSED"].includes(campaign.status)) {
      return NextResponse.json({ error: `Cannot edit a campaign with status ${campaign.status}. Only DRAFT, SCHEDULED, or PAUSED campaigns can be updated.` }, { status: 400 })
    }

    const input = updateSchema.parse(await request.json())

    let newTemplateId = campaign.templateId
    let newPhoneId = campaign.phoneNumberId
    let newWabaId = campaign.phoneNumber.wabaId

    if (input.phoneNumberId) {
      const phone = await prisma.phoneNumber.findFirst({
        where: { id: input.phoneNumberId, waba: { organizationId }, status: "CONNECTED" },
      })
      if (!phone) return NextResponse.json({ error: "Selected WhatsApp phone line not found or not connected." }, { status: 400 })
      newPhoneId = phone.id
      newWabaId = phone.wabaId
    }

    if (input.templateId) {
      const tpl = await prisma.template.findFirst({
        where: { id: input.templateId, organizationId, wabaId: newWabaId, status: "APPROVED" },
      })
      if (!tpl) return NextResponse.json({ error: "Selected template is not approved for this WhatsApp account." }, { status: 400 })
      newTemplateId = tpl.id
    }

    if (!input.templateId && input.phoneNumberId && newTemplateId) {
      const currentTemplate = await prisma.template.findFirst({ where: { id: newTemplateId, organizationId, wabaId: newWabaId, status: "APPROVED" }, select: { id: true } })
      if (!currentTemplate) return NextResponse.json({ error: "Choose an approved template for the new WhatsApp number." }, { status: 400 })
    }

    const audienceType = input.audienceType ?? (campaign.audienceType as "ALL" | "TAGS")
    const audienceLabels = input.audienceLabels ?? (Array.isArray(campaign.audienceLabels) ? campaign.audienceLabels as string[] : [])

    const audienceWhere = {
      organizationId,
      optedIn: true,
      ...(audienceType === "TAGS" ? {
        OR: audienceLabels.map(label => ({ tags: { array_contains: [label] } })),
      } : {}),
    }
    const totalCount = await prisma.contact.count({ where: audienceWhere })

    const updated = await prisma.campaign.updateMany({
      where: { id, organizationId, status: campaign.status },
      data: {
        ...(input.name ? { name: input.name } : {}),
        phoneNumberId: newPhoneId,
        templateId: newTemplateId,
        audienceType,
        audienceLabels: audienceType === "TAGS" ? audienceLabels : undefined,
        ...(input.templateParameters ? { templateParameters: input.templateParameters as Prisma.InputJsonValue } : {}),
        ...(input.scheduledAt !== undefined ? { scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null } : {}),
        totalCount,
      },
    })

    if (updated.count !== 1) return NextResponse.json({ error: "Campaign changed while you were editing it. Refresh and try again." }, { status: 409 })
    const saved = await prisma.campaign.findFirst({ where: { id, organizationId }, include: {
      phoneNumber: { select: { displayName: true, phoneNumber: true } },
      template: { select: { name: true, language: true, status: true, content: true } },
    } })

    return NextResponse.json({ ok: true, campaign: saved, message: "Campaign updated successfully." })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Could not update campaign." }, { status: 400 })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession()
    const membership = session?.user.memberships.find(item => item.status === "ACTIVE")
    if (!membership) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { organizationId } = membership
    const { id } = await params

    const campaign = await prisma.campaign.findFirst({ where: { id, organizationId } })
    if (!campaign) return NextResponse.json({ error: "Campaign not found." }, { status: 404 })

    if (["RUNNING", "STARTING"].includes(campaign.status)) {
      return NextResponse.json({ error: "Cannot delete an actively running campaign. Please pause or cancel it first." }, { status: 400 })
    }

    const deleted = await prisma.campaign.deleteMany({ where: { id, organizationId, status: { notIn: ["RUNNING", "STARTING"] } } })
    if (deleted.count !== 1) return NextResponse.json({ error: "Campaign changed while you were deleting it. Refresh and try again." }, { status: 409 })
    return NextResponse.json({ ok: true, message: `Campaign "${campaign.name}" was deleted.` })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Could not delete campaign." }, { status: 400 })
  }
}
