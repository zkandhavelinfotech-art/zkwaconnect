import crypto from "node:crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { sessionUser, fail } from "@/lib/partners/http"
import { partnerAccountAllowed, partnerClientScope, requirePartner } from "@/lib/partners/partners"
import { scopedApprovalQueue, type CampaignApproval } from "@/lib/partners/campaign-approvals"

export const dynamic = "force-dynamic"
const settingPrefix = (partnerId: string) => `partner_campaign_approval_${partnerId}_`
async function readQueue(partnerId: string): Promise<CampaignApproval[]> {
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: settingPrefix(partnerId) } }, orderBy: { updatedAt: "desc" }, take: 1000, select: { value: true } })
  return rows.flatMap(row => row.value && typeof row.value === "object" && !Array.isArray(row.value) ? [row.value as unknown as CampaignApproval] : [])
}

const actionSchema = z.object({ clientId: z.string().min(1), platform: z.enum(["META", "GOOGLE"]), accountId: z.string().min(1), campaignId: z.string().min(1),
  action: z.enum(["pause", "resume", "update", "delete"]), changes: z.object({ name: z.string().trim().min(2).max(128).optional(), dailyBudget: z.number().positive().max(10_000_000).optional(), startDate: z.string().optional(), endDate: z.string().optional() }).default({}) })

export async function GET() {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "campaigns.read" })
    const queue = await readQueue(partner.id)
    const clients = Array.isArray(partner.clientScope) ? partner.clientScope.filter((id): id is string => typeof id === "string") : null
    return NextResponse.json({ approvals: scopedApprovalQueue(queue, partner.id, clients) }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) { return fail(error) }
}

export async function POST(request: Request) {
  try {
    const user = await sessionUser()
    const input = await request.json() as Record<string, unknown>
    const intent = z.enum(["request", "approve", "reject"]).parse(input.intent)
    const partner = await requirePartner(user.id, { active: true, permission: intent === "request" ? "campaigns.manage" : "campaigns.approve" })
    if (intent === "request") {
      const action = actionSchema.parse(input)
      const client = await prisma.organization.findFirst({ where: { id: action.clientId, partnerId: partner.id }, select: { id: true } })
      if (!client) return NextResponse.json({ error: "Client not found." }, { status: 404 })
      partnerClientScope(partner, partner.id, action.clientId)
      if (!partnerAccountAllowed(partner, action.clientId, action.platform, action.accountId)) return NextResponse.json({ error: "You do not have access to this advertising account." }, { status: 403 })
      const approval: CampaignApproval = { ...action, id: crypto.randomUUID(), partnerId: partner.id, requestedBy: user.id, requestedAt: new Date().toISOString(), status: "PENDING" }
      await prisma.platformSetting.create({ data: { key: `${settingPrefix(partner.id)}${approval.id}`, value: approval as unknown as Prisma.InputJsonValue } })
      await prisma.auditLog.create({ data: { organizationId: partner.organizationId, userId: user.id, actorType: "USER", action: "PARTNER_CAMPAIGN_APPROVAL_REQUESTED", resource: "Campaign", resourceId: action.campaignId,
        metadata: { approvalId: approval.id, clientId: action.clientId, platform: action.platform, accountId: action.accountId, requestedAction: action.action, changes: action.changes } } })
      return NextResponse.json({ ok: true, approval }, { status: 201 })
    }
    const approvalId = z.string().uuid().parse(input.approvalId)
    const key = `${settingPrefix(partner.id)}${approvalId}`
    const row = await prisma.platformSetting.findUnique({ where: { key } })
    if (!row || !row.value || typeof row.value !== "object" || Array.isArray(row.value)) return NextResponse.json({ error: "Approval request not found." }, { status: 404 })
    const current = row.value as unknown as CampaignApproval
    if (current.partnerId !== partner.id) return NextResponse.json({ error: "Approval request not found." }, { status: 404 })
    if (current.status !== "PENDING") return NextResponse.json({ error: "This approval request has already been decided." }, { status: 409 })
    const now = new Date().toISOString()
    const decided = { ...current, status: intent === "approve" ? "APPROVED" as const : "REJECTED" as const, decidedBy: user.id, decidedAt: now }
    const saved = await prisma.platformSetting.updateMany({ where: { key, updatedAt: row.updatedAt }, data: { value: decided as unknown as Prisma.InputJsonValue } })
    if (saved.count !== 1) return NextResponse.json({ error: "This approval was updated by another teammate. Refresh and try again." }, { status: 409 })
    await prisma.auditLog.create({ data: { organizationId: partner.organizationId, userId: user.id, actorType: "USER", action: `PARTNER_CAMPAIGN_APPROVAL_${intent.toUpperCase()}`,
      resource: "Campaign", resourceId: current.campaignId, metadata: { approvalId, clientId: current.clientId, platform: current.platform, accountId: current.accountId, requestedAction: current.action } } })
    return NextResponse.json({ ok: true, approval: decided })
  } catch (error) { return fail(error) }
}
