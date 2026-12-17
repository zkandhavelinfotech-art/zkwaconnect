import { Prisma } from "@/generated/prisma/client"
import { isMysqlDatabase, prisma } from "@/lib/db/prisma"

export type ClaimedRecipient = { id: string; phone: string; contactId: string | null; variables: Prisma.JsonValue; attempts: number }

// Atomically claim queued recipients so several campaign workers cannot send the same row.
export async function claimCampaignRecipients(campaignId: string, limit: number): Promise<ClaimedRecipient[]> {
  if (isMysqlDatabase()) {
    const queued = await prisma.campaignRecipient.findMany({
      where: { campaignId, status: "QUEUED", nextAttemptAt: { lte: new Date() } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: limit,
      select: { id: true, phone: true, contactId: true, variables: true, attempts: true },
    })
    if (!queued.length) return []
    const claimed: ClaimedRecipient[] = []
    for (const recipient of queued) {
      const lock = await prisma.campaignRecipient.updateMany({
        where: { id: recipient.id, status: "QUEUED" },
        data: { status: "SENDING", lockedAt: new Date(), updatedAt: new Date() },
      })
      if (lock.count === 1) claimed.push(recipient as ClaimedRecipient)
    }
    return claimed
  }

  return prisma.$queryRaw<ClaimedRecipient[]>`
    UPDATE campaign_recipients SET status = 'SENDING', "lockedAt" = now(), "updatedAt" = now()
    WHERE id IN (
      SELECT id FROM campaign_recipients
      WHERE "campaignId" = ${campaignId} AND status = 'QUEUED' AND "nextAttemptAt" <= now()
      ORDER BY "createdAt", id LIMIT ${limit}
      FOR UPDATE SKIP LOCKED)
    RETURNING id, phone, "contactId", variables, attempts`
}
