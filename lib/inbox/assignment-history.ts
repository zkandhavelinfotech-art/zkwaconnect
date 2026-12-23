import { prisma } from "@/lib/db/prisma"

export async function recordConversationAssignment(input: {
  organizationId: string
  conversationId: string
  fromUserId: string | null
  toUserId: string | null
  changedByUserId: string | null
  reason?: "MANUAL" | "CLAIM" | "AUTO" | "MEMBER_REMOVED"
}) {
  if (input.fromUserId === input.toUserId) return null
  return prisma.conversationAssignment.create({ data: {
    organizationId: input.organizationId,
    conversationId: input.conversationId,
    fromUserId: input.fromUserId,
    toUserId: input.toUserId,
    changedByUserId: input.changedByUserId,
    reason: input.reason || "MANUAL",
  } })
}
