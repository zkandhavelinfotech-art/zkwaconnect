import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { fail, sessionUser } from "@/lib/partners/http"
import { partnerClientScope, requirePartner } from "@/lib/partners/partners"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "reports.read" })
    const where = partnerClientScope(partner, partner.id)
    const clients = await prisma.organization.findMany({ where, select: { id: true, name: true } })
    const items = await prisma.notification.findMany({ where: { organizationId: { in: clients.map(client => client.id) } }, orderBy: { createdAt: "desc" }, take: 100,
      select: { id: true, organizationId: true, type: true, title: true, message: true, readAt: true, metadata: true, createdAt: true } })
    const clientNames = new Map(clients.map(client => [client.id, client.name]))
    return NextResponse.json({ items: items.map(item => ({ ...item, clientName: clientNames.get(item.organizationId) || "Client" })) })
  } catch (error) { return fail(error) }
}
