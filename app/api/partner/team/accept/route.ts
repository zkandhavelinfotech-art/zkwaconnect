import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { hashInviteToken } from "@/lib/team"
import { fail, sessionUser } from "@/lib/partners/http"

export async function POST(request: Request) {
  try {
    const user = await sessionUser()
    const { token } = z.object({ token: z.string().min(30).max(200) }).parse(await request.json())
    const invite = await prisma.partnerInvitation.findUnique({ where: { tokenHash: hashInviteToken(token) }, include: { partner: { select: { organizationId: true } } } })
    if (!invite || invite.acceptedAt || invite.expiresAt <= new Date()) return NextResponse.json({ error: "This invitation is invalid or expired." }, { status: 404 })
    if (user.email.toLowerCase() !== invite.email.toLowerCase()) return NextResponse.json({ error: `Sign in as ${invite.email} to accept this invitation.` }, { status: 403 })
    await prisma.$transaction(async tx => {
      await tx.partnerMember.create({ data: { partnerId: invite.partnerId, userId: user.id, role: invite.role,
        clientScope: invite.clientScope ?? undefined, accountScope: invite.accountScope ?? undefined, permissions: invite.permissions ?? undefined } })
      await tx.partnerInvitation.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } })
      await tx.auditLog.create({ data: { userId: user.id, organizationId: invite.partner.organizationId, actorType: "USER", action: "PARTNER_INVITATION_ACCEPTED", resource: "PartnerInvitation", resourceId: invite.id } })
    })
    return NextResponse.json({ ok: true, message: "You joined the agency team." })
  } catch (error) { return fail(error) }
}
