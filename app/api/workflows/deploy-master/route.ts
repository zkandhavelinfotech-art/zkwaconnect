import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { ZK_MASTER_FLOW } from "@/lib/flows/presets"

export const runtime = "nodejs"

// POST /api/workflows/deploy-master
// 1-Click deployment of the Master Multi-Product Ecosystem Flow for Zkandhavel Infotech
export async function POST(req: Request) {
  try {
    const session = await getSession()
    if (!session?.user) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 })
    }

    const membership = session.user.memberships[0]
    if (!membership?.organizationId) {
      return NextResponse.json({ error: "No active workspace found." }, { status: 400 })
    }

    let organizationId = membership.organizationId

    // Try parsing optional body for custom org target
    try {
      const body = await req.json()
      if (body?.organizationId && session.user.adminRole !== "NONE") {
        organizationId = body.organizationId
      }
    } catch {}

    const workflowName = "Zkandhavel Infotech — Master Multi-Product Ecosystem"
    const triggerValue = "hi, hello, hey, start, menu, products, services, demo, pricing, zk, zkwa, info"

    // Check if master workflow already exists in this workspace
    let workflow = await prisma.workflow.findFirst({
      where: {
        organizationId,
        OR: [
          { name: workflowName },
          { name: "IT company welcome" },
        ],
      },
    })

    if (workflow) {
      // Update and activate
      workflow = await prisma.workflow.update({
        where: { id: workflow.id },
        data: {
          name: workflowName,
          status: "ACTIVE",
          priority: 1,
          triggerType: "KEYWORD",
          triggerValue,
          flow: ZK_MASTER_FLOW as any,
          handoffToHuman: false,
        },
      })
    } else {
      // Create fresh
      workflow = await prisma.workflow.create({
        data: {
          organizationId,
          name: workflowName,
          status: "ACTIVE",
          priority: 1,
          triggerType: "KEYWORD",
          triggerValue,
          flow: ZK_MASTER_FLOW as any,
          handoffToHuman: false,
        },
      })
    }

    return NextResponse.json({
      ok: true,
      message: `✓ Success! "${workflowName}" is now active and routing incoming messages on your official WhatsApp number.`,
      workflowId: workflow.id,
      workflow,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to deploy master workflow." }, { status: 500 })
  }
}
