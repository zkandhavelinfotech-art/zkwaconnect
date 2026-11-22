import "dotenv/config"
import { prisma } from "../lib/db/prisma"
import { ZK_MASTER_FLOW } from "../lib/flows/presets"

async function main() {
  console.log("== Seeding & Verifying Master Multi-Product Chatbot Flow ==")

  const MASTER_ORG_ID = "cmvevwcmc000km8v9065thipq" // Zkandhavel Infotech (Master)

  // Verify the organization exists
  const org = await prisma.organization.findUnique({
    where: { id: MASTER_ORG_ID },
    include: {
      wabas: {
        include: {
          phoneNumbers: true
        }
      }
    }
  })

  if (!org) {
    throw new Error(`Master organization ${MASTER_ORG_ID} not found!`)
  }

  console.log(`Target Organization: ${org.name} (${org.id})`)
  console.log(`Connected Phones:`)
  for (const waba of org.wabas) {
    for (const p of waba.phoneNumbers) {
      console.log(`  - ${p.phoneNumber} (${p.displayName || "No Name"}) [Status: ${p.status}, PhoneId: ${p.phoneNumberId}]`)
    }
  }

  // Check existing workflow
  const existingWf = await prisma.workflow.findFirst({
    where: {
      organizationId: MASTER_ORG_ID,
      name: { contains: "Zkandhavel Infotech" }
    }
  })

  const triggerKeywords = [
    "hi", "hello", "hey", "start", "menu", "products", "services", "demo",
    "pricing", "zk", "zkwa", "info", "saas", "it services", "custom", "support", "help"
  ]

  // Clone flow and enhance start node
  const flowGraph = JSON.parse(JSON.stringify(ZK_MASTER_FLOW))
  const startNode = flowGraph.nodes.find((n: any) => n.id === "start")
  if (startNode) {
    startNode.data.keywords = triggerKeywords
    startNode.data.match = "CONTAINS"
    startNode.data.triggerType = "KEYWORD"
  }

  if (existingWf) {
    const updated = await prisma.workflow.update({
      where: { id: existingWf.id },
      data: {
        name: "Zkandhavel Infotech — Master Multi-Product Ecosystem",
        triggerType: "KEYWORD",
        triggerValue: triggerKeywords.join(", "),
        flow: flowGraph as any,
        status: "ACTIVE",
        priority: 1,
        handoffToHuman: false
      }
    })
    console.log(`Successfully updated Master Flow: ${updated.name} (${updated.id}) - Status: ACTIVE`)
  } else {
    const created = await prisma.workflow.create({
      data: {
        organizationId: MASTER_ORG_ID,
        name: "Zkandhavel Infotech — Master Multi-Product Ecosystem",
        triggerType: "KEYWORD",
        triggerValue: triggerKeywords.join(", "),
        flow: flowGraph as any,
        status: "ACTIVE",
        priority: 1,
        handoffToHuman: false
      }
    })
    console.log(`Successfully created Master Flow: ${created.name} (${created.id}) - Status: ACTIVE`)
  }

  console.log("\n== Master Chatbot Flow Seed Complete! ==")
}

main().catch(console.error).finally(() => process.exit(0))
