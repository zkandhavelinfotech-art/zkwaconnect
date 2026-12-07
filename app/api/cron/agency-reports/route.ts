import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { buildPartnerAdReport, reportPeriod } from "@/lib/partners/ad-reports"
import { renderAdReport } from "@/lib/partners/ad-report-export"
import { sendEmail } from "@/lib/email"

export const runtime = "nodejs"
export const maxDuration = 180

function nextRun(schedule: { frequency: string; hourUtc: number; dayOfWeek: number | null; dayOfMonth: number | null }, after = new Date()) {
  const next = new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate(), schedule.hourUtc))
  if (schedule.frequency === "DAILY") { if (next <= after) next.setUTCDate(next.getUTCDate() + 1); return next }
  if (schedule.frequency === "WEEKLY") {
    const target = schedule.dayOfWeek ?? 1
    next.setUTCDate(next.getUTCDate() + (target - next.getUTCDay() + 7) % 7)
    if (next <= after) next.setUTCDate(next.getUTCDate() + 7)
    return next
  }
  next.setUTCDate(schedule.dayOfMonth || 1)
  if (next <= after) next.setUTCMonth(next.getUTCMonth() + 1)
  return next
}

// Call hourly with Authorization: Bearer <CRON_SECRET>.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const now = new Date()
  const staleBefore = new Date(now.getTime() - 15 * 60_000)
  const dueFilter = { nextRunAt: { lte: now }, OR: [{ status: "ACTIVE" }, { status: "RUNNING", updatedAt: { lte: staleBefore } }] }
  const due = await prisma.agencyReportSchedule.findMany({ where: dueFilter, orderBy: { nextRunAt: "asc" }, take: 25,
    include: { partner: { select: { id: true, name: true } } } })
  let sent = 0, failed = 0
  for (const schedule of due) {
    const claimed = await prisma.agencyReportSchedule.updateMany({ where: { id: schedule.id, ...dueFilter }, data: { status: "RUNNING" } })
    if (!claimed.count) continue
    try {
      const period = reportPeriod(now, schedule.frequency as "DAILY" | "WEEKLY" | "MONTHLY")
      const report = await buildPartnerAdReport(schedule.partnerId, { ...period, clientId: schedule.clientId || undefined,
        platform: schedule.platform as "ALL" | "META" | "GOOGLE", granularity: schedule.frequency === "MONTHLY" ? "monthly" : schedule.frequency === "WEEKLY" ? "weekly" : "daily" })
      const format = schedule.format as "PDF" | "XLSX"
      const content = await renderAdReport(report, format, `${schedule.frequency.toLowerCase()} advertising report`)
      const extension = format === "PDF" ? "pdf" : "xlsx"
      const mime = format === "PDF" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      await sendEmail({ to: schedule.email, subject: `${schedule.partner.name} ${schedule.frequency.toLowerCase()} ads report`, heading: "Your advertising report is ready",
        paragraphs: [`Reporting period: ${period.dateFrom} to ${period.dateTo}.`, `Platforms: ${schedule.platform}. Report includes campaign-level spend, delivery, clicks and conversions. Currency-sensitive amounts remain grouped by currency.`],
        brandName: schedule.partner.name, attachments: [{ filename: `ads-report-${period.dateFrom}-to-${period.dateTo}.${extension}`, content, contentType: mime }] })
      await prisma.agencyReportSchedule.update({ where: { id: schedule.id }, data: { status: "ACTIVE", lastRunAt: now, lastError: null, nextRunAt: nextRun(schedule, now) } })
      sent++
    } catch (error) {
      await prisma.agencyReportSchedule.update({ where: { id: schedule.id }, data: { status: "ACTIVE", lastError: (error instanceof Error ? error.message : "Report generation failed.").slice(0, 1500), nextRunAt: nextRun(schedule, now) } })
      failed++
    }
  }
  return NextResponse.json({ ok: true, due: due.length, sent, failed })
}
