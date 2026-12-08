import { NextResponse } from "next/server"
import { insensitive, prisma } from "@/lib/db/prisma"
import { getAdminSession } from "@/lib/auth/admin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type LogEntry = { id: string; source: "WEBHOOK" | "DELIVERY" | "AUDIT"; message: string; status: string; organization: string | null; createdAt: Date }

// Uses persisted failure records only; it does not attempt to expose process
// memory or server-console output, which would be unreliable and unsafe.
export async function GET(request: Request) {
  try {
    const admin = await getAdminSession()
    if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 })
    const requested = Number(new URL(request.url).searchParams.get("limit") || 40)
    const limit = Number.isFinite(requested) ? Math.min(Math.max(Math.floor(requested), 1), 100) : 40

    const [webhooks, deliveries, audits] = await Promise.all([
      prisma.webhookEvent.findMany({
        where: { OR: [{ status: "FAILED" }, { status: "ERROR" }, { error: { not: null } }] }, orderBy: { createdAt: "desc" }, take: limit,
        select: { id: true, eventType: true, error: true, status: true, createdAt: true, organization: { select: { name: true } } },
      }),
      prisma.campaignRecipient.findMany({
        where: { status: "FAILED" }, orderBy: { failedAt: "desc" }, take: limit,
        select: { id: true, errorCode: true, errorMessage: true, failedAt: true, createdAt: true, campaign: { select: { organization: { select: { name: true } } } } },
      }),
      prisma.auditLog.findMany({
        where: { OR: [{ action: { contains: "ERROR", ...insensitive() } }, { action: { contains: "FAIL", ...insensitive() } }] }, orderBy: { createdAt: "desc" }, take: limit,
        select: { id: true, action: true, resource: true, createdAt: true, organization: { select: { name: true } } },
      }),
    ])

    const logs: LogEntry[] = [
      ...webhooks.map(row => ({ id: row.id, source: "WEBHOOK" as const, message: row.error || row.eventType, status: row.status, organization: row.organization?.name || null, createdAt: row.createdAt })),
      ...deliveries.map(row => ({ id: row.id, source: "DELIVERY" as const, message: [row.errorCode, row.errorMessage].filter(Boolean).join(": ") || "Message delivery failed", status: "FAILED", organization: row.campaign.organization.name, createdAt: row.failedAt || row.createdAt })),
      ...audits.map(row => ({ id: row.id, source: "AUDIT" as const, message: `${row.action}${row.resource ? ` · ${row.resource}` : ""}`, status: "ERROR", organization: row.organization?.name || null, createdAt: row.createdAt })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit)

    return NextResponse.json({ ok: true, logs: logs.map(entry => ({ ...entry, createdAt: entry.createdAt.toISOString() })), total: logs.length, limit }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load error logs." }, { status: 500, headers: { "Cache-Control": "no-store" } })
  }
}
