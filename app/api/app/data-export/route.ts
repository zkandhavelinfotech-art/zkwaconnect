import { requireMember, errorStatus } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// A tenant-scoped NDJSON export. Each line is a standalone record so large
// workspaces can be streamed without loading the full dataset into memory.
export async function GET() {
  try {
    const member = await requireMember({ manager: true })
    const organizationId = member.organizationId
    await prisma.auditLog.create({ data: { organizationId, userId: member.userId, actorType: "USER",
      action: "DATA_EXPORT_WORKSPACE", resource: "Organization", resourceId: organizationId, metadata: { format: "NDJSON" } } })

    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        void (async () => {
          const write = (type: string, data: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify({ type, data })}\n`))
          async function page<T extends { id: string }>(load: (cursor?: string) => Promise<T[]>, type: string) {
            let cursor: string | undefined
            while (true) {
              const rows = await load(cursor)
              for (const row of rows) write(type, row)
              if (rows.length < 500) break
              cursor = rows[rows.length - 1].id
            }
          }
          try {
            write("workspace", await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: {
              id: true, name: true, country: true, currency: true, timezone: true, locale: true, createdAt: true,
            } }))
            await page(cursor => prisma.contact.findMany({ where: { organizationId }, orderBy: { id: "asc" }, take: 500,
              ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, name: true, phone: true, email: true, tags: true,
                metadata: true, optedIn: true, source: true, createdAt: true, updatedAt: true } }), "contact")
            await page(cursor => prisma.conversation.findMany({ where: { organizationId }, orderBy: { id: "asc" }, take: 500,
              ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, contactId: true, status: true, assignedUserId: true,
                lastMessageAt: true, createdAt: true, updatedAt: true } }), "conversation")
            await page(cursor => prisma.message.findMany({ where: { conversation: { organizationId } }, orderBy: { id: "asc" }, take: 500,
              ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, conversationId: true, externalMessageId: true, direction: true,
                type: true, content: true, status: true, sentAt: true, deliveredAt: true, readAt: true, createdAt: true } }), "message")
            await page(cursor => prisma.campaign.findMany({ where: { organizationId }, orderBy: { id: "asc" }, take: 500,
              ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true, name: true, status: true, audienceType: true,
                totalCount: true, sentCount: true, deliveredCount: true, readCount: true, failedCount: true, scheduledAt: true, createdAt: true, updatedAt: true } }), "campaign")
            controller.close()
          } catch (error) { controller.error(error) }
        })()
      },
    })
    const date = new Date().toISOString().slice(0, 10)
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8",
      "Content-Disposition": `attachment; filename="zkwaconnect-workspace-${date}.ndjson"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } })
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not export workspace data." }, { status: errorStatus(error) })
  }
}
