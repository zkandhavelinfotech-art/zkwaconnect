import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { fail, sessionUser } from "@/lib/partners/http"
import { requirePartner } from "@/lib/partners/partners"

export async function GET() {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "audit.read" })
    const items = await prisma.auditLog.findMany({ where: { organizationId: partner.organizationId, action: { startsWith: "PARTNER_" } }, orderBy: { createdAt: "desc" }, take: 100,
      select: { id: true, userId: true, action: true, resource: true, resourceId: true, metadata: true, createdAt: true } })
    return NextResponse.json({ items })
  } catch (error) { return fail(error) }
}
