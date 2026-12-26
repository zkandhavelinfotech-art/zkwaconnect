import { NextResponse } from "next/server"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { getMetaAccessTokenForWaba, getMetaAccessToken } from "@/lib/onboarding/context"
import { buildTemplateMessage } from "@/lib/whatsapp/template-media"

const customerStatuses = ["New", "Contacted", "Requirement Confirmed", "Quotation Sent", "Demo / Trial", "Agreement", "Service Started", "Completed", "Lost"] as const
const candidateStatuses = ["Registered", "Verification Pending", "Verified", "Interview", "Available", "Matched", "Placed"] as const
const verificationStatuses = ["Pending", "Documents Requested", "Documents Received", "Verified", "Rejected", "Not Required"] as const
const quoteSchema = z.object({
  amount: z.number().finite().min(0).max(100_000_000),
  details: z.string().trim().max(2000).default(""),
  validUntil: z.string().max(40).nullable().optional(),
  status: z.enum(["DRAFT", "SENT", "ACCEPTED", "DECLINED", "EXPIRED"]),
}).optional()
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}

async function activeOrganization() {
  const session = await getSession()
  const membership = session?.user.memberships.find(item => item.status === "ACTIVE")
  return membership ? { organizationId: membership.organizationId, userId: session!.user.id } : null
}

