import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getAdminSession } from "@/lib/auth/admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Live operational summary for the owner/admin console.  It intentionally
// excludes environment values, tokens and customer payloads.
export async function GET() {
  const startedAt = Date.now()
  try {
    const admin = await getAdminSession()
    if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 })

    const [database, activeOrganizations, connectedWabas, failedWebhooks, failedDeliveries, openTickets] = await Promise.all([
      prisma.$queryRaw`SELECT 1`.then(() => "up" as const).catch(() => "down" as const),
      prisma.organization.count({ where: { status: { in: ["ACTIVE", "TRIAL"] } } }),
      prisma.waba.count({ where: { status: "CONNECTED" } }),
      prisma.webhookEvent.count({ where: { OR: [{ status: "FAILED" }, { status: "ERROR" }] } }),
      prisma.campaignRecipient.count({ where: { status: "FAILED" } }),
      prisma.supportTicket.count({ where: { status: { notIn: ["CLOSED", "RESOLVED"] } } }),
    ])

    const status = database === "up" ? "operational" : "degraded"
    return NextResponse.json({
      ok: database === "up",
      status,
      checkedAt: new Date().toISOString(),
      responseMs: Date.now() - startedAt,
      services: { api: "up", database },
      counters: { activeOrganizations, connectedWabas, failedWebhooks, failedDeliveries, openTickets },
    }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load system status." }, { status: 500, headers: { "Cache-Control": "no-store" } })
  }
}
