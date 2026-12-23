import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { prisma } from "../lib/db/prisma"
import { claimCampaignRecipients } from "../lib/campaigns/claims"
import { sendAndRecord } from "../lib/whatsapp/send"

const suffix = randomUUID().replaceAll("-", "")
const email = `migration-smoke-${suffix}@example.invalid`
const slug = `migration-smoke-${suffix}`
const tokenHash = `migration-smoke-${suffix}`

async function main() {
  const organization = await prisma.organization.create({ data: { name: "Migration smoke test", slug, billingExempt: true } })
  const user = await prisma.user.create({ data: { email, name: "Migration smoke test" } })
  try {
    await prisma.membership.create({ data: { organizationId: organization.id, userId: user.id, role: "OWNER", status: "ACTIVE" } })
    await prisma.session.create({ data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 60_000) } })

    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true, email: true, name: true, status: true, adminRole: true,
            memberships: {
              where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" },
              include: { organization: { include: { onboarding: true, subscriptions: {
                where: { status: { not: "PENDING_PAYMENT" } }, include: { plan: true }, orderBy: { createdAt: "desc" }, take: 1,
              } } } },
            },
          },
        },
      },
    })
    assert.equal(session?.user.memberships[0]?.organization.id, organization.id)
    assert.equal(session?.user.memberships[0]?.organization.agencyMonthlyBudget, null)
    assert.equal(session?.user.memberships[0]?.organization.subscriptions.length, 0)

    const duplicateReceipts = await Promise.allSettled([
      prisma.inboundMessageReceipt.create({ data: { organizationId: organization.id, externalMessageId: `wamid.${suffix}` } }),
      prisma.inboundMessageReceipt.create({ data: { organizationId: organization.id, externalMessageId: `wamid.${suffix}` } }),
    ])
    assert.equal(duplicateReceipts.filter(result => result.status === "fulfilled").length, 1)
    assert.equal(duplicateReceipts.filter(result => result.status === "rejected" && typeof result.reason === "object" && result.reason !== null && "code" in result.reason && result.reason.code === "P2002").length, 1)

    const waba = await prisma.waba.create({ data: { organizationId: organization.id, wabaId: `smoke-${suffix}`, name: "Migration smoke WABA", status: "CONNECTED" } })
    const phone = await prisma.phoneNumber.create({ data: { wabaId: waba.id, phoneNumberId: `smoke-${suffix}`, phoneNumber: "+10000000000", status: "CONNECTED" } })
    const campaign = await prisma.campaign.create({ data: { organizationId: organization.id, phoneNumberId: phone.id, name: "Migration smoke campaign" } })
    const recipients = await Promise.all(["+10000000001", "+10000000002"].map(phoneNumber => prisma.campaignRecipient.create({
      data: { campaignId: campaign.id, organizationId: organization.id, phone: phoneNumber }, select: { id: true },
    })))
    const concurrentClaims = await Promise.all([claimCampaignRecipients(campaign.id, 1), claimCampaignRecipients(campaign.id, 1)])
    const claimedIds = concurrentClaims.flat().map(recipient => recipient.id)
    assert.equal(new Set(claimedIds).size, claimedIds.length, "Concurrent workers must not claim the same recipient.")
    const remainingClaim = await claimCampaignRecipients(campaign.id, 2)
    const allClaimedIds = [...claimedIds, ...remainingClaim.map(recipient => recipient.id)]
    assert.equal(new Set(allClaimedIds).size, allClaimedIds.length, "Retried worker claims must not duplicate prior claims.")
    assert.deepEqual(new Set(allClaimedIds), new Set(recipients.map(recipient => recipient.id)))

    const contact = await prisma.contact.create({ data: { organizationId: organization.id, phone: `+1999${suffix.slice(0, 7)}`, optedIn: true } })
    const conversation = await prisma.conversation.create({ data: { organizationId: organization.id, phoneNumberId: phone.id, contactId: contact.id, status: "OPEN" } })
    // Text sending is allowed only while the real WhatsApp service window is open.
    // Establish that state in the fixture before replacing fetch with the Meta mock.
    await prisma.message.create({ data: { conversationId: conversation.id, direction: "INBOUND", type: "TEXT", content: "Smoke test inbound", status: "RECEIVED", sentAt: new Date() } })
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({ messages: [{ id: `wamid.${suffix}` }] }), {
      status: 200, headers: { "Content-Type": "application/json" },
    })) as typeof fetch
    try {
      const externalId = await sendAndRecord({ accessToken: "smoke-token", metaPhoneNumberId: phone.phoneNumberId,
        to: contact.phone, conversationId: conversation.id }, { type: "text", text: { preview_url: false, body: "Smoke test" } }, "Smoke test", {})
      assert.equal(externalId, `wamid.${suffix}`)
      const recorded = await prisma.message.findFirst({ where: { conversationId: conversation.id, externalMessageId: externalId } })
      assert.equal(recorded?.status, "SENT")
    } finally { globalThis.fetch = originalFetch }
  } finally {
    await prisma.user.delete({ where: { id: user.id } }).catch(() => undefined)
    // MySQL's organization cascade can reach contacts before conversations;
    // conversations_contactId is RESTRICT in the schema. Delete conversations
    // first so the disposable smoke fixture is fully removed on both providers.
    await prisma.conversation.deleteMany({ where: { organizationId: organization.id } })
    await prisma.organization.delete({ where: { id: organization.id } })
  }
}

main().then(() => console.log("Database session, webhook idempotency, concurrent campaign claim, and mocked message-send smoke checks passed."))
  .catch(error => { console.error(error); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
