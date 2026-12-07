import { NextResponse } from "next/server"
import { z } from "zod"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { googleAdsRequest, refreshGoogleAdsToken } from "@/lib/google-ads/api"
import { assertAdAccountTotal, planState } from "@/lib/billing/limits"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId }, select: { googleEmail: true, customerIds: true, connectedAt: true, status: true } })
    return NextResponse.json({ connected: connection?.status === "CONNECTED", email: connection?.googleEmail || null,
      customerIds: Array.isArray(connection?.customerIds) ? connection.customerIds : [], connectedAt: connection?.connectedAt || null,
      configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_ADS_DEVELOPER_TOKEN) })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read connection." }, { status: (error as { status?: number }).status || 400 }) }
}

export async function PUT(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const input = z.object({ customerIds: z.array(z.string().regex(/^(?:\d{3}-\d{3}-\d{4}|\d{10})$/)).max(20) }).parse(await request.json())
    const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId } })
    if (!connection) return NextResponse.json({ error: "Connect Google Ads first." }, { status: 409 })
    const ids = [...new Set(input.customerIds.map(id => id.replace(/\D/g, "")))]
    const state = await planState(organizationId)
    const existingIds = Array.isArray(connection.customerIds) ? new Set(connection.customerIds.filter((id): id is string => typeof id === "string")).size : 0
    await assertAdAccountTotal(organizationId, Math.max(0, state.usage.adAccounts - existingIds) + ids.length)
    if (ids.length) {
      const { accessToken } = await refreshGoogleAdsToken(organizationId)
      for (const id of ids) await googleAdsRequest(accessToken, id, "SELECT customer.id FROM customer LIMIT 1")
    }
    await prisma.googleAdsConnection.update({ where: { organizationId }, data: { customerIds: ids } })
    return NextResponse.json({ ok: true, customerIds: ids, message: `${ids.length} Google Ads customer account${ids.length === 1 ? "" : "s"} saved.` })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save customer accounts." }, { status: (error as { status?: number }).status || 400 }) }
}

export async function DELETE() {
  try {
    const { organizationId } = await requireMember({ manager: true })
    await prisma.googleAdsConnection.deleteMany({ where: { organizationId } })
    return NextResponse.json({ ok: true, message: "Google Ads disconnected." })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not disconnect Google Ads." }, { status: (error as { status?: number }).status || 400 }) }
}
