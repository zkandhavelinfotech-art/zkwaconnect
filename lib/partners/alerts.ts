import { prisma } from "@/lib/db/prisma"
import { Prisma } from "@/generated/prisma/client"
import { sendEmail } from "@/lib/email"

export async function emailAgencyAlert(input: { organizationId: string; category: string; title: string; message: string }) {
  try {
    const org = await prisma.organization.findUnique({ where: { id: input.organizationId }, select: { partnerId: true, name: true } })
    if (!org?.partnerId) return
    const partner = await prisma.partner.findUnique({ where: { id: org.partnerId }, include: { members: true } })
    if (!partner) return
    const users = await prisma.user.findMany({ where: { id: { in: partner.members.filter(member => {
      const clientScope = Array.isArray(member.clientScope) ? member.clientScope.filter((id): id is string => typeof id === "string") : null
      if (clientScope && !clientScope.includes(input.organizationId)) return false
      const prefs = member.alertPreferences && typeof member.alertPreferences === "object" && !Array.isArray(member.alertPreferences) ? member.alertPreferences as Record<string, unknown> : {}
      return prefs.email === true && prefs[input.category] === true
    }).map(member => member.userId) } }, select: { email: true, name: true } })
    await Promise.allSettled(users.map(user => sendEmail({ to: user.email, subject: `${input.title} · ${org.name}`,
      heading: input.title, paragraphs: [`Client: ${org.name}`, input.message], brandName: partner.brandName || partner.name })))
  } catch (error) { console.error("[agency-alert-email] failed", error) }
}

export async function recordPartnerAlert(input: { organizationId: string; type: string; category: string; title: string; message: string; metadata?: Record<string, unknown> }) {
  const recent = await prisma.notification.findFirst({ where: { organizationId: input.organizationId, type: input.type, title: input.title, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } }, select: { id: true } })
  if (recent) return
  await prisma.notification.create({ data: { organizationId: input.organizationId, type: input.type, title: input.title, message: input.message, metadata: input.metadata as Prisma.InputJsonValue | undefined } })
  await emailAgencyAlert({ organizationId: input.organizationId, category: input.category, title: input.title, message: input.message })
}
