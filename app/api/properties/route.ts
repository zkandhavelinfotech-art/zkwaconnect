import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, requireMember } from "@/lib/auth/member"

const inputSchema = z.object({
  id: z.string().cuid().optional(), pageId: z.string().cuid().nullable().optional(),
  role: z.enum(["BUYER", "SELLER", "OWNER", "TENANT"]), intent: z.enum(["SALE", "RENT", "BUY", "RENT_NEED"]),
  title: z.string().trim().min(4).max(140), location: z.string().trim().min(2).max(160), propertyType: z.string().trim().min(2).max(60),
  price: z.string().trim().max(80).optional(), bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  details: z.string().trim().min(10).max(4000), images: z.array(z.string().url()).max(12).optional(), status: z.enum(["DRAFT", "PUBLISHED"]).default("DRAFT"),
})
const fail = (error: unknown) => NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Request failed." }, { status: errorStatus(error) })

export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const [listings, pages, waba] = await Promise.all([
      prisma.propertyListing.findMany({ where: { organizationId }, orderBy: { updatedAt: "desc" }, include: { page: { select: { id: true, title: true, slug: true, status: true } } } }),
      prisma.sitePage.findMany({ where: { organizationId }, select: { id: true, title: true, slug: true, status: true, whatsappNumber: true } }),
      prisma.phoneNumber.findFirst({ where: { status: "CONNECTED", waba: { organizationId } }, select: { id: true } }),
    ])
    return NextResponse.json({ listings, pages, wabaConnected: Boolean(waba) })
  } catch (error) { return fail(error) }
}

export async function POST(request: Request) {
  try {
    const { organizationId, role } = await requireMember({ manager: true })
    const input = inputSchema.parse(await request.json())
    if (input.pageId) {
      const page = await prisma.sitePage.findFirst({ where: { id: input.pageId, organizationId } })
      if (!page) throw Object.assign(new Error("Select a real-estate page in your workspace."), { status: 404 })
      if (input.status === "PUBLISHED" && (!page.whatsappNumber || page.status !== "PUBLISHED"))
        throw new Error("Publish the WhatsApp Page with a connected WABA number before publishing listings.")
    }
    const { id: _id, ...listingInput } = input
    const data = { ...listingInput, pageId: input.pageId || null, price: input.price || null, bedrooms: input.bedrooms ?? null, images: input.images || [], publishedAt: input.status === "PUBLISHED" ? new Date() : null }
    const listing = input.id
      ? await prisma.propertyListing.updateMany({ where: { id: input.id, organizationId }, data }).then(async result => result.count ? prisma.propertyListing.findUniqueOrThrow({ where: { id: input.id! } }) : Promise.reject(Object.assign(new Error("Listing not found."), { status: 404 })))
      : await prisma.propertyListing.create({ data: { organizationId, ...data } })
    await prisma.auditLog.create({ data: { organizationId, userId: (await requireMember()).userId, actorType: "USER", action: input.id ? "PROPERTY_LISTING_UPDATED" : "PROPERTY_LISTING_CREATED", resource: "PropertyListing", resourceId: listing.id, metadata: { status: listing.status, role, pageId: listing.pageId } } })
    return NextResponse.json({ ok: true, listing }, { status: input.id ? 200 : 201 })
  } catch (error) { return fail(error) }
}

export async function DELETE(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const id = z.string().cuid().parse(new URL(request.url).searchParams.get("id"))
    const result = await prisma.propertyListing.deleteMany({ where: { id, organizationId } })
    if (!result.count) return NextResponse.json({ error: "Listing not found." }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (error) { return fail(error) }
}
