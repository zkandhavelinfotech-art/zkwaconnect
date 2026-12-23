import { NextResponse } from "next/server"
import { assertAdminSession } from "@/lib/auth/admin"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function summarizeFailure(error: string | null) {
  const message = (error || "").toLowerCase()
  if (!error) return "No error detail recorded"
  if (message.includes("meta") || message.includes("whatsapp") || message.includes("token")) return "WhatsApp or Meta connection issue"
  if (message.includes("timeout") || message.includes("network") || message.includes("temporarily")) return "Temporary provider or network issue"
  if (message.includes("permission") || message.includes("forbidden") || message.includes("unauthorized")) return "Permission issue"
  if (message.includes("limit") || message.includes("quota")) return "Plan or rate limit"
  return "Workflow execution failed"
}

export async function GET() {
  try {
    await assertAdminSession()
    const now = new Date()
    const staleBefore = new Date(now.getTime() - 10 * 60_000)
    const [running, waiting, stale, failed, completed, recentIssues] = await Promise.all([
      prisma.automationExecution.count({ where: { status: "RUNNING" } }),
      prisma.automationExecution.count({ where: { status: "WAITING" } }),
      prisma.automationExecution.count({ where: { status: "RUNNING", startedAt: { lt: staleBefore } } }),
      prisma.automationExecution.count({ where: { status: "FAILED" } }),
      prisma.automationExecution.count({ where: { status: "COMPLETED" } }),
      prisma.automationExecution.findMany({
        where: { OR: [{ status: "FAILED" }, { status: "RUNNING", startedAt: { lt: staleBefore } }] },
        orderBy: { startedAt: "desc" },
        take: 50,
        select: {
          id: true, status: true, triggerType: true, error: true, startedAt: true,
          finishedAt: true, durationMs: true, retrySafe: true,
          organization: { select: { name: true } }, workflow: { select: { name: true, handoffToHuman: true } },
        },
      }),
    ])
    return NextResponse.json({ checkedAt: now.toISOString(), counts: { running, waiting, stale, failed, completed }, issues: recentIssues.map(run => ({
      id: run.id, status: run.status, workspace: run.organization.name, workflow: run.workflow.name,
      trigger: run.triggerType, startedAt: run.startedAt.toISOString(), finishedAt: run.finishedAt?.toISOString() || null,
      durationMs: run.durationMs, retrySafe: run.retrySafe, handoffConfigured: run.workflow.handoffToHuman,
      reason: summarizeFailure(run.error),
    })) })
  } catch (error) {
    console.error("[admin automation runs]", error)
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load automation runs." }, { status: (error as { status?: number })?.status || 500 })
  }
}
