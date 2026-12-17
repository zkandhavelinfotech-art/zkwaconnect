import { NextResponse } from "next/server"
import { z } from "zod"
import { errorStatus, requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const { organizationId, role } = await requireMember()
    const preferences = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { country: true, currency: true, timezone: true, locale: true } })
    return NextResponse.json({ preferences, canEdit: ["OWNER", "ADMIN", "MANAGER"].includes(role) })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load regional preferences." }, { status: errorStatus(error) }) }
}

const inputSchema = z.object({
  country: z.string().regex(/^[A-Z]{2}$/), currency: z.string().regex(/^[A-Z]{3}$/), locale: z.string().trim().min(2).max(20), timezone: z.string().trim().min(1).max(64),
})

export async function PATCH(request: Request) {
  try {
    const { organizationId, userId } = await requireMember({ manager: true })
    const input = inputSchema.parse(await request.json())
    let locale: string
    try { locale = Intl.getCanonicalLocales(input.locale)[0] || "" } catch { locale = "" }
    if (!locale || !Intl.DateTimeFormat.supportedLocalesOf([locale]).length) return NextResponse.json({ error: "Choose a locale supported by this server." }, { status: 400 })
    try {
      new Intl.DateTimeFormat(locale, { timeZone: input.timezone }).format(new Date())
      new Intl.NumberFormat(locale, { style: "currency", currency: input.currency }).format(0)
    } catch { return NextResponse.json({ error: "Choose a valid IANA timezone and ISO 4217 currency code." }, { status: 400 }) }
    const preferences = await prisma.organization.update({ where: { id: organizationId }, data: { ...input, locale }, select: { country: true, currency: true, timezone: true, locale: true } })
    await prisma.auditLog.create({ data: { organizationId, userId, actorType: "USER", action: "WORKSPACE_REGIONAL_PREFERENCES_UPDATED", resource: "Organization", resourceId: organizationId,
      metadata: { country: preferences.country, currency: preferences.currency, locale: preferences.locale, timezone: preferences.timezone } } })
    return NextResponse.json({ ok: true, preferences, message: "Regional preferences saved." })
  } catch (error) {
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not save regional preferences." }, { status: errorStatus(error) })
  }
}
