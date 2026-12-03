import { NextResponse } from "next/server"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { getFile, deleteFile } from "@/lib/storage"
import { requireMember, errorStatus } from "@/lib/auth/member"
import { objectRecord, type CandidateDocument } from "@/lib/homecare-candidate-documents"

export const runtime = "nodejs"

export async function GET(_request: Request, context: { params: Promise<{ id: string; documentId: string }> }) {
  try {
    const { organizationId } = await requireMember()
    const { id, documentId } = await context.params
    const contact = await prisma.contact.findFirst({ where: { id, organizationId }, select: { tags: true, metadata: true } })
    if (!contact || !(Array.isArray(contact.tags) && contact.tags.includes("job-seeker"))) return NextResponse.json({ error: "Document not found." }, { status: 404 })
    const metadata = objectRecord(contact.metadata)
    const docs = Array.isArray(metadata.candidateDocuments) ? metadata.candidateDocuments as CandidateDocument[] : []
    const doc = docs.find(item => item.id === documentId)
    if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 })
    const bytes = await getFile("candidate-documents", doc.storageKey)
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": doc.mime, "Content-Length": String(bytes.length),
      "Content-Disposition": `attachment; filename="${doc.name.replace(/["\\\r\n]/g, "_")}"`,
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not download document." }, { status: errorStatus(error) })
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string; documentId: string }> }) {
  try {
    const { organizationId, userId } = await requireMember({ manager: true })
    const { id, documentId } = await context.params
    const contact = await prisma.contact.findFirst({ where: { id, organizationId }, select: { tags: true, metadata: true } })
    if (!contact || !(Array.isArray(contact.tags) && contact.tags.includes("job-seeker"))) return NextResponse.json({ error: "Document not found." }, { status: 404 })
    const metadata = objectRecord(contact.metadata)
    const docs = Array.isArray(metadata.candidateDocuments) ? metadata.candidateDocuments as CandidateDocument[] : []
    const doc = docs.find(item => item.id === documentId)
    if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 })
    await deleteFile("candidate-documents", doc.storageKey)
    await prisma.contact.update({ where: { id, organizationId }, data: { metadata: {
      ...metadata, candidateDocuments: docs.filter(item => item.id !== documentId),
    } as Prisma.InputJsonValue } })
    await prisma.auditLog.create({ data: { organizationId, userId, actorType: "USER", action: "CANDIDATE_DOCUMENT_DELETED",
      resource: "Contact", resourceId: id, metadata: { documentId, filename: doc.name } as Prisma.InputJsonValue } }).catch(() => null)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not delete document." }, { status: errorStatus(error) })
  }
}
