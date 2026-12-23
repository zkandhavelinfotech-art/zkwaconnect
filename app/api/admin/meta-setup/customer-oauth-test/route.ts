import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getSession } from "@/lib/auth/session"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  const session = await getSession()
  if (!session?.user || session.user.adminRole !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "SaaS Super Admin access required." }, { status: 403 })
  }

  try {
    const body = z.object({ confirmNonAppRole: z.literal(true) }).parse(await request.json())
    const appId = process.env.META_APP_ID || ""
    if (!/^\d{10,20}$/.test(appId)) return NextResponse.json({ error: "Configure a valid Meta App ID first." }, { status: 409 })
    const key = `meta_customer_oauth_test:${appId}`
    const row = await prisma.platformSetting.findUnique({ where: { key }, select: { value: true } })
    if (!row) return NextResponse.json({ error: "Run the actual Facebook OAuth test before confirming it." }, { status: 409 })

    let proof: { appId?: string; oauthSucceeded?: boolean; nonAppRoleConfirmed?: boolean; metaUserId?: string; testedAt?: string; grantedScopes?: string[]; confirmedAt?: string; confirmedByUserId?: string }
    try { proof = JSON.parse(String(row.value)) }
    catch { return NextResponse.json({ error: "The saved OAuth test evidence is invalid. Run the test again." }, { status: 409 }) }
    if (proof.appId !== appId || proof.oauthSucceeded !== true) {
      return NextResponse.json({ error: "The saved OAuth evidence is not for the active Meta app. Run the test again." }, { status: 409 })
    }
    proof.nonAppRoleConfirmed = body.confirmNonAppRole
    proof.confirmedAt = new Date().toISOString()
    proof.confirmedByUserId = session.user.id
    await prisma.platformSetting.update({ where: { key }, data: { value: JSON.stringify(proof) } })
    await prisma.auditLog.create({ data: {
      userId: session.user.id,
      actorType: "ADMIN",
      action: "META_CUSTOMER_OAUTH_TEST_CONFIRMED",
      resource: "platform",
      metadata: { appId, metaUserId: proof.metaUserId || null, confirmedNonAppRole: true, grantedScopes: proof.grantedScopes || [] },
    } }).catch(() => null)
    return NextResponse.json({ ok: true, message: "Successful customer OAuth test recorded for this Meta App ID." })
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not record OAuth evidence."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
