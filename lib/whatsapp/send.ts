import crypto from "node:crypto"
import { Prisma } from "@/generated/prisma/client"
import { assertCanSend } from "@/lib/billing/limits"
import { chargeTemplateMessage, refundCharge, serviceWindowOpen } from "@/lib/billing/messaging"
import { classifyFailure } from "@/lib/campaigns/errors"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { messageJobFailure } from "@/lib/whatsapp/message-job-policy"
import { assertWhatsAppSendTarget } from "@/lib/whatsapp/send-target"

export type OutboundPayload =
  | { type:"text"; text:{ preview_url:boolean; body:string } }
  | { type:"interactive"; interactive:Record<string,unknown> }
  | { type:"template"; template:Record<string,unknown> }
  | { type:"image"|"video"|"document"|"audio"; [key:string]:unknown }

type SendTarget = { accessToken:string; metaPhoneNumberId:string; to:string; conversationId:string; senderUserId?:string }

export class UncertainMessageDeliveryError extends Error {
  readonly status = 502
  constructor() {
    super("WhatsApp did not confirm the send response. Check the conversation or WhatsApp Manager before sending again; this message was not automatically retried.")
    this.name = "UncertainMessageDeliveryError"
  }
}

export class WhatsAppServiceWindowError extends Error {
  readonly status = 409
  constructor() {
    super("The WhatsApp 24-hour customer service window is closed. Send an approved template to reopen the conversation.")
    this.name = "WhatsAppServiceWindowError"
  }
}

async function failJob(id: string, error: unknown, attempt: number, maxAttempts: number) {
  const { failure, retryable: retry, delayMs } = messageJobFailure(error, attempt, maxAttempts)
  await prisma.messageJob.update({ where: { id }, data: {
    status: retry ? "QUEUED" : "FAILED", lockedAt: null,
    nextAttemptAt: retry && delayMs ? new Date(Date.now() + delayMs) : new Date(),
    lastError: `${failure.code ? `[${failure.code}] ` : ""}${failure.message}`.slice(0, 1000),
  } })
  if (retry) return
  if (failure.kind === "uncertain") throw new UncertainMessageDeliveryError()
  throw error
}

/** Claim and deliver one durable job. Access tokens are supplied only in memory and never stored on the job. */
export async function processMessageJob(id: string, firstAttemptToken?: string) {
  const now = new Date()
  const claim = await prisma.messageJob.updateMany({
    where: { id, status: "QUEUED", nextAttemptAt: { lte: now } },
    data: { status: "SENDING", lockedAt: now, attempts: { increment: 1 } },
  })
  if (!claim.count) return undefined

  const job = await prisma.messageJob.findUniqueOrThrow({ where: { id }, include: {
    conversation: { include: { contact: true, phoneNumber: { include: { waba: true } } } },
    phoneNumber: { include: { waba: true } },
  } })
  const attempt = job.attempts
  const target = {
    metaPhoneNumberId: job.phoneNumber.phoneNumberId,
    to: job.conversation.contact.phone,
  }

  let charge: string | null = null
  let category: string | null = null
  try {
    assertWhatsAppSendTarget({
      organizationId: job.organizationId,
      channel: job.conversation.channel,
      contact: { organizationId: job.conversation.contact.organizationId, phone: job.conversation.contact.phone },
      phoneNumber: { phoneNumberId: job.phoneNumber.phoneNumberId, waba: { organizationId: job.phoneNumber.waba.organizationId } },
    }, target)
    const payload = job.payload as unknown as OutboundPayload
    const inServiceWindow = await serviceWindowOpen(job.conversationId)
    if (payload.type !== "template" && !inServiceWindow) throw new WhatsAppServiceWindowError()
    await assertCanSend(job.organizationId)
    if (payload.type === "template") {
      const metadata = job.metadata && typeof job.metadata === "object" && !Array.isArray(job.metadata)
        ? job.metadata as Record<string, unknown> : {}
      const template = typeof metadata.templateId === "string"
        ? await prisma.template.findFirst({ where: { id: metadata.templateId, organizationId: job.organizationId, wabaId: job.phoneNumber.wabaId }, select: { category: true, name: true, status: true } })
        : null
      if (typeof metadata.templateId === "string" && !template)
        throw Object.assign(new Error("The selected WhatsApp template does not belong to this workspace."), { status: 403 })
      if (template && !["APPROVED", "approved"].includes(template.status))
        throw Object.assign(new Error("Only a WhatsApp template approved by Meta can be sent."), { status: 409 })
      if ((template?.category || "").toUpperCase() === "MARKETING" && !job.conversation.contact.optedIn)
        throw Object.assign(new Error("This contact has no recorded marketing opt-in, so the marketing template was not sent."), { status: 409 })
      category = template?.category || null
      charge = await chargeTemplateMessage({ organizationId: job.organizationId, category, inServiceWindow,
        conversationId: job.conversationId, reason: `Template “${template?.name || "message"}”` })
    }
  } catch (error) {
    await prisma.messageJob.update({ where: { id }, data: { status: "FAILED", lockedAt: null, lastError: (error instanceof Error ? error.message : "Send validation failed").slice(0, 1000) } })
    throw error
  }

  try {
    const payload = job.payload as unknown as OutboundPayload
    const accessToken = firstAttemptToken || await getMetaAccessTokenForWaba(job.organizationId, job.phoneNumber.waba.wabaId)
    if (!accessToken) throw Object.assign(new Error("Meta is not connected to this WhatsApp Business Account. Reconnect Meta for this workspace."), { status: 409 })
    const result = await metaGraph<{messages?:{id:string}[]}>(`${job.phoneNumber.phoneNumberId}/messages`, accessToken, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: job.conversation.contact.phone, ...payload }),
    })
    const externalMessageId = result.messages?.[0]?.id
    await prisma.$transaction(async tx => {
      const message = await tx.message.create({ data: { conversationId: job.conversationId, externalMessageId, direction: "OUTBOUND",
        senderUserId: job.metadata && typeof job.metadata === "object" && !Array.isArray(job.metadata) && typeof (job.metadata as Record<string, unknown>).senderUserId === "string"
          ? (job.metadata as Record<string, unknown>).senderUserId as string : undefined,
        type: payload.type.toUpperCase(), content: job.summary, status: "SENT", sentAt: new Date(), metadata: job.metadata || Prisma.JsonNull, mediaUrl: job.mediaUrl } })
      await tx.conversation.update({ where: { id: job.conversationId }, data: { lastMessageAt: new Date() } })
      await tx.messageJob.update({ where: { id }, data: { status: "SENT", lockedAt: null, externalMessageId, sentAt: new Date(), lastError: null } })
      return message
    })
    return externalMessageId || undefined
  } catch (error) {
    const failure = classifyFailure(error)
    if (failure.kind !== "uncertain") await refundCharge(charge)
    await failJob(id, error, attempt, job.maxAttempts)
    return undefined
  }
}

