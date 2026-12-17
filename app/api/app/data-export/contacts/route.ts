import { NextResponse } from "next/server"
import { requireMember, errorStatus } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { csvCell } from "@/lib/privacy/csv"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const member = await requireMember({ manager: true })
    await prisma.auditLog.create({ data: { organizationId: member.organizationId, userId: member.userId, actorType: "USER",
      action: "DATA_EXPORT_CONTACTS", resource: "Contact", metadata: { format: "CSV" } } })

    const encoder = new TextEncoder()
    const headers = ["id", "name", "phone", "email", "tags", "metadata", "opted_in", "source", "created_at", "updated_at"]
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        void (async () => {
          try {
            controller.enqueue(encoder.encode(`\uFEFF${headers.join(",")}\r\n`))
            let cursor: string | undefined
            while (true) {
              const rows = await prisma.contact.findMany({
                where: { organizationId: member.organizationId }, orderBy: { id: "asc" }, take: 500,
                ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
                select: { id: true, name: true, phone: true, email: true, tags: true, metadata: true, optedIn: true, source: true, createdAt: true, updatedAt: true },
              })
              if (!rows.length) break
              const content = rows.map(row => [row.id, row.name, row.phone, row.email, row.tags, row.metadata, row.optedIn, row.source, row.createdAt, row.updatedAt].map(csvCell).join(",")).join("\r\n")
              controller.enqueue(encoder.encode(`${content}\r\n`))
              cursor = rows[rows.length - 1].id
              if (rows.length < 500) break
            }
            controller.close()
          } catch (error) { controller.error(error) }
        })()
      },
    })
    return new Response(stream, { headers: {
      "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="zkwaconnect-contacts-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not export workspace contacts." }, { status: errorStatus(error) })
  }
}
