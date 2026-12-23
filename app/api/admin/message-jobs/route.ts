import { NextResponse } from "next/server"
import { assertAdminSession } from "@/lib/auth/admin"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function classify(error: string | null) {
  const value = (error || "").toLowerCase()
  if (value.includes("worker stopped") || value.includes("delivery response was lost") || value.includes("did not confirm the send response")) return "Delivery uncertain — verify in WhatsApp before retrying"
  if (value.includes("auth") || value.includes("token") || value.includes("permission")) return "Authentication or permission issue"
  if (value.includes("rate") || value.includes("limit")) return "Provider rate limit"
  if (value.includes("timeout") || value.includes("network") || value.includes("fetch failed")) return "Temporary network or provider issue"
  if (!error) return "No error detail recorded"
  return "Provider rejected or send failed"
}

export async function GET() {
  try {
    await assertAdminSession()
    const now = new Date()
    const staleBefore = new Date(now.getTime() - 2 * 60_000)
    const [queued, due, sending, staleSending, failed, sent, recentFailures] = await Promise.all([
      prisma.messageJob.count({ where: { status: "QUEUED" } }),
      prisma.messageJob.count({ where: { status: "QUEUED", nextAttemptAt: { lte: now } } }),
      prisma.messageJob.count({ where: { status: "SENDING" } }),
      prisma.messageJob.count({ where: { status: "SENDING", lockedAt: { lt: staleBefore } } }),
      prisma.messageJob.count({ where: { status: "FAILED" } }),
      prisma.messageJob.count({ where: { status: "SENT" } }),
      prisma.messageJob.findMany({
        where: { status: "FAILED" },
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: { id: true, organization: { select: { name: true } }, attempts: true, maxAttempts: true, createdAt: true, updatedAt: true, lastError: true },
      }),
    ])
    return NextResponse.json({ checkedAt: now.toISOString(), counts: { queued, due, sending, staleSending, failed, sent }, failures: recentFailures.map(job => ({
      id: job.id, workspace: job.organization.name, attempts: job.attempts, maxAttempts: job.maxAttempts,
      createdAt: job.createdAt.toISOString(), updatedAt: job.updatedAt.toISOString(), reason: classify(job.lastError),
    })) })
  } catch (error) {
    console.error("[admin message jobs]", error)
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load message queue." }, { status: (error as { status?: number })?.status || 500 })
  }
}
