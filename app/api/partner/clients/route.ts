import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { assignClientPlan, createClient, requirePartner } from "@/lib/partners/partners"
import { fail, sessionUser } from "@/lib/partners/http"

// New client workspace (+ owner invitation).
export async function POST(request: Request) {
  try {
    const user = await sessionUser()
    const partner = await requirePartner(user.id, { permission: "clients.manage" })
    const input = z.object({ name: z.string().trim().min(2).max(100), ownerEmail: z.string().trim().email().optional().or(z.literal("")),
      agencyMonthlyBudget: z.number().positive().max(1_000_000_000).optional().nullable() }).parse(await request.json())
    const result = await createClient(partner.id, user.id, { name: input.name, ownerEmail: input.ownerEmail || undefined,
      agencyMonthlyBudget: input.agencyMonthlyBudget ?? undefined, requestUrl: request.url })
    return NextResponse.json({ ok: true, organizationId: result.organization.id, inviteUrl: result.inviteUrl,
      message: result.inviteUrl ? "Client created. Send them the invitation link so they can set their password." : "Client created. You can open it from All projects." }, { status: 201 })
  } catch (error) { return fail(error) }
}

// Set or clear a client's monthly advertising budget target. Data stays on its isolated workspace.
export async function PATCH(request: Request) {
  try {
    const user = await sessionUser()
    const partner = await requirePartner(user.id, { active: true, permission: "clients.manage" })
    const input = z.object({ organizationId: z.string().min(1), agencyMonthlyBudget: z.number().positive().max(1_000_000_000).nullable() }).parse(await request.json())
    const updated = await prisma.organization.updateMany({ where: { id: input.organizationId, partnerId: partner.id },
      data: { agencyMonthlyBudget: input.agencyMonthlyBudget } })
    if (!updated.count) return NextResponse.json({ error: "Client not found." }, { status: 404 })
    return NextResponse.json({ ok: true, message: input.agencyMonthlyBudget === null ? "Client budget cleared." : "Client monthly advertising budget saved." })
  } catch (error) { return fail(error) }
}

// Wholesale: buy or renew a client's plan from the partner wallet.
export async function PUT(request: Request) {
  try {
    const user = await sessionUser()
    const partner = await requirePartner(user.id, { active: true, owner: true })
    const input = z.object({ organizationId: z.string().min(1), planId: z.string().min(1), interval: z.enum(["MONTHLY", "ANNUAL"]) }).parse(await request.json())
    const { cost, end } = await assignClientPlan(partner.id, input)
    return NextResponse.json({ ok: true, message: `Plan active until ${end.toLocaleDateString("en-IN")}. ₹${cost.toLocaleString("en-IN", { minimumFractionDigits: 2 })} taken from your wallet.` })
  } catch (error) { return fail(error) }
}
