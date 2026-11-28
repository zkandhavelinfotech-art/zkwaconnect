import { prisma } from "@/lib/db/prisma"
import { selectOptimalPhoneNumber } from "@/lib/whatsapp/routing"

// One conversation thread per contact and business number. Inbound messages reopen resolved
// threads; outbound sends (campaigns, payments) reuse the thread without changing its status.
export async function findOrCreateConversation(input: {
  organizationId: string
  phoneNumberId: string
  contactId: string
  reopen: boolean
  at?: Date
}) {
  const existing = await prisma.conversation.findFirst({
    where: { organizationId: input.organizationId, phoneNumberId: input.phoneNumberId, contactId: input.contactId },
    orderBy: { updatedAt: "desc" },
  })
  if (existing) {
    if (input.reopen && existing.status === "RESOLVED")
      return prisma.conversation.update({ where: { id: existing.id }, data: { status: "OPEN" } })
    return existing
  }
  return prisma.conversation.create({
    data: {
      organizationId: input.organizationId,
      phoneNumberId: input.phoneNumberId,
      contactId: input.contactId,
      status: "OPEN",
      lastMessageAt: input.at,
    },
  })
}

// Automatically evaluates VIP dedicated priority lines and multi-WABA load balancing pool
export async function findOrCreateRoutedConversation(input: {
  organizationId: string
  contactId: string
  preferredPhoneNumberId?: string
  reopen: boolean
  at?: Date
}) {
  const contact = await prisma.contact.findUnique({
    where: { id: input.contactId },
    select: { id: true, tags: true, phone: true },
  })
  const decision = await selectOptimalPhoneNumber(
    input.organizationId,
    contact || { id: input.contactId },
    input.preferredPhoneNumberId
  )
  const phoneRecordId = decision?.phoneRecordId || input.preferredPhoneNumberId
  if (!phoneRecordId) throw new Error("No connected WhatsApp phone line available.")

  return findOrCreateConversation({
    organizationId: input.organizationId,
    phoneNumberId: phoneRecordId,
    contactId: input.contactId,
    reopen: input.reopen,
    at: input.at,
  })
}
