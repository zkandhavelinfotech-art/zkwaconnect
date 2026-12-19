import { NextResponse } from "next/server"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { emailConfigured, sendEmail } from "@/lib/email"
import { hashInviteToken, newInviteToken, inviteBase } from "@/lib/team"
import { fail, sessionUser } from "@/lib/partners/http"
import { requirePartner } from "@/lib/partners/partners"
import { accountScopesFitClientScope } from "@/lib/partners/scopes"

export const dynamic = "force-dynamic"
const roles = ["AGENCY_ADMIN", "CAMPAIGN_MANAGER", "MARKETING_EXECUTIVE", "CLIENT_READ_ONLY"] as const
const permissionCatalog = ["team.manage", "clients.manage", "campaigns.manage", "campaigns.approve", "campaigns.read", "reports.read", "alerts.manage", "audit.read"] as const
const roleCapabilities: Record<(typeof roles)[number], string[]> = {
  AGENCY_ADMIN: [...permissionCatalog], CAMPAIGN_MANAGER: ["campaigns.manage", "campaigns.approve", "campaigns.read", "reports.read", "audit.read"],
  MARKETING_EXECUTIVE: ["campaigns.read", "reports.read"], CLIENT_READ_ONLY: ["campaigns.read", "reports.read"],
}
const scope = z.object({ clientIds: z.array(z.string()).max(500).nullable().optional(), accountScope: z.array(z.object({ organizationId: z.string(), platform: z.enum(["META", "GOOGLE"]), accountId: z.string() })).max(1000).nullable().optional() })

export async function GET() {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "team.manage" })
    const [members, invitations, clients] = await Promise.all([
      prisma.partnerMember.findMany({ where: { partnerId: partner.id }, orderBy: { createdAt: "asc" } }),
      prisma.partnerInvitation.findMany({ where: { partnerId: partner.id, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, email: true, role: true, expiresAt: true, clientScope: true, accountScope: true } }),
      prisma.organization.findMany({ where: { partnerId: partner.id }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ])
    const users = await prisma.user.findMany({ where: { id: { in: members.map(member => member.userId) } }, select: { id: true, name: true, email: true } })
    return NextResponse.json({ currentMemberId: partner.memberId, members: members.map(member => ({ ...member, user: users.find(item => item.id === member.userId) || null })), invitations, clients, permissionCatalog })
  } catch (error) { return fail(error) }
}

export async function POST(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "team.manage" })
    if (!emailConfigured()) return NextResponse.json({ error: "Configure SMTP before sending team invitations." }, { status: 409 })
    const input = z.object({ email: z.string().trim().email().toLowerCase(), role: z.enum(roles), permissions: z.array(z.enum(permissionCatalog)).optional(), ...scope.shape }).parse(await request.json())
    if (input.permissions?.some(permission => !roleCapabilities[input.role].includes(permission))) return NextResponse.json({ error: "Selected permissions exceed this role’s limits." }, { status: 400 })
    if (input.role === "CLIENT_READ_ONLY" && !input.clientIds?.length) return NextResponse.json({ error: "Client / read-only users must be assigned to at least one client." }, { status: 400 })
    const invitee = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })
    const existing = invitee ? await prisma.partnerMember.findUnique({ where: { partnerId_userId: { partnerId: partner.id, userId: invitee.id } } }) : null
    if (existing) return NextResponse.json({ error: "This person is already on your team." }, { status: 409 })
    const clientIds = input.clientIds ?? null
    if (clientIds?.length) {
      const count = await prisma.organization.count({ where: { partnerId: partner.id, id: { in: clientIds } } })
      if (count !== new Set(clientIds).size) return NextResponse.json({ error: "One or more selected clients are outside this agency." }, { status: 400 })
    }
    for (const account of input.accountScope || []) {
      if (!(await prisma.organization.findFirst({ where: { id: account.organizationId, partnerId: partner.id }, select: { id: true } }))) return NextResponse.json({ error: "An advertising account scope references a client outside this agency." }, { status: 400 })
      if (clientIds && !clientIds.includes(account.organizationId)) return NextResponse.json({ error: "Advertising account access must belong to an assigned client." }, { status: 400 })
    }
    if (!accountScopesFitClientScope(input.accountScope, clientIds)) return NextResponse.json({ error: "Advertising account access must belong to a client assigned to this member." }, { status: 400 })
    const token = newInviteToken(); const tokenHash = hashInviteToken(token)
    const invitation = await prisma.partnerInvitation.create({ data: { partnerId: partner.id, email: input.email, role: input.role, tokenHash, permissions: input.permissions ?? Prisma.DbNull,
      clientScope: clientIds ?? Prisma.DbNull, accountScope: input.accountScope ?? Prisma.DbNull, expiresAt: new Date(Date.now() + 7 * 86400_000) } })
    const url = `${inviteBase(request.url)}/partner/invite/${token}`
    await sendEmail({ to: input.email, subject: `Join ${partner.brandName || partner.name} on ZKWAConnect`, heading: "You’re invited to an agency team",
      paragraphs: [`Your role is ${input.role.replaceAll("_", " ").toLowerCase()}. Sign in with this email address to accept.`, "This invitation expires in 7 days."],
      button: { text: "Accept invitation", url }, brandName: partner.brandName || partner.name })
    await prisma.auditLog.create({ data: { userId: user.id, organizationId: partner.organizationId, actorType: "USER", action: "PARTNER_TEAM_INVITED", resource: "PartnerInvitation", resourceId: invitation.id, metadata: { email: input.email, role: input.role, clientScope: clientIds } } })
    return NextResponse.json({ ok: true, message: `Invitation sent to ${input.email}.` }, { status: 201 })
  } catch (error) { return fail(error) }
}

