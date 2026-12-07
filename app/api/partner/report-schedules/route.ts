import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { sessionUser, fail } from "@/lib/partners/http"
import { requirePartner } from "@/lib/partners/partners"
import { emailConfigured } from "@/lib/email"

export const dynamic = "force-dynamic"

function nextRun(frequency: "DAILY" | "WEEKLY" | "MONTHLY", hour: number, dayOfWeek?: number, dayOfMonth?: number, after = new Date()) {
  const next = new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate(), hour))
  if (frequency === "DAILY") { if (next <= after) next.setUTCDate(next.getUTCDate() + 1); return next }
  if (frequency === "WEEKLY") {
    const target = dayOfWeek ?? 1
    next.setUTCDate(next.getUTCDate() + (target - next.getUTCDay() + 7) % 7)
    if (next <= after) next.setUTCDate(next.getUTCDate() + 7)
    return next
  }
  const targetDay = dayOfMonth ?? 1
  next.setUTCDate(targetDay)
  if (next <= after) next.setUTCMonth(next.getUTCMonth() + 1)
  return next
}

export async function GET() {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "alerts.manage" })
    const schedules = await prisma.agencyReportSchedule.findMany({ where: { partnerId: partner.id }, orderBy: { createdAt: "desc" } })
    return NextResponse.json({ schedules, emailReady: emailConfigured() })
  } catch (error) { return fail(error) }
}

export async function POST(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { active: true, owner: true })
    if (!emailConfigured()) return NextResponse.json({ error: "Configure SMTP to send scheduled report emails." }, { status: 409 })
    const input = z.object({ email: z.string().trim().email(), format: z.enum(["PDF", "XLSX"]), frequency: z.enum(["DAILY", "WEEKLY", "MONTHLY"]),
      hourUtc: z.number().int().min(0).max(23), dayOfWeek: z.number().int().min(0).max(6).optional(), dayOfMonth: z.number().int().min(1).max(28).optional(),
      clientId: z.string().optional(), platform: z.enum(["ALL", "META", "GOOGLE"]) }).parse(await request.json())
    if (input.clientId && !(await prisma.organization.findFirst({ where: { id: input.clientId, partnerId: partner.id }, select: { id: true } })))
      return NextResponse.json({ error: "Client not found." }, { status: 404 })
    const nextRunAt = nextRun(input.frequency, input.hourUtc, input.dayOfWeek, input.dayOfMonth)
    const schedule = await prisma.agencyReportSchedule.create({ data: { partnerId: partner.id, email: input.email, format: input.format, frequency: input.frequency,
      hourUtc: input.hourUtc, dayOfWeek: input.frequency === "WEEKLY" ? input.dayOfWeek ?? 1 : null,
      dayOfMonth: input.frequency === "MONTHLY" ? input.dayOfMonth ?? 1 : null, clientId: input.clientId || null, platform: input.platform, nextRunAt } })
    return NextResponse.json({ ok: true, schedule, message: "Scheduled report saved." }, { status: 201 })
  } catch (error) { return fail(error) }
}

export async function PATCH(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { active: true, owner: true })
    const input = z.object({ id: z.string().min(1), status: z.enum(["ACTIVE", "PAUSED"]) }).parse(await request.json())
    const result = await prisma.agencyReportSchedule.updateMany({ where: { id: input.id, partnerId: partner.id }, data: { status: input.status } })
    if (!result.count) return NextResponse.json({ error: "Schedule not found." }, { status: 404 })
    return NextResponse.json({ ok: true, message: `Schedule ${input.status.toLowerCase()}.` })
  } catch (error) { return fail(error) }
}

export async function DELETE(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { active: true, owner: true })
    const id = new URL(request.url).searchParams.get("id") || ""
    const result = await prisma.agencyReportSchedule.deleteMany({ where: { id, partnerId: partner.id } })
    if (!result.count) return NextResponse.json({ error: "Schedule not found." }, { status: 404 })
    return NextResponse.json({ ok: true, message: "Schedule deleted." })
  } catch (error) { return fail(error) }
}
