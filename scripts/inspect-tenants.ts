import "dotenv/config"
import { prisma } from "../lib/db/prisma"

async function main() {
  const orgs = await prisma.organization.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      wabas: {
        select: {
          id: true,
          wabaId: true,
          name: true,
          status: true,
          phoneNumbers: {
            select: { id: true, phoneNumber: true, displayName: true, status: true, phoneNumberId: true }
          }
        }
      },
      memberships: {
        select: {
          role: true,
          user: { select: { email: true, name: true } }
        }
      }
    }
  })
  console.log("ORGANIZATIONS & NUMBERS:\n", JSON.stringify(orgs, null, 2))
}

main().catch(console.error).finally(() => process.exit(0))
