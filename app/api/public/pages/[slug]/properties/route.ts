import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"

export const dynamic = "force-dynamic"
type Context = { params: Promise<{ slug: string }> }

export async function GET(_request: Request, { params }: Context) {
  const { slug } = await params
  const page = await prisma.sitePage.findUnique({ where: { slug }, select: { id: true, status: true } })
  if (!page || page.status !== "PUBLISHED") return NextResponse.json({ error: "Page not found." }, { status: 404 })
  const listings = await prisma.propertyListing.findMany({ where: { pageId: page.id, status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, select: { id: true, intent: true, title: true, location: true, propertyType: true, price: true, bedrooms: true, details: true, images: true } })
  return NextResponse.json({ listings }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } })
}
