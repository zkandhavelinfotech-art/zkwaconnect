import { NextResponse } from "next/server"
import { prisma }        from "@/lib/db/prisma"
import { getSession }    from "@/lib/auth/session"

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.user || session.user.adminRole === "NONE")
      return NextResponse.json({ error: "Admin access required" }, { status: 403 })

    // An optional dashboard card must not take the whole owner console down.
    // Return safe fallbacks and expose a degraded state if a legacy database is
    // temporarily missing one non-critical table/column during an upgrade.
    const checks = await Promise.allSettled([
      prisma.organization.count(),
      prisma.organization.count({ where: { status: "ACTIVE" } }),
      prisma.organization.count({ where: { status: "TRIAL" } }),
      prisma.payment.count({ where: { status: "PENDING" } }),
      prisma.message.count(),
      prisma.webhookEvent.findMany({
        orderBy: { createdAt: "desc" }, take: 5,
        select: { id:true, eventType:true, status:true, createdAt:true, wabaId:true },
      }),
    ])
    const number = (index: number) => checks[index].status === "fulfilled" ? checks[index].value as number : 0
    const webhooks = checks[5].status === "fulfilled" ? checks[5].value : []
    const failed = checks.map((item, index) => item.status === "rejected" ? index : null).filter((value): value is number => value !== null)
    if (failed.length) console.error("[admin health] degraded checks", failed, checks.filter(item => item.status === "rejected").map(item => item.reason))

    return NextResponse.json({
      stats: { totalOrgs: number(0), activeOrgs: number(1), trialOrgs: number(2), pendingPayments: number(3), totalMessages: number(4) },
      recentWebhooks: webhooks,
      health: { db: failed.length ? "degraded" : "ok", api: "ok", timestamp: new Date().toISOString(), failedChecks: failed },
    })
  } catch (e) {
    console.error("[admin health] request failed", e)
    return NextResponse.json({ error: "Admin session or database check failed. Sign out and sign in again; if it persists, inspect the server log labelled [admin health]." }, { status: 500 })
  }
}
