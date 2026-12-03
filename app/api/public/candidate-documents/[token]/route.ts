import crypto from "node:crypto"
import { NextResponse } from "next/server"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { getFile, putFile } from "@/lib/storage"
import { objectRecord, tokenHash, verifyCandidateDocumentToken, type CandidateDocument } from "@/lib/homecare-candidate-documents"
import { HOMECARE_CLIENTS } from "@/lib/homecare-agency"

export const runtime = "nodejs"
export const maxDuration = 60

const MAX_BYTES = 10 * 1024 * 1024
const allowed = new Set(["application/pdf", "image/jpeg", "image/png"])

async function load(token: string) {
  const verified = verifyCandidateDocumentToken(token)
  if (!verified) return null
  const contact = await prisma.contact.findFirst({ where: { id: verified.contactId, organizationId: verified.organizationId },
    select: { id: true, organizationId: true, tags: true, metadata: true } })
  if (!contact) return null
  const tags = Array.isArray(contact.tags) ? contact.tags.map(String) : []
  const organization = await prisma.organization.findUnique({ where: { id: contact.organizationId }, select: { slug: true, name: true } })
  const metadata = objectRecord(contact.metadata)
  const upload = objectRecord(metadata.candidateDocumentUpload)
  if (!tags.includes("job-seeker") || !HOMECARE_CLIENTS.some(client => client.slugs.includes(organization?.slug as never)) ||
      upload.tokenHash !== tokenHash(token) || typeof upload.expiresAt !== "string" || Date.parse(upload.expiresAt) <= Date.now()) return null
  return { contact, metadata, upload, organization }
}

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params
    const result = await load(token)
    if (!result) return NextResponse.json({ error: "This upload link is invalid, expired, or already used." }, { status: 410 })
    return NextResponse.json({ ok: true, businessName: result.organization?.name || "Homecare Service Agency", expiresAt: result.upload.expiresAt })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not validate this link." }, { status: 500 })
  }
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const saved: string[] = []
  try {
    const { token } = await context.params
    const result = await load(token)
    if (!result) return NextResponse.json({ error: "This upload link is invalid, expired, or already used." }, { status: 410 })
    const form = await request.formData()
    const files = form.getAll("files").filter((item): item is File => item instanceof File && item.size > 0)
    if (!files.length || files.length > 8) return NextResponse.json({ error: "Choose between 1 and 8 PDF, JPG or PNG files." }, { status: 400 })
    const totalSize = files.reduce((sum, file) => sum + file.size, 0)
    if (totalSize > MAX_BYTES) return NextResponse.json({ error: "The combined upload limit is 10 MB." }, { status: 400 })
    const docs: CandidateDocument[] = []
    for (const file of files) {
      const mime = file.type.toLowerCase()
      if (!allowed.has(mime) || file.size > MAX_BYTES) throw new Error("Only PDF, JPG and PNG files up to 10 MB are accepted.")
      const bytes = Buffer.from(await file.arrayBuffer())
      const validSignature = mime === "application/pdf" ? bytes.subarray(0, 5).toString() === "%PDF-"
        : mime === "image/jpeg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      if (!validSignature) throw new Error("A file does not match its declared PDF/JPG/PNG type.")
      const id = crypto.randomUUID()
      const extension = mime === "application/pdf" ? "pdf" : mime === "image/jpeg" ? "jpg" : "png"
      const storageKey = `${id}.${extension}`
      await putFile("candidate-documents", storageKey, bytes, mime)
      saved.push(storageKey)
      docs.push({ id, name: file.name.replace(/[\\/\0-\x1f]/g, "_").slice(0, 140) || `document.${extension}`,
        mime, size: bytes.length, storageKey, uploadedAt: new Date().toISOString() })
    }
    const current = objectRecord(result.contact.metadata)
    const prior = Array.isArray(current.candidateDocuments) ? current.candidateDocuments as CandidateDocument[] : []
    await prisma.contact.update({ where: { id: result.contact.id }, data: { metadata: {
      ...current, candidateDocuments: [...prior, ...docs],
      candidateDocumentUpload: { ...objectRecord(current.candidateDocumentUpload), tokenHash: null, usedAt: new Date().toISOString() },
    } as Prisma.InputJsonValue } })
    return NextResponse.json({ ok: true, uploaded: docs.length })
  } catch (error) {
    await Promise.all(saved.map(key => import("@/lib/storage").then(({ deleteFile }) => deleteFile("candidate-documents", key)).catch(() => null)))
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not upload documents." }, { status: 400 })
  }
}
