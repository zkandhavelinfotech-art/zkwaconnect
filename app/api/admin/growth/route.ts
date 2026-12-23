import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getAdminSession } from "@/lib/auth/admin"
import { DEMO_WORKSPACE_SLUGS } from "@/lib/workspaces/demo"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
const median = (values: number[]) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2)
  return Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2)
}

export async function GET() {
  try {
    const admin = await getAdminSession()
    if (!admin || (admin.adminRole !== "SUPER_ADMIN" && admin.adminRole !== "ADMIN")) return NextResponse.json({ error: "SaaS admin access required." }, { status: 403 })
    const now = new Date(), since = new Date(now.getTime() - 30 * 86_400_000), cohortEnd = new Date(now.getTime() - 30 * 86_400_000)
    const organizations = await prisma.organization.findMany({ where: { createdAt: { gte: since }, slug: { notIn: [...DEMO_WORKSPACE_SLUGS] } }, select: { id: true, createdAt: true } })
    const ids = organizations.map(org => org.id), orgById = new Map(organizations.map(org => [org.id, org]))
    const [connectedPhones, paidSubscriptions, deliveredMessages, referrals, qualifiedEvents, tickets, signupEvents, firstLoginEvent] = await Promise.all([
      ids.length ? prisma.phoneNumber.findMany({ where: { status: "CONNECTED", waba: { organizationId: { in: ids } } }, select: { waba: { select: { organizationId: true } } } }) : [],
      ids.length ? prisma.subscription.findMany({ where: { organizationId: { in: ids }, status: "ACTIVE", plan: { monthlyPrice: { gt: 0 } } }, select: { organizationId: true } }) : [],
      ids.length ? prisma.message.findMany({ where: { status: { in: ["DELIVERED", "READ"] }, deliveredAt: { not: null }, createdAt: { gte: since }, conversation: { organizationId: { in: ids } } },
        select: { createdAt: true, deliveredAt: true, metadata: true, conversation: { select: { organizationId: true } } }, orderBy: { deliveredAt: "asc" }, take: 20000 }) : [],
      ids.length ? prisma.adReferral.findMany({ where: { organizationId: { in: ids }, createdAt: { gte: since } }, select: { sourceId: true, conversationId: true } }) : [],
      ids.length ? prisma.auditLog.findMany({ where: { organizationId: { in: ids }, action: "QUALIFIED_LEAD_TAGGED", createdAt: { gte: since } }, select: { organizationId: true, createdAt: true } }) : [],
      ids.length ? prisma.supportTicket.findMany({ where: { organizationId: { in: ids }, createdAt: { gte: since } }, select: { organizationId: true } }) : [],
      ids.length ? prisma.auditLog.findMany({ where: { organizationId: { in: ids }, action: "SELF_SERVICE_SIGNUP", createdAt: { gte: since } }, select: { metadata: true } }) : [],
      prisma.auditLog.findFirst({ where: { action: "WORKSPACE_LOGIN" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    ])
    const connectedIds = new Set(connectedPhones.map(phone => phone.waba.organizationId))
    const paidIds = new Set(paidSubscriptions.map(subscription => subscription.organizationId))
    const firstTestDelivery = new Map<string, Date>()
    for (const message of deliveredMessages) {
      if (object(message.metadata).setupTest !== true) continue
      const orgId = message.conversation.organizationId, deliveredAt = message.deliveredAt || message.createdAt
      if (!firstTestDelivery.has(orgId)) firstTestDelivery.set(orgId, deliveredAt)
    }
    const testMinutes = [...firstTestDelivery].flatMap(([id, at]) => { const org = orgById.get(id); return org ? [Math.max(0, Math.round((at.getTime() - org.createdAt.getTime()) / 60_000))] : [] })
    const firstQualified = new Map<string, Date>()
    for (const event of qualifiedEvents) if (event.organizationId && !firstQualified.has(event.organizationId)) firstQualified.set(event.organizationId, event.createdAt)
    const qualifiedMinutes = [...firstQualified].flatMap(([id, at]) => { const org = orgById.get(id); return org ? [Math.max(0, Math.round((at.getTime() - org.createdAt.getTime()) / 60_000))] : [] })
    const attributedConversations = new Set<string>()
    const attributedAds = new Set<string>()
    for (const referral of referrals) {
      if (referral.conversationId) attributedConversations.add(referral.conversationId)
      if (referral.sourceId) attributedAds.add(referral.sourceId)
    }
    const acquisition = new Map<string, number>()
    for (const event of signupEvents) {
      const metadata = object(event.metadata), source = String(object(metadata.acquisition).utm_source || "Unattributed")
      acquisition.set(source, (acquisition.get(source) || 0) + 1)
    }

    // M1 retention is only reported for cohorts whose full day-30-to-day-60 window
    // began after workspace-login event tracking started.
    const retentionCohort = await prisma.organization.findMany({ where: { slug: { notIn: [...DEMO_WORKSPACE_SLUGS] }, createdAt: { lte: cohortEnd, ...(firstLoginEvent ? { gte: new Date(firstLoginEvent.createdAt.getTime() - 60 * 86_400_000) } : {}) } }, select: { id: true, createdAt: true } })
    const retentionEligible = firstLoginEvent ? retentionCohort.filter(org => org.createdAt.getTime() + 30 * 86_400_000 >= firstLoginEvent.createdAt.getTime() && org.createdAt.getTime() + 60 * 86_400_000 <= now.getTime()) : []
    const retentionLogins = retentionEligible.length ? await prisma.auditLog.findMany({ where: { action: "WORKSPACE_LOGIN", organizationId: { in: retentionEligible.map(org => org.id) }, createdAt: { gte: firstLoginEvent!.createdAt } }, select: { organizationId: true, createdAt: true } }) : []
    const retainedIds = new Set(retentionLogins.filter(login => {
      const org = retentionEligible.find(item => item.id === login.organizationId)
      return org && login.createdAt.getTime() >= org.createdAt.getTime() + 30 * 86_400_000 && login.createdAt.getTime() <= org.createdAt.getTime() + 60 * 86_400_000
    }).map(row => row.organizationId))
    return NextResponse.json({ windowDays: 30, generatedAt: now.toISOString(), metrics: {
      registrations: organizations.length,
      registrationToConnectedNumber: { numerator: connectedIds.size, denominator: organizations.length, rate: organizations.length ? connectedIds.size / organizations.length : null },
      medianMinutesToDeliveredTest: { value: median(testMinutes), sampleSize: testMinutes.length },
      medianMinutesToQualifiedLead: { value: median(qualifiedMinutes), sampleSize: qualifiedMinutes.length, definition: "first explicit qualified-tag audit event" },
      trialToPaid: { numerator: paidIds.size, denominator: organizations.length, rate: organizations.length ? paidIds.size / organizations.length : null },
      monthOneRetention: { retained: retainedIds.size, eligible: retentionEligible.length, rate: retentionEligible.length ? retainedIds.size / retentionEligible.length : null,
        trackingSince: firstLoginEvent?.createdAt.toISOString() || null },
      supportRequestsPerWorkspace: organizations.length ? tickets.length / organizations.length : null,
      campaignAttributedConversations: attributedConversations.size, campaignsWithAttributedConversations: attributedAds.size,
      acquisitionSources: [...acquisition].map(([source, signups]) => ({ source, signups })).sort((a, b) => b.signups - a.signups),
    } }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) {
    console.error("[admin/growth] metrics unavailable", error)
    return NextResponse.json({ error: "Could not load growth metrics." }, { status: 500 })
  }
}