/** Work due jobs with a cross-instance conditional claim. Expired SENDING claims are never replayed. */
export async function processDueMessageJobs(limit = 50) {
  const staleBefore = new Date(Date.now() - 2 * 60_000)
  await prisma.messageJob.updateMany({ where: { status: "SENDING", lockedAt: { lt: staleBefore } }, data: {
    status: "FAILED", lockedAt: null, lastError: "A worker stopped before recording delivery. Verify the WhatsApp message before retrying to prevent a duplicate.",
  } })
  const due = await prisma.messageJob.findMany({ where: { status: "QUEUED", nextAttemptAt: { lte: new Date() } },
    select: { id: true }, orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }], take: Math.max(1, Math.min(limit, 200)) })
  let processed = 0
  for (const job of due) {
    try { await processMessageJob(job.id); processed++ }
    catch (error) { processed++; console.error("[whatsapp-message-jobs] send failed", error instanceof Error ? error.message : error) }
  }
  return processed
}

// Every general Cloud API send enters the durable queue. The first attempt runs immediately to
// preserve inbox/API behavior; only explicit retryable Meta rejections are automatically rescheduled.
export async function sendAndRecord(target:SendTarget,payload:OutboundPayload,summary:string,metadata:Prisma.InputJsonValue,extra:{mediaUrl?:string; idempotencyKey?:string} = {}) {
  const conversation = await prisma.conversation.findUniqueOrThrow({ where: { id: target.conversationId }, select: {
    organizationId: true, channel: true, contact: { select: { phone: true, organizationId: true } },
    phoneNumber: { select: { id: true, phoneNumberId: true, waba: { select: { organizationId: true } } } },
  } })
  assertWhatsAppSendTarget(conversation, target)
  const idempotencyKey = extra.idempotencyKey || crypto.randomUUID()
  const dedupeKey = crypto.createHash("sha256").update(`${conversation.organizationId}:${idempotencyKey}`).digest("hex")
  const existing = await prisma.messageJob.findUnique({ where: { dedupeKey }, select: { id: true, status: true, externalMessageId: true, lastError: true } })
  if (existing) {
    if (existing.status === "FAILED") throw new Error(existing.lastError || "This idempotent WhatsApp send previously failed.")
    return existing.externalMessageId || undefined
  }
  const jobMetadata = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? { ...metadata, ...(target.senderUserId ? { senderUserId: target.senderUserId } : {}) } as Prisma.InputJsonValue
    : target.senderUserId ? { senderUserId: target.senderUserId } : metadata
  const job = await prisma.messageJob.create({ data: { organizationId: conversation.organizationId, conversationId: target.conversationId,
    phoneNumberId: conversation.phoneNumber!.id, idempotencyKey, dedupeKey, payload: payload as unknown as Prisma.InputJsonValue,
    summary: summary.slice(0, 5000), metadata: jobMetadata || Prisma.JsonNull, mediaUrl: extra.mediaUrl || null } })
  try { return await processMessageJob(job.id, target.accessToken) }
  catch (error) {
    // A retryable rejection remains queued for the background worker; other errors preserve the old synchronous error contract.
    const state = await prisma.messageJob.findUnique({ where: { id: job.id }, select: { status: true } })
    if (state?.status === "QUEUED") return undefined
    throw error
  }
}
