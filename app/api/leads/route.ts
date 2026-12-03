import { NextResponse } from "next/server"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"

const customerStatuses = ["New", "Contacted", "Requirement Confirmed", "Quotation Sent", "Demo / Trial", "Agreement", "Service Started", "Completed", "Lost"] as const
const candidateStatuses = ["Registered", "Verification Pending", "Verified", "Interview", "Available", "Matched", "Placed"] as const
const verificationStatuses = ["Pending", "Documents Requested", "Documents Received", "Verified", "Rejected", "Not Required"] as const
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}

async function activeOrganization() {
  const session = await getSession()
  const membership = session?.user.memberships.find(item => item.status === "ACTIVE")
  return membership ? { organizationId: membership.organizationId, userId: session!.user.id } : null
}

export async function GET() {
  try {
    const active = await activeOrganization()
    if (!active) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    const [contacts, team] = await Promise.all([
      prisma.contact.findMany({
        where: { organizationId: active.organizationId, OR: [
          { tags: { array_contains: ["customer-enquiry"] } },
          { tags: { array_contains: ["job-seeker"] } },
        ] },
        select: { id: true, name: true, phone: true, email: true, source: true, tags: true, metadata: true, createdAt: true, updatedAt: true,
          conversations: { where: { organizationId: active.organizationId }, orderBy: { lastMessageAt: "desc" }, take: 1,
            select: { id: true, status: true, assignedUserId: true, lastMessageAt: true, assignedUser: { select: { id: true, name: true } } } } },
        orderBy: { updatedAt: "desc" }, take: 500,
      }),
      prisma.membership.findMany({ where: { organizationId: active.organizationId, status: "ACTIVE" },
        select: { user: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: "asc" } }),
    ])
    const leads = contacts.map(contact => {
      const tags = Array.isArray(contact.tags) ? contact.tags.map(String) : []
      const attributes = record(record(contact.metadata).attributes)
      const conversation = contact.conversations[0] || null
      return { id: contact.id, name: contact.name, phone: contact.phone, email: contact.email, source: contact.source,
        kind: tags.includes("job-seeker") ? "CANDIDATE" : "CUSTOMER", tags, attributes,
        createdAt: contact.createdAt, updatedAt: contact.updatedAt,
        conversation: conversation ? { id: conversation.id, status: conversation.status, assignedUserId: conversation.assignedUserId,
          lastMessageAt: conversation.lastMessageAt, assignedUser: conversation.assignedUser } : null }
    })
    return NextResponse.json({ leads, team: team.map(item => item.user) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load leads." }, { status: 500 })
  }
}

const updateSchema = z.object({
  id: z.string().min(1),
  status: z.string().optional(),
  verificationStatus: z.string().optional(),
  followUpAt: z.string().max(40).nullable().optional(),
  notes: z.string().max(2000).optional(),
  assignedUserId: z.string().nullable().optional(),
})

export async function PATCH(request: Request) {
  try {
    const active = await activeOrganization()
    if (!active) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    const input = updateSchema.parse(await request.json())
    const contact = await prisma.contact.findFirst({ where: { id: input.id, organizationId: active.organizationId } })
    if (!contact) return NextResponse.json({ error: "Lead not found in this workspace." }, { status: 404 })
    const tags = Array.isArray(contact.tags) ? contact.tags.map(String) : []
    const isCandidate = tags.includes("job-seeker")
    const validStatuses: readonly string[] = isCandidate ? candidateStatuses : customerStatuses
    if (input.status && !validStatuses.includes(input.status)) return NextResponse.json({ error: "That status is not valid for this lead type." }, { status: 400 })
    if (input.verificationStatus && (!isCandidate || !(verificationStatuses as readonly string[]).includes(input.verificationStatus)))
      return NextResponse.json({ error: "That verification status is not valid for this lead." }, { status: 400 })
    if (input.assignedUserId) {
      const member = await prisma.membership.findFirst({ where: { organizationId: active.organizationId, userId: input.assignedUserId, status: "ACTIVE" } })
      if (!member) return NextResponse.json({ error: "That staff member is not in this workspace." }, { status: 400 })
    }
    const metadata = record(contact.metadata)
    const attributes = record(metadata.attributes)
    const updates: Record<string, string> = {}
    if (input.status !== undefined) updates.lead_status = input.status
    if (input.verificationStatus !== undefined) updates.verification_status = input.verificationStatus
    if (input.followUpAt !== undefined) updates.follow_up_at = input.followUpAt || ""
    if (input.notes !== undefined) updates.lead_notes = input.notes
    if (input.assignedUserId !== undefined) updates.assigned_staff_user_id = input.assignedUserId || ""
    await prisma.contact.update({ where: { id: contact.id }, data: {
      metadata: { ...metadata, attributes: { ...attributes, ...updates } } as Prisma.InputJsonValue,
    } })
    if (input.assignedUserId !== undefined) {
      const conversation = await prisma.conversation.findFirst({ where: { organizationId: active.organizationId, contactId: contact.id }, orderBy: { lastMessageAt: "desc" } })
      if (conversation) await prisma.conversation.update({ where: { id: conversation.id }, data: { assignedUserId: input.assignedUserId || null } })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    const status = error instanceof z.ZodError ? 400 : 500
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update lead." }, { status })
  }
}
