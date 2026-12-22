import { NextResponse } from "next/server"
import { z } from "zod"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Business = { id: string; name?: string; verification_status?: string }
type Edge<T> = { data?: T[]; paging?: { next?: string } }

async function listBusinesses(token: string) {
  const businesses: Business[] = []
  let path = "me/businesses?fields=id,name,verification_status&limit=100"
  for (let page = 0; page < 10 && path; page++) {
    const result = await metaGraph<Edge<Business>>(path, token)
    businesses.push(...(result.data || []))
    if (result.paging?.next) {
      const next = new URL(result.paging.next)
      if (next.hostname !== "graph.facebook.com") throw new Error("Meta returned an unexpected pagination URL.")
      path = `${next.pathname.replace(/^\/v\d+\.\d+\//, "")}${next.search}`
    } else {
      path = ""
    }
  }
  return businesses
}

export async function GET() {
  try {
    const member = await requireMember()
    const { organizationId } = member
    const [connection, waba] = await Promise.all([
      prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED" }, orderBy: { updatedAt: "desc" } }),
      prisma.waba.findFirst({ where: { organizationId }, select: { metaBusinessId: true } }),
    ])
    const token = await getMetaAccessToken(organizationId)
    if (!token) return NextResponse.json({ error: "Connect Facebook first to choose the client’s Business Portfolio." }, { status: 409 })
    const businesses = await listBusinesses(token)
    const selectedBusinessId = connection?.businessManagerId || waba?.metaBusinessId || null
    return NextResponse.json({ businesses, selectedBusinessId, canManage: ["OWNER", "ADMIN", "MANAGER"].includes(member.role), checkedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load Business Portfolios." }, { status: (error as { status?: number })?.status || 500 })
  }
}

export async function POST(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const input = z.object({ businessId: z.string().regex(/^\d{5,30}$/) }).parse(await request.json())
    const connection = await prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED", accessTokenEncrypted: { not: null } }, orderBy: { updatedAt: "desc" } })
    const token = await getMetaAccessToken(organizationId)
    if (!connection || !token) return NextResponse.json({ error: "Connect Facebook first to choose a Business Portfolio." }, { status: 409 })

    // Verify the user explicitly authorized this portfolio in this workspace's Meta login.
    const businesses = await listBusinesses(token)
    const selected = businesses.find(item => item.id === input.businessId)
    if (!selected) return NextResponse.json({ error: "That Business Portfolio is not available to this workspace’s connected Facebook account." }, { status: 403 })

    // A Meta portfolio may be linked to only one client workspace to prevent an accidental cross-client asset view.
    const [otherConnection, otherWaba] = await Promise.all([
      prisma.metaConnection.findFirst({ where: { organizationId: { not: organizationId }, businessManagerId: input.businessId, status: "CONNECTED" }, select: { organizationId: true } }),
      prisma.waba.findFirst({ where: { organizationId: { not: organizationId }, metaBusinessId: input.businessId }, select: { organizationId: true } }),
    ])
    if (otherConnection || otherWaba) return NextResponse.json({ error: "This Business Portfolio is already linked to another client workspace. Each client must connect its own portfolio." }, { status: 409 })

    await prisma.metaConnection.update({ where: { id: connection.id }, data: { businessManagerId: input.businessId, lastSyncedAt: new Date() } })
    return NextResponse.json({ ok: true, selectedBusinessId: input.businessId, name: selected.name || input.businessId,
      message: `${selected.name || "Business Portfolio"} is now linked to this workspace. Its Pages, Instagram accounts, and ad accounts are scoped to this client.` })
  } catch (error) {
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not link Business Portfolio." }, { status: (error as { status?: number })?.status || 400 })
  }
}
