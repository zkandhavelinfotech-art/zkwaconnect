import { NextResponse } from "next/server"
import { requireMember, errorStatus } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { HOMECARE_CLIENTS } from "@/lib/homecare-agency"
import { issueCandidateDocumentToken, objectRecord } from "@/lib/homecare-candidate-documents"
import { Prisma } from "@/generated/prisma/client"

export const runtime = "nodejs"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId, userId } = await requireMember({ manager: true })
    const { id } = await context.params
    const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { slug: true, name: true } })
    if (!HOMECARE_CLIENTS.some(client => client.slugs.includes(organization?.slug as never)))
      return NextResponse.json({ error: "Candidate document uploads are available only in the homecare workspaces." }, { status: 403 })
    const contact = await prisma.contact.findFirst({ where: { id, organizationId }, select: { id: true, tags: true, metadata: true } })
    if (!contact) return NextResponse.json({ error: "Lead not found in this workspace." }, { status: 404 })
    const tags = Array.isArray(contact.tags) ? contact.tags.map(String) : []
    if (!tags.includes("job-seeker")) return NextResponse.json({ error: "Only job seeker records can receive document upload links." }, { status: 400 })
    const issued = issueCandidateDocumentToken(organizationId, contact.id)
    const metadata = objectRecord(contact.metadata)
    const updated = await prisma.contact.updateMany({ where: { id: contact.id, organizationId }, data: { metadata: {
      ...metadata, candidateDocumentUpload: { tokenHash: issued.tokenHash, expiresAt: new Date(issued.expiresAt).toISOString(), issuedBy: userId },
    } as Prisma.InputJsonValue } })
    if (!updated.count) return NextResponse.json({ error: "Lead ownership changed. Refresh and retry." }, { status: 409 })
    const origin = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin
    return NextResponse.json({ ok: true, url: `${origin.replace(/\/+$/, "")}/candidate-documents/${issued.token}`,
      expiresAt: new Date(issued.expiresAt).toISOString(), businessName: organization?.name || "Homecare Service Agency" })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create an upload link." }, { status: errorStatus(error) })
  }
}
