import { NextResponse } from "next/server"
import { prisma }        from "@/lib/db/prisma"
import { getSession }    from "@/lib/auth/session"
import { DEMO_WORKSPACE_SLUGS } from "@/lib/workspaces/demo"

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.user || session.user.adminRole === "NONE")
      return NextResponse.json({ error: "Admin access required" }, { status: 403 })

    // An optional dashboard card must not take the whole owner console down.
    // Return safe fallbacks and expose a degraded state if a legacy database is
    // temporarily missing one non-critical table/column during an upgrade.
    const checks = await Promise.allSettled([
      prisma.organization.count({ where: { slug: { notIn: [...DEMO_WORKSPACE_SLUGS] } } }),
      prisma.organization.count({ where: { slug: { notIn: [...DEMO_WORKSPACE_SLUGS] }, status: "ACTIVE" } }),
      prisma.organization.count({ where: { slug: { notIn: [...DEMO_WORKSPACE_SLUGS] }, status: "TRIAL" } }),
      prisma.payment.count({ where: { status: "PENDING" } }),
      prisma.message.count({ where: { conversation: { organization: { slug: { notIn: [...DEMO_WORKSPACE_SLUGS] } } } } }),
      prisma.webhookEvent.findMany({
        orderBy: { createdAt: "desc" }, take: 5,
        select: { id:true, eventType:true, status:true, createdAt:true, wabaId:true },
      }),
      prisma.platformSetting.findUnique({ where: { key: "system_cron_meta_token_health" }, select: { value: true } }),
    ])
    const number = (index: number) => checks[index].status === "fulfilled" ? checks[index].value as number : 0
    const webhooks = checks[5].status === "fulfilled" ? checks[5].value : []
    const cronSetting = checks[6].status === "fulfilled" ? checks[6].value : null
    const cronValue = cronSetting?.value && typeof cronSetting.value === "object" ? cronSetting.value as Record<string, unknown> : null
    const cronStartedAt = typeof cronValue?.startedAt === "string" ? cronValue.startedAt : null
    const cronCompletedAt = typeof cronValue?.completedAt === "string" ? cronValue.completedAt : null
    const staleAfter = 36 * 60 * 60 * 1000
    const runningTooLong = cronValue?.status === "running" && cronStartedAt && Date.now() - Date.parse(cronStartedAt) > 30 * 60 * 1000
    const completedTooLongAgo = cronCompletedAt && Date.now() - Date.parse(cronCompletedAt) > staleAfter
    const cronStatus = !cronValue ? "not_seen" : runningTooLong || completedTooLongAgo ? "stale" : String(cronValue.status || "unknown")
    const failed = checks.map((item, index) => item.status === "rejected" ? index : null).filter((value): value is number => value !== null)
    if (failed.length) console.error("[admin health] degraded checks", failed, checks.filter(item => item.status === "rejected").map(item => item.reason))

    return NextResponse.json({
      stats: { totalOrgs: number(0), activeOrgs: number(1), trialOrgs: number(2), pendingPayments: number(3), totalMessages: number(4) },
      recentWebhooks: webhooks,
      backgroundJobs: { metaReconciliation: { status: cronStatus, startedAt: cronStartedAt, completedAt: cronCompletedAt,
        result: cronValue?.result || null } },
      health: { db: failed.length ? "degraded" : "ok", api: "ok", timestamp: new Date().toISOString(), failedChecks: failed },
    })
  } catch (e) {
    console.error("[admin health] request failed", e)
    return NextResponse.json({ error: "Admin session or database check failed. Sign out and sign in again; if it persists, inspect the server log labelled [admin health]." }, { status: 500 })
  }
}
