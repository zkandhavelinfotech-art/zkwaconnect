import { NextResponse } from "next/server"
import { assertAdminSession } from "@/lib/auth/admin"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function classify(error: string | null) {
  const value = (error || "").toLowerCase()
  if (value.includes("signature")) return "Signature verification issue"
  if (value.includes("waba") || value.includes("workspace")) return "Account mapping issue"
  if (value.includes("timeout") || value.includes("temporarily")) return "Temporary processing issue"
  return error ? "Webhook processing issue" : "No error detail recorded"
}

export async function GET() {
  try {
    await assertAdminSession()
    const now = new Date()
    const oldSentBefore = new Date(now.getTime() - 30 * 60_000)
    const staleProcessingBefore = new Date(now.getTime() - 2 * 60_000)
    const statusEvent = { eventType: { startsWith: "whatsapp.status." } }
    const [sent, delivered, read, failed, oldSent, webhookFailed, unmatched, staleProcessing, inboundFailed, inboundStale, lastReceipt, recentIssues, inboundIssues] = await Promise.all([
      prisma.message.count({ where: { direction: "OUTBOUND", status: "SENT" } }),
      prisma.message.count({ where: { direction: "OUTBOUND", status: "DELIVERED" } }),
      prisma.message.count({ where: { direction: "OUTBOUND", status: "READ" } }),
      prisma.message.count({ where: { direction: "OUTBOUND", status: "FAILED" } }),
      prisma.message.count({ where: { direction: "OUTBOUND", status: "SENT", externalMessageId: { not: null }, sentAt: { lt: oldSentBefore } } }),
      prisma.webhookEvent.count({ where: { ...statusEvent, status: "FAILED" } }),
      prisma.webhookEvent.count({ where: { ...statusEvent, status: "UNMATCHED" } }),
      prisma.webhookEvent.count({ where: { ...statusEvent, status: "PROCESSING", createdAt: { lt: staleProcessingBefore } } }),
      prisma.inboundMessageReceipt.count({ where: { status: "FAILED" } }),
      prisma.inboundMessageReceipt.count({ where: { status: { startsWith: "PROCESSING:" }, updatedAt: { lt: staleProcessingBefore } } }),
      prisma.webhookEvent.findFirst({ where: statusEvent, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
      prisma.webhookEvent.findMany({
        where: { ...statusEvent, OR: [{ status: "FAILED" }, { status: "UNMATCHED" }, { status: "PROCESSING", createdAt: { lt: staleProcessingBefore } }] },
        orderBy: { createdAt: "desc" }, take: 50,
        select: { id: true, organization: { select: { name: true } }, eventType: true, status: true, error: true, createdAt: true },
      }),
      prisma.inboundMessageReceipt.findMany({
        where: { OR: [{ status: "FAILED" }, { status: { startsWith: "PROCESSING:" }, updatedAt: { lt: staleProcessingBefore } }] },
        orderBy: { updatedAt: "desc" }, take: 50,
        select: { id: true, organization: { select: { name: true } }, status: true, error: true, updatedAt: true },
      }),
    ])
    return NextResponse.json({ checkedAt: now.toISOString(), counts: { sent, delivered, read, failed, oldSent, webhookFailed, unmatched, staleProcessing, inboundFailed, inboundStale }, lastReceiptAt: lastReceipt?.createdAt.toISOString() || null,
      issues: [...recentIssues.map(event => ({ id: `status-${event.id}`, workspace: event.organization?.name || "Unmatched workspace", event: event.eventType, status: event.status, createdAt: event.createdAt.toISOString(), reason: classify(event.error) })),
        ...inboundIssues.map(event => ({ id: `inbound-${event.id}`, workspace: event.organization.name, event: "whatsapp.inbound.message", status: event.status === "FAILED" ? "FAILED" : "STALE PROCESSING", createdAt: event.updatedAt.toISOString(), reason: classify(event.error) }))]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50) })
  } catch (error) {
    console.error("[admin delivery health]", error)
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load delivery health." }, { status: (error as { status?: number })?.status || 500 })
  }
}
