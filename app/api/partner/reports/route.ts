import { NextResponse } from "next/server"
import { z } from "zod"
import { sessionUser, fail } from "@/lib/partners/http"
import { partnerClientScope, requirePartner } from "@/lib/partners/partners"
import { buildPartnerAdReport } from "@/lib/partners/ad-reports"
import { renderAdReport } from "@/lib/partners/ad-report-export"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id, { permission: "reports.read" })
    const url = new URL(request.url)
    const filters = z.object({ clientId: z.string().optional(), platform: z.enum(["ALL", "META", "GOOGLE"]).default("ALL"),
      dateFrom: z.string(), dateTo: z.string(), granularity: z.enum(["daily", "weekly", "monthly"]).default("daily") }).parse({
      clientId: url.searchParams.get("clientId") || undefined, platform: url.searchParams.get("platform") || "ALL",
      dateFrom: url.searchParams.get("dateFrom"), dateTo: url.searchParams.get("dateTo"), granularity: url.searchParams.get("granularity") || "daily",
    })
    partnerClientScope(partner, partner.id, filters.clientId)
    const report = await buildPartnerAdReport(partner.id, { ...filters,
      clientIds: Array.isArray(partner.clientScope) ? partner.clientScope.filter((id): id is string => typeof id === "string") : undefined,
      accountScope: Array.isArray(partner.accountScope) ? partner.accountScope as { organizationId: string; platform: string; accountId: string }[] : null })
    const format = url.searchParams.get("format")?.toLowerCase()
    if (format === "pdf" || format === "xlsx") {
      const isPdf = format === "pdf"
      const file = await renderAdReport(report, isPdf ? "PDF" : "XLSX")
      const name = `ads-report-${filters.dateFrom}-to-${filters.dateTo}.${isPdf ? "pdf" : "xlsx"}`
      return new Response(new Uint8Array(file), { headers: { "Content-Type": isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } })
    }
    return NextResponse.json(report)
  } catch (error) { return fail(error) }
}
