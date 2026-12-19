import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, requireMember } from "@/lib/auth/member"
import { campaignStats } from "@/lib/campaigns/stats"

export const runtime = "nodejs"

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
const dayFormatter = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
const percentile = (values: number[]) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// Prisma queries and application-side date bucketing keep this endpoint portable
// across PostgreSQL and MySQL/MariaDB installations.
export async function GET(request: Request) {
  try {
    const { organizationId } = await requireMember()
    const days = [7, 30, 90].includes(Number(new URL(request.url).searchParams.get("days"))) ? Number(new URL(request.url).searchParams.get("days")) : 30
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } })
    let timezone = org.timezone || "Asia/Kolkata"
    try { new Intl.DateTimeFormat("en", { timeZone: timezone }) } catch { timezone = "Asia/Kolkata" }
    const since = new Date(Date.now() - days * 86_400_000)
    const [messages, conversations, recentContacts, contactSourceGroups, totalContacts, optedIn, clicks, conversationGroups, campaigns, ads] = await Promise.all([
      prisma.message.findMany({ where: { createdAt: { gte: since }, direction: { in: ["INBOUND", "OUTBOUND"] }, conversation: { organizationId } },
        select: { conversationId: true, direction: true, type: true, status: true, senderUserId: true, metadata: true, createdAt: true },
        orderBy: { createdAt: "asc" }, take: 100000 }),
      prisma.conversation.findMany({ where: { organizationId, createdAt: { gte: since } }, select: { createdAt: true }, take: 100000 }),
      prisma.contact.findMany({ where: { organizationId, createdAt: { gte: since } }, select: { createdAt: true }, take: 100000 }),
      prisma.contact.groupBy({ by: ["source"], where: { organizationId, createdAt: { gte: since } }, _count: { _all: true } }),
      prisma.contact.count({ where: { organizationId } }),
      prisma.contact.count({ where: { organizationId, optedIn: true } }),
      prisma.trackedLink.aggregate({ where: { organizationId, firstClickedAt: { gte: since } }, _count: { _all: true }, _sum: { clicks: true } }),
      prisma.conversation.groupBy({ by: ["status"], where: { organizationId }, _count: { _all: true } }),
      prisma.campaign.findMany({ where: { organizationId, startedAt: { gte: since } }, orderBy: { startedAt: "desc" }, take: 10,
        select: { id: true, name: true, status: true, startedAt: true, template: { select: { name: true } } } }),
      prisma.adReferral.findMany({ where: { organizationId, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: 10000,
        select: { sourceId: true, headline: true, sourceType: true, contactId: true, conversationId: true, contact: { select: { tags: true } } } }),
    ])
    const formatDay = dayFormatter(timezone)
    const messageDays = new Map<string, { day: string; inbound: number; outbound: number }>()
    const conversationDays = new Map<string, number>()
    const contactDays = new Map<string, number>()
    const statuses = new Map<string, number>()
    const senders = new Map<string, number>()
    const categoryIds = new Set<string>()
    const byConversation = new Map<string, typeof messages>()
    for (const message of messages) {
      const day = formatDay.format(message.createdAt)
      const daily = messageDays.get(day) || { day, inbound: 0, outbound: 0 }
      if (message.direction === "INBOUND") daily.inbound++
      else {
        daily.outbound++
        const status = message.status || "UNKNOWN"
        statuses.set(status, (statuses.get(status) || 0) + 1)
        const metadata = record(message.metadata)
        const sender = metadata.campaignId ? "broadcast" : metadata.source === "API" ? "api" : metadata.source === "AWAY_MESSAGE" ? "away"
          : metadata.workflowId ? "chatbot" : message.senderUserId ? "agent" : "other"
        senders.set(sender, (senders.get(sender) || 0) + 1)
        if (message.type === "TEMPLATE" && typeof metadata.templateId === "string") categoryIds.add(metadata.templateId)
      }
      messageDays.set(day, daily)
      const list = byConversation.get(message.conversationId) || []
      list.push(message); byConversation.set(message.conversationId, list)
    }
    for (const conversation of conversations) {
      const day = formatDay.format(conversation.createdAt)
      conversationDays.set(day, (conversationDays.get(day) || 0) + 1)
    }
    for (const contact of recentContacts) {
      const day = formatDay.format(contact.createdAt)
      contactDays.set(day, (contactDays.get(day) || 0) + 1)
    }
    const responseByAgent = new Map<string, number[]>()
    const allResponseSeconds: number[] = []
    for (const turns of byConversation.values()) {
      const nextAgentReply = new Array<number>(turns.length).fill(-1)
      let nextAgentIndex = -1
      for (let index = turns.length - 1; index >= 0; index--) {
        if (turns[index].direction === "OUTBOUND" && turns[index].senderUserId) nextAgentIndex = index
        nextAgentReply[index] = nextAgentIndex
      }
      for (let index = 0; index < turns.length; index++) {
        const inbound = turns[index]
        if (inbound.direction !== "INBOUND" || (index > 0 && turns[index - 1].direction !== "OUTBOUND")) continue
        const replyIndex = nextAgentReply[index + 1]
        const reply = replyIndex >= 0 ? turns[replyIndex] : undefined
        if (!reply || !reply.senderUserId || reply.createdAt.getTime() - inbound.createdAt.getTime() >= 7 * 86_400_000) continue
        const seconds = Math.max(0, (reply.createdAt.getTime() - inbound.createdAt.getTime()) / 1000)
        allResponseSeconds.push(seconds)
        const values = responseByAgent.get(reply.senderUserId) || []
        values.push(seconds); responseByAgent.set(reply.senderUserId, values)
      }
    }
    const templateIds = [...categoryIds]
    const templates = templateIds.length ? await prisma.template.findMany({ where: { organizationId, id: { in: templateIds } }, select: { id: true, category: true } }) : []
    const templateCategory = new Map(templates.map(template => [template.id, template.category || "UNKNOWN"]))
    const categories: Record<string, number> = {}
    for (const message of messages) {
      if (message.direction !== "OUTBOUND" || message.type !== "TEMPLATE") continue
      const templateId = record(message.metadata).templateId
      if (typeof templateId === "string") {
        const category = templateCategory.get(templateId) || "UNKNOWN"
        categories[category] = (categories[category] || 0) + 1
      }
    }
    const [members, openByAgent, sentByAgent, stats] = await Promise.all([
      prisma.membership.findMany({ where: { organizationId, status: "ACTIVE" }, select: { user: { select: { id: true, name: true } } } }),
      prisma.conversation.groupBy({ by: ["assignedUserId"], where: { organizationId, status: { in: ["OPEN", "PENDING"] }, assignedUserId: { not: null } }, _count: { _all: true } }),
      prisma.message.groupBy({ by: ["senderUserId"], where: { direction: "OUTBOUND", senderUserId: { not: null }, createdAt: { gte: since }, conversation: { organizationId } }, _count: { _all: true } }),
      campaignStats(campaigns.map(campaign => campaign.id)),
    ])
    const userIds = [...new Set([...members.map(member => member.user.id), ...responseByAgent.keys(), ...sentByAgent.map(row => row.senderUserId).filter((id): id is string => Boolean(id))])]
    const users = await prisma.user.findMany({ where: { id: { in: userIds.length ? userIds : ["-"] } }, select: { id: true, name: true } })
    const nameOf = (id: string) => members.find(member => member.user.id === id)?.user.name || users.find(user => user.id === id)?.name || "Former member"
    const count = (...keys: string[]) => [...statuses].filter(([key]) => keys.includes(key)).reduce((sum, [, value]) => sum + value, 0)
    const outbound = [...statuses.values()].reduce((sum, value) => sum + value, 0)
    // Report CTWA outcomes at the ad ID granularity provided in the webhook referral.
    // Qualified means a workspace contact has an explicit "qualified" tag; we do not
    // infer qualification from a click or conversation.
    const adsById = new Map<string, { sourceId: string | null; headline: string | null; sourceType: string; conversations: Set<string>; contacts: Set<string>; qualifiedContacts: Set<string> }>()
    for (const referral of ads) {
      const key = referral.sourceId || `unknown:${referral.headline || referral.sourceType}`
      const row = adsById.get(key) || { sourceId: referral.sourceId, headline: referral.headline, sourceType: referral.sourceType,
        conversations: new Set<string>(), contacts: new Set<string>(), qualifiedContacts: new Set<string>() }
      if (referral.conversationId) row.conversations.add(referral.conversationId)
      row.contacts.add(referral.contactId)
      const tags = Array.isArray(referral.contact.tags) ? referral.contact.tags : []
      if (tags.some(tag => typeof tag === "string" && tag.trim().toLowerCase() === "qualified")) row.qualifiedContacts.add(referral.contactId)
      if (!row.headline && referral.headline) row.headline = referral.headline
      adsById.set(key, row)
    }
    return NextResponse.json({
      days, timezone,
      series: { messages: [...messageDays.values()].sort((a, b) => a.day.localeCompare(b.day)),
        conversations: [...conversationDays].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day)),
        contacts: [...contactDays].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day)) },
      totals: { inbound: messages.filter(message => message.direction === "INBOUND").length, outbound, delivered: count("DELIVERED", "READ"), read: count("READ"), failed: count("FAILED"),
        newConversations: conversations.length, newContacts: recentContacts.length, contacts: totalContacts, optedIn,
        avgFirstResponseSeconds: allResponseSeconds.length ? allResponseSeconds.reduce((sum, value) => sum + value, 0) / allResponseSeconds.length : null,
        linksClicked: clicks._count._all, linkClicks: clicks._sum.clicks || 0 },
      senders: Object.fromEntries(senders), categories,
      conversationStates: Object.fromEntries(conversationGroups.map(row => [row.status, row._count._all])),
      contactSources: contactSourceGroups.map(row => ({ source: row.source || "MANUAL", count: row._count._all })).sort((a, b) => b.count - a.count),
      agents: userIds.map(id => ({ id, name: nameOf(id), messages: sentByAgent.find(row => row.senderUserId === id)?._count._all || 0,
        replies: responseByAgent.get(id)?.length || 0, medianSeconds: percentile(responseByAgent.get(id) || []),
        open: openByAgent.find(row => row.assignedUserId === id)?._count._all || 0 })).sort((a, b) => b.messages - a.messages),
      campaigns: campaigns.map(campaign => ({ ...campaign, stats: stats.get(campaign.id) })),
      ads: [...adsById.values()].map(row => ({ sourceId: row.sourceId, headline: row.headline, sourceType: row.sourceType,
        conversations: row.conversations.size, contacts: row.contacts.size, qualifiedLeads: row.qualifiedContacts.size }))
        .sort((a, b) => b.conversations - a.conversations).slice(0, 10),
      truncated: messages.length === 100000 || conversations.length === 100000 || recentContacts.length === 100000,
    })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load analytics." }, { status: errorStatus(error) })
  }
}
