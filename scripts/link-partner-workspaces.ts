import "dotenv/config"
import { prisma } from "../lib/db/prisma"

async function main() {
  console.log("== Starting Partner Workspaces Unification ==")

  // 1. Rename organizations for clean multi-tenant clarity
  const orgUpdates = [
    { id: "cmvevwcmc000km8v9065thipq", name: "Zkandhavel Infotech (Master)", slug: "zkandhavel-infotech" },
    { id: "cmw6qdt5a0001m4v92koc2umi", name: "Recruitment Training Academy (RTA)", slug: "rta" },
    { id: "cmvfdw36a000dycv9gr2sm52o", name: "Sai Mangala Homecare Service", slug: "sai-mangala-homecare" },
    { id: "cmtfqtw970005osv995g78n2z", name: "Muruga Homecare Service", slug: "muruga-homecare" },
    { id: "cmvo20bjh0003swv9gl8v6ozf", name: "Smeram Industries", slug: "smeram-industries" },
    { id: "cmw7qdakr000114v9tsme9b32", name: "Recruitment Training Academy (US Test)", slug: "recruitment-training-academy-test" },
  ]

  for (const org of orgUpdates) {
    await prisma.organization.update({
      where: { id: org.id },
      data: { name: org.name, slug: org.slug }
    })
    console.log(`Updated organization: ${org.name} (${org.id})`)
  }

  // 2. Identify the master users that should have OWNER access across all workspaces
  const targetEmails = [
    "zkandhavelinfotech@gmail.com",
    "zkanddhavelinfotech@gmail.com",
    "waba@zkandavelinfotech.com",
    "admin@zkwaconnect.in",
  ]

  const users = await prisma.user.findMany({
    where: { email: { in: targetEmails } }
  })

  const allOrgIds = orgUpdates.map(o => o.id)

  for (const user of users) {
    console.log(`\nSyncing memberships for user: ${user.email} (${user.id})`)

    // Ensure user is SUPER_ADMIN
    await prisma.user.update({
      where: { id: user.id },
      data: { adminRole: "SUPER_ADMIN" }
    })

    for (const orgId of allOrgIds) {
      const existing = await prisma.membership.findFirst({
        where: { userId: user.id, organizationId: orgId }
      })

      if (existing) {
        await prisma.membership.update({
          where: { id: existing.id },
          data: { role: "OWNER", status: "ACTIVE" }
        })
        console.log(`  Updated membership in org ${orgId} to OWNER`)
      } else {
        await prisma.membership.create({
          data: {
            userId: user.id,
            organizationId: orgId,
            role: "OWNER",
            status: "ACTIVE"
          }
        })
        console.log(`  Created OWNER membership in org ${orgId}`)
      }
    }

    // Ensure the Zkandhavel Infotech Master membership has the earliest createdAt so it's default index 0
    const masterMembership = await prisma.membership.findFirst({
      where: { userId: user.id, organizationId: "cmvevwcmc000km8v9065thipq" }
    })
    if (masterMembership) {
      await prisma.membership.update({
        where: { id: masterMembership.id },
        data: { createdAt: new Date("2026-01-01T00:00:00.000Z") }
      })
      console.log(`  Set master membership as default earliest for ${user.email}`)
    }
  }

  console.log("\n== Partner Workspaces Unification Completed Successfully ==")
}

main().catch(console.error).finally(() => process.exit(0))
