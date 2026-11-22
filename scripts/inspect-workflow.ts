import "dotenv/config"
import { prisma } from "../lib/db/prisma"

async function main() {
  const wf = await prisma.workflow.findUnique({
    where: { id: "cmvf53i9h0000ecv9re0fo0r2" }
  })
  console.log("WORKFLOW:", JSON.stringify(wf, null, 2))
}

main().catch(console.error).finally(() => process.exit(0))