async function sendHomecareQuotation(organizationId: string, contact: { id: string; name: string | null; phone: string }, quote: Record<string, unknown>) {
  const conversation = await prisma.conversation.findFirst({ where: { organizationId, contactId: contact.id, channel: "WHATSAPP", phoneNumberId: { not: null } },
    include: { phoneNumber: { include: { waba: { select: { wabaId: true } } } } }, orderBy: { lastMessageAt: "desc" } })
  if (!conversation?.phoneNumber) throw Object.assign(new Error("This lead has no WhatsApp conversation connected to a workspace phone number."), { status: 409 })
  const inbound = await prisma.message.findFirst({ where: { conversationId: conversation.id, direction: "INBOUND" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, sentAt: true } })
  const windowOpen = Boolean(inbound && Date.now() - (inbound.sentAt || inbound.createdAt).getTime() < 24 * 60 * 60 * 1000)
  const token = await getMetaAccessTokenForWaba(organizationId, conversation.phoneNumber.waba.wabaId) || await getMetaAccessToken(organizationId)
  if (!token) throw Object.assign(new Error("Connect this workspace's WhatsApp account before sending the quotation."), { status: 409 })
  const attributes = record(record((await prisma.contact.findFirst({ where: { id: contact.id, organizationId }, select: { metadata: true } }))?.metadata).attributes)
  const service = String(attributes.service_subcategory || attributes.job_role || "homecare service")
  const amount = Number(quote.amount || 0)
  const details = String(quote.details || "").trim()
  const validity = typeof quote.validUntil === "string" && quote.validUntil ? ` Valid until ${quote.validUntil}.` : ""
  const quoteText = `INR ${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${details ? ` — ${details}` : ""}.${validity}`
  const summary = `Quotation for ${service}: ${quoteText}`.slice(0, 4000)
  const target = { accessToken: token, metaPhoneNumberId: conversation.phoneNumber.phoneNumberId, to: contact.phone, conversationId: conversation.id }
  if (windowOpen) {
    const messageId = await sendAndRecord(target, { type: "text", text: { preview_url: false, body: `Vanakkam ${contact.name || ""}, the quotation for ${service} is ready: ${quoteText} This is subject to caregiver availability and final confirmation. Reply here if you would like us to explain it.`.trim() } },
      summary, { source: "HOMECARE_QUOTATION", contactId: contact.id })
    return { messageId, summary }
  }
  const templates = await prisma.template.findMany({ where: { organizationId, wabaId: conversation.phoneNumber.wabaId, status: { in: ["APPROVED", "approved"] } },
    select: { id: true, name: true, language: true, content: true, components: true, mediaAssets: true, organizationId: true, trackedButtons: true } })
  const template = templates.find(item => /quotation/i.test(item.name))
  if (!template) throw Object.assign(new Error("The 24-hour customer window is closed. Approve a homecare quotation template in this workspace before sending."), { status: 409 })
  const components = Array.isArray(template.components) ? template.components as Array<{ type?: string; text?: string }> : []
  const bodyText = template.content || components.find(item => item.type?.toUpperCase() === "BODY")?.text || ""
  const variableCount = Math.max(0, ...[...bodyText.matchAll(/\{\{(\d+)\}\}/g)].map(match => Number(match[1])))
  if (variableCount < 3) throw Object.assign(new Error("The approved quotation template must include name, service and quotation-detail variables."), { status: 409 })
  const parameters = [contact.name || "there", service, quoteText]
  while (parameters.length < variableCount) parameters.push(details || validity || quoteText)
  const payload = await buildTemplateMessage(template, parameters, { accessToken: token, metaPhoneNumberId: conversation.phoneNumber.phoneNumberId })
  const messageId = await sendAndRecord(target, { type: "template", template: payload }, template.name,
    { source: "HOMECARE_QUOTATION", contactId: contact.id, templateId: template.id })
  return { messageId, summary: template.name }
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
        select: { id: true, name: true, phone: true, email: true, source: true, tags: true, metadata: true, optedIn: true, createdAt: true, updatedAt: true,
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
        createdAt: contact.createdAt, updatedAt: contact.updatedAt, optedIn: contact.optedIn,
        marketingConsent: record(record(contact.metadata).marketingConsent),
        quotation: record(record(contact.metadata).quotation),
        candidateDocuments: Array.isArray(record(contact.metadata).candidateDocuments) ? record(contact.metadata).candidateDocuments : [],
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
  marketingConsent: z.boolean().optional(),
  quotation: quoteSchema,
  sendQuotation: z.boolean().optional(),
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
    if (input.sendQuotation && isCandidate) return NextResponse.json({ error: "Only customer enquiries can receive a service quotation." }, { status: 400 })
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
    if (input.marketingConsent !== undefined) updates.marketing_consent = input.marketingConsent ? "YES" : "NO"
    const previousQuote = record(metadata.quotation)
    const quotation = input.quotation ? {
      ...input.quotation,
      status: previousQuote.status === "SENT" && !input.sendQuotation ? "SENT" : input.quotation.status,
      currency: "INR",
      createdAt: typeof previousQuote.createdAt === "string" ? previousQuote.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...(typeof previousQuote.sentAt === "string" ? { sentAt: previousQuote.sentAt } : {}),
    } : undefined
    const updateData: Prisma.ContactUpdateInput = { metadata: { ...metadata, attributes: { ...attributes, ...updates },
      ...(input.marketingConsent !== undefined ? { marketingConsent: {
        status: input.marketingConsent ? "GRANTED" : "REVOKED", source: "STAFF_RECORDED", purpose: "MARKETING",
        capturedAt: new Date().toISOString(), recordedBy: active.userId,
      } } : {}),
      ...(quotation ? { quotation } : {}) } as Prisma.InputJsonValue }
    if (input.marketingConsent !== undefined) updateData.optedIn = input.marketingConsent
    await prisma.contact.updateMany({ where: { id: contact.id, organizationId: active.organizationId }, data: {
      ...updateData,
    } })
    let quotationSend: { messageId?: string; summary: string } | null = null
    if (input.sendQuotation) {
      const quoteToSend = quotation || previousQuote
      if (!Number(quoteToSend.amount) || Number(quoteToSend.amount) < 0) return NextResponse.json({ error: "Enter a quotation amount before sending." }, { status: 400 })
      quotationSend = await sendHomecareQuotation(active.organizationId, contact, quoteToSend)
      const sentAt = new Date().toISOString()
      const fresh = await prisma.contact.findFirst({ where: { id: contact.id, organizationId: active.organizationId }, select: { metadata: true } })
      const freshMetadata = record(fresh?.metadata)
      const freshAttrs = record(freshMetadata.attributes)
      await prisma.contact.updateMany({ where: { id: contact.id, organizationId: active.organizationId }, data: { metadata: { ...freshMetadata,
        attributes: { ...freshAttrs, lead_status: "Quotation Sent" },
        quotation: { ...quoteToSend, currency: "INR", status: "SENT", sentAt, updatedAt: sentAt },
      } as Prisma.InputJsonValue } })
    }
    if (input.assignedUserId !== undefined) {
      const conversation = await prisma.conversation.findFirst({ where: { organizationId: active.organizationId, contactId: contact.id }, orderBy: { lastMessageAt: "desc" } })
      if (conversation) await prisma.conversation.updateMany({ where: { id: conversation.id, organizationId: active.organizationId }, data: { assignedUserId: input.assignedUserId || null } })
    }
    return NextResponse.json({ ok: true, quotationSend })
  } catch (error) {
    const status = error instanceof z.ZodError ? 400 : Number(record(error).status) || 500
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update lead." }, { status })
  }
}
