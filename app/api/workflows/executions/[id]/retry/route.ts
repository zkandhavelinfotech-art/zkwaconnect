import { NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { retryWorkflowExecution } from "@/lib/flows/engine"

export const dynamic = "force-dynamic"

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const { id } = await context.params
    const execution = await prisma.automationExecution.findFirst({
      where: { id, organizationId, status: "FAILED", triggerType: "MESSAGE", retrySafe: true },
      include: { workflow: true, conversation: { include: { contact: true, phoneNumber: true } } },
    })
    if (!execution) return NextResponse.json({ error: "This run is not eligible for a safe retry." }, { status: 409 })
    if (execution.workflow.status !== "ACTIVE" || execution.workflow.updatedAt > execution.startedAt)
      return NextResponse.json({ error: "The workflow changed or is inactive. Review it before running again." }, { status: 409 })
    const inbound = await prisma.message.findFirst({ where: { conversationId: execution.conversationId, direction: "INBOUND", createdAt: { lte: execution.startedAt } }, orderBy: { createdAt: "desc" } })
    const conversation = execution.conversation
    if (!inbound || !conversation.phoneNumberId || !conversation.phoneNumber)
      return NextResponse.json({ error: "The original inbound message or WhatsApp number is no longer available." }, { status: 409 })
    const claimed = await prisma.automationExecution.updateMany({
      where: { id, organizationId, status: "FAILED", retrySafe: true }, data: { status: "RETRYING", retrySafe: false },
    })
    if (claimed.count !== 1) return NextResponse.json({ error: "This run has already been retried." }, { status: 409 })
    try {
      await retryWorkflowExecution({
        organizationId, metaPhoneNumberId: conversation.phoneNumber.phoneNumberId, conversationId: conversation.id,
        flowState: conversation.flowState, contact: { id: conversation.contact.id, phone: conversation.contact.phone,
          name: conversation.contact.name, email: conversation.contact.email, tags: conversation.contact.tags, metadata: conversation.contact.metadata },
        text: inbound.content || "", getAccessToken: () => getMetaAccessToken(organizationId).then(token => {
          if (!token) throw new Error("Reconnect Meta before retrying this workflow.")
          return token
        }),
      }, { id: execution.workflow.id, name: execution.workflow.name, triggerType: execution.workflow.triggerType,
        triggerValue: execution.workflow.triggerValue, replyText: execution.workflow.replyText,
        handoffToHuman: execution.workflow.handoffToHuman, flow: execution.workflow.flow })
      await prisma.automationExecution.update({ where: { id }, data: { status: "RETRIED", finishedAt: new Date() } })
      return NextResponse.json({ ok: true, message: "Safe retry started and completed." })
    } catch (error) {
      await prisma.automationExecution.update({ where: { id }, data: { status: "FAILED", retrySafe: false, error: "Safe retry failed; automatic replay has been disabled." } })
      return NextResponse.json({ error: error instanceof Error ? error.message : "Retry failed." }, { status: 502 })
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not retry workflow." }, { status: (error as { status?: number }).status || 400 })
  }
}
