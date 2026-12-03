import { NextResponse } from "next/server"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { HOMECARE_CLIENTS } from "@/lib/homecare-agency"

export const runtime = "nodejs"
export const maxDuration = 60

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}

// Call every 15 minutes with Authorization: Bearer <CRON_SECRET>.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const organizations = await prisma.organization.findMany({ where: { slug: { in: HOMECARE_CLIENTS.flatMap(client => [...client.slugs]) } }, select: { id: true, slug: true, name: true } })
  if (!organizations.length) return NextResponse.json({ ok: true, reminders: 0 })
  const contacts = await prisma.contact.findMany({ where: { organizationId: { in: organizations.map(item => item.id) }, OR: [
    { tags: { array_contains: ["customer-enquiry"] } }, { tags: { array_contains: ["job-seeker"] } },
  ] }, select: { id: true, organizationId: true, name: true, phone: true, tags: true, metadata: true }, take: 10000 })
  let reminders = 0
  const now = Date.now()
  for (const contact of contacts) {
    const metadata = record(contact.metadata)
    const attributes = record(metadata.attributes)
    const due = typeof attributes.follow_up_at === "string" ? attributes.follow_up_at : ""
    if (!due || !Number.isFinite(Date.parse(due)) || Date.parse(due) > now) continue
    const status = String(attributes.lead_status || "New")
    if (["Completed", "Lost", "Placed"].includes(status)) continue
    const notifiedFor = String(attributes.follow_up_notified_for || "")
    if (notifiedFor === due) continue
    const organization = organizations.find(item => item.id === contact.organizationId)
    const assigned = String(attributes.assigned_staff_user_id || "")
    const members = await prisma.membership.findMany({ where: { organizationId: contact.organizationId, status: "ACTIVE",
      ...(assigned ? { userId: assigned } : { role: { in: ["OWNER", "ADMIN"] } }) }, select: { userId: true } })
    if (!members.length) continue
    const reminderKey = `homecare_followup_${contact.organizationId}_${contact.id}_${Date.parse(due)}`
    try {
      await prisma.$transaction(async tx => {
        // The unique key makes repeat/concurrent cron calls idempotent.
        await tx.platformSetting.create({ data: { key: reminderKey, value: { contactId: contact.id, followUpAt: due } as Prisma.InputJsonValue } })
        await tx.contact.update({ where: { id: contact.id }, data: { metadata: { ...metadata,
          attributes: { ...attributes, follow_up_notified_for: due } } as Prisma.InputJsonValue } })
        await tx.notification.createMany({ data: members.map(member => ({ organizationId: contact.organizationId, userId: member.userId,
          type: "HOMECARE_LEAD_FOLLOW_UP", title: "Homecare lead follow-up due",
          message: `${contact.name || contact.phone} needs a ${String((contact.tags as unknown[] || []).includes("job-seeker") ? "candidate" : "customer")} follow-up${organization?.name ? ` · ${organization.name}` : ""}.`,
          metadata: { contactId: contact.id, followUpAt: due } as Prisma.InputJsonValue })) })
      })
      reminders++
    } catch (error) {
      if ((error as { code?: string })?.code !== "P2002") throw error
    }
  }
  return NextResponse.json({ ok: true, reminders })
}
