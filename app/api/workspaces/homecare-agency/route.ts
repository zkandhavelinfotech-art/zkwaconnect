import { NextResponse } from "next/server"
import { Prisma } from "@/generated/prisma/client"
import { assertAdminSession } from "@/lib/auth/admin"
import { createWorkspace } from "@/lib/workspaces"
import { prisma } from "@/lib/db/prisma"
import { FLOW_PRESETS } from "@/lib/flows/presets"
import { HOMECARE_CLIENTS, setHomecareProfessionalNoCharge } from "@/lib/homecare-agency"

async function ensureIntakeFlow(db: any, organizationId: string, client: (typeof HOMECARE_CLIENTS)[number]) {
  const preset = FLOW_PRESETS.find(item => item.id === client.flowId)
  if (!preset) throw new Error(`Missing intake flow for ${client.name}.`)
  const existing = await db.workflow.findFirst({ where: { organizationId, name: preset.name }, select: { id: true } })
  const start = preset.flow.nodes.find(node => node.type === "start")
  const keywords = (start?.data.keywords || []).map(keyword => keyword.trim()).filter(Boolean)
  const values = {
    name: preset.name,
    triggerType: start?.data.triggerType || "WELCOME",
    triggerValue: keywords.join(", "),
    replyText: "",
    handoffToHuman: true,
    status: "ACTIVE",
    priority: 20,
    flow: preset.flow as unknown as Prisma.InputJsonValue,
  }
  if (existing) await db.workflow.update({ where: { id: existing.id }, data: values })
  else await db.workflow.create({ data: { organizationId, ...values } })
}

// Creates the two requested tenants independently and activates their intake flows.
export async function POST() {
  try {
    const user = await assertAdminSession()
    if (user.adminRole !== "SUPER_ADMIN") return NextResponse.json({ error: "Super admin access required." }, { status: 403 })
    const result = await prisma.$transaction(async tx => {
      const workspaces: { id: string; name: string; status: "created" | "already-created" }[] = []
      for (const client of HOMECARE_CLIENTS) {
        const existing = await tx.organization.findFirst({ where: { slug: { in: [...client.slugs] } } })
        if (existing) {
          await tx.membership.upsert({ where: { organizationId_userId: { organizationId: existing.id, userId: user.id } },
            update: { status: "ACTIVE", role: "OWNER" }, create: { organizationId: existing.id, userId: user.id, status: "ACTIVE", role: "OWNER" } })
          await setHomecareProfessionalNoCharge(existing.id, tx)
          await ensureIntakeFlow(tx, existing.id, client)
          workspaces.push({ id: existing.id, name: existing.name, status: "already-created" })
          continue
        }
        const organization = await createWorkspace(user.id, {
          name: client.name,
          legalName: client.name,
          businessType: "Homecare Service Agency",
          industry: "Home Care and Home Nursing",
          website: client.website,
          email: client.email,
          phone: client.phone,
          country: "IN",
          state: "Tamil Nadu",
          timezone: "Asia/Kolkata",
        }, tx)
        await setHomecareProfessionalNoCharge(organization.id, tx)
        await ensureIntakeFlow(tx, organization.id, client)
        workspaces.push({ id: organization.id, name: organization.name, status: "created" })
      }
      return workspaces
    })
    return NextResponse.json({ ok: true, workspaces: result, message: "Client workspaces have Professional access at no charge and their homecare intake workflows are active. WhatsApp delivery still depends on the connected Meta number and approved templates." })
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 400
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not provision homecare workspaces." }, { status })
  }
}
