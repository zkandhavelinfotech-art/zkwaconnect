import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    const session = await getSession()
    const organizationId = session?.user.memberships.find(item => item.status === "ACTIVE")?.organizationId
    if (!organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const workflowId = new URL(request.url).searchParams.get("workflowId") || undefined
    if (workflowId && !(await prisma.workflow.findFirst({ where: { id: workflowId, organizationId }, select: { id: true } })))
      return NextResponse.json({ error: "Workflow not found." }, { status: 404 })
    const executions = await prisma.automationExecution.findMany({
      where: { organizationId, ...(workflowId ? { workflowId } : {}) },
      orderBy: { startedAt: "desc" }, take: 100,
      select: { id: true, workflowId: true, conversationId: true, triggerType: true, status: true, error: true, startedAt: true, finishedAt: true, durationMs: true, retrySafe: true,
        workflow: { select: { name: true } },
        conversation: { select: { contact: { select: { name: true, phone: true } }, assignedUser: { select: { name: true } } } },
      },
    })
    return NextResponse.json({ executions })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load automation history." }, { status: 500 })
  }
}
