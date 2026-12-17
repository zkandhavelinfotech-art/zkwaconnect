import { NextResponse } from "next/server"
import { z } from "zod"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { googleAdsRequest, listAccessibleGoogleCustomers, listManagerClientAccounts, refreshGoogleAdsToken, type AccessibleGoogleCustomer } from "@/lib/google-ads/api"
import { assertAdAccountTotal, planState } from "@/lib/billing/limits"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const { organizationId } = await requireMember()
    const requestedManagerId = new URL(request.url).searchParams.get("loginCustomerId")?.replace(/\D/g, "") || null
    const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId }, select: { googleEmail: true, customerIds: true, loginCustomerId: true, connectedAt: true, status: true, lastSuccessfulSyncAt: true } })
    let availableCustomers: { id: string; name: string; currency: string }[] = []
    let accessibleCustomers: AccessibleGoogleCustomer[] = []
    let accessError: string | null = null
    if (connection?.status === "CONNECTED") {
      try {
        const { accessToken } = await refreshGoogleAdsToken(organizationId)
        const accessible = await listAccessibleGoogleCustomers(accessToken)
        accessibleCustomers = accessible
        const activeManagerId = requestedManagerId || connection.loginCustomerId
        if (activeManagerId) {
          if (!accessible.some(item => item.id === activeManagerId && item.manager)) throw new Error("Choose a Google Ads manager account that this Google user can access.")
          availableCustomers = await listManagerClientAccounts(accessToken, activeManagerId)
        } else {
          availableCustomers = accessible.filter(customer => !customer.manager).map(({ id, name, currency }) => ({ id, name, currency }))
        }
        await prisma.googleAdsConnection.update({ where: { organizationId }, data: { lastSuccessfulSyncAt: new Date() } })
      } catch (error) { accessError = error instanceof Error ? error.message : "Could not load accessible Google Ads accounts." }
    }
    return NextResponse.json({ connected: connection?.status === "CONNECTED", email: connection?.googleEmail || null,
      customerIds: Array.isArray(connection?.customerIds) ? connection.customerIds : [], connectedAt: connection?.connectedAt || null,
      lastSuccessfulSyncAt: connection?.lastSuccessfulSyncAt || null,
      loginCustomerId: requestedManagerId || connection?.loginCustomerId || "", accessibleCustomers, availableCustomers, accessError,
      configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read connection." }, { status: (error as { status?: number }).status || 400 }) }
}

export async function PUT(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const input = z.object({ customerIds: z.array(z.string().regex(/^(?:\d{3}-\d{3}-\d{4}|\d{10})$/)).max(20),
      loginCustomerId: z.union([z.string().regex(/^(?:\d{3}-\d{3}-\d{4}|\d{10})$/), z.literal("")]).optional() }).parse(await request.json())
    const connection = await prisma.googleAdsConnection.findUnique({ where: { organizationId } })
    if (!connection) return NextResponse.json({ error: "Connect Google Ads first." }, { status: 409 })
    const ids = [...new Set(input.customerIds.map(id => id.replace(/\D/g, "")))]
    const loginCustomerId = input.loginCustomerId?.replace(/\D/g, "") || null
    const state = await planState(organizationId)
    const existingIds = Array.isArray(connection.customerIds) ? new Set(connection.customerIds.filter((id): id is string => typeof id === "string")).size : 0
    await assertAdAccountTotal(organizationId, Math.max(0, state.usage.adAccounts - existingIds) + ids.length)
    if (ids.length) {
      const { accessToken } = await refreshGoogleAdsToken(organizationId)
      const accessible = await listAccessibleGoogleCustomers(accessToken)
      if (loginCustomerId && !accessible.some(customer => customer.id === loginCustomerId && customer.manager)) throw new Error("Choose a Google Ads manager account that this Google user can access.")
      const validIds = loginCustomerId ? new Set((await listManagerClientAccounts(accessToken, loginCustomerId)).map(customer => customer.id)) : new Set(accessible.filter(customer => !customer.manager).map(customer => customer.id))
      for (const id of ids) {
        if (!validIds.has(id)) throw new Error(`Google Ads customer ${id} is not accessible through the selected Google account or manager.`)
        await googleAdsRequest(accessToken, id, "SELECT customer.id FROM customer LIMIT 1", loginCustomerId)
      }
    }
    await prisma.googleAdsConnection.update({ where: { organizationId }, data: { customerIds: ids, loginCustomerId } })
    return NextResponse.json({ ok: true, customerIds: ids, loginCustomerId: loginCustomerId || "", message: `${ids.length} Google Ads customer account${ids.length === 1 ? "" : "s"} saved and validated.` })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save customer accounts." }, { status: (error as { status?: number }).status || 400 }) }
}

export async function DELETE() {
  try {
    const { organizationId } = await requireMember({ manager: true })
    await prisma.googleAdsConnection.deleteMany({ where: { organizationId } })
    return NextResponse.json({ ok: true, message: "Google Ads disconnected." })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not disconnect Google Ads." }, { status: (error as { status?: number }).status || 400 }) }
}