export async function PATCH(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "team.manage" })
    const input = z.object({ memberId: z.string().min(1), role: z.enum(roles).optional(), permissions: z.array(z.enum(permissionCatalog)).nullable().optional(), alertPreferences: z.record(z.string(), z.boolean()).optional(), ...scope.shape }).parse(await request.json())
    const member = await prisma.partnerMember.findFirst({ where: { id: input.memberId, partnerId: partner.id } })
    if (!member) return NextResponse.json({ error: "Team member not found." }, { status: 404 })
    if (["OWNER", "AGENCY_OWNER"].includes(member.role)) return NextResponse.json({ error: "The agency owner’s role cannot be changed here." }, { status: 409 })
    if (input.role && !roles.includes(input.role)) return NextResponse.json({ error: "Unsupported role." }, { status: 400 })
    const nextRole = input.role || member.role
    if (nextRole === "CLIENT_READ_ONLY" && !(input.clientIds ?? (Array.isArray(member.clientScope) ? member.clientScope : [])).length) return NextResponse.json({ error: "Client / read-only users must be assigned to at least one client." }, { status: 400 })
    if (input.permissions && input.permissions.some(permission => !permissionCatalog.includes(permission))) return NextResponse.json({ error: "Unsupported permission." }, { status: 400 })
    if (input.permissions?.some(permission => !roleCapabilities[nextRole as (typeof roles)[number]]?.includes(permission))) return NextResponse.json({ error: "Selected permissions exceed this role’s limits." }, { status: 400 })
    const clientIds = input.clientIds
    if (clientIds?.length) {
      const count = await prisma.organization.count({ where: { partnerId: partner.id, id: { in: clientIds } } })
      if (count !== new Set(clientIds).size) return NextResponse.json({ error: "One or more selected clients are outside this agency." }, { status: 400 })
    }
    for (const account of input.accountScope || []) if (!(await prisma.organization.findFirst({ where: { id: account.organizationId, partnerId: partner.id }, select: { id: true } }))) return NextResponse.json({ error: "An advertising account scope references a client outside this agency." }, { status: 400 })
    const effectiveClientIds = input.clientIds !== undefined
      ? input.clientIds
      : Array.isArray(member.clientScope) ? member.clientScope.filter((value): value is string => typeof value === "string") : null
    if (input.accountScope !== undefined && !accountScopesFitClientScope(input.accountScope, effectiveClientIds))
      return NextResponse.json({ error: "Advertising account access must belong to a client assigned to this member." }, { status: 400 })
    const updated = await prisma.partnerMember.update({ where: { id: member.id }, data: { role: nextRole,
      ...(input.permissions !== undefined ? { permissions: input.permissions ?? Prisma.DbNull } : input.role ? { permissions: Prisma.DbNull } : {}),
      ...(input.clientIds !== undefined ? { clientScope: input.clientIds ?? Prisma.DbNull } : {}),
      ...(input.accountScope !== undefined ? { accountScope: input.accountScope ?? Prisma.DbNull } : {}),
      ...(input.alertPreferences ? { alertPreferences: input.alertPreferences } : {}) } })
    await prisma.auditLog.create({ data: { userId: user.id, organizationId: partner.organizationId, actorType: "USER", action: "PARTNER_TEAM_UPDATED", resource: "PartnerMember", resourceId: member.id, metadata: { role: nextRole } } })
    return NextResponse.json({ ok: true, member: updated, message: "Team access updated." })
  } catch (error) { return fail(error) }
}

export async function DELETE(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "team.manage" })
    const memberId = new URL(request.url).searchParams.get("memberId") || ""
    const member = await prisma.partnerMember.findFirst({ where: { id: memberId, partnerId: partner.id } })
    if (!member) return NextResponse.json({ error: "Team member not found." }, { status: 404 })
    if (["OWNER", "AGENCY_OWNER"].includes(member.role)) return NextResponse.json({ error: "The agency owner cannot be removed." }, { status: 409 })
    await prisma.partnerMember.delete({ where: { id: member.id } })
    await prisma.auditLog.create({ data: { userId: user.id, organizationId: partner.organizationId, actorType: "USER", action: "PARTNER_TEAM_REMOVED", resource: "PartnerMember", resourceId: member.id, metadata: { userId: member.userId } } })
    return NextResponse.json({ ok: true, message: "Team member removed." })
  } catch (error) { return fail(error) }
}
