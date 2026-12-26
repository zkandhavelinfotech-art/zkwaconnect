import { NextResponse } from "next/server"
import { sendInstagramText } from "@/lib/instagram/client"
import { emitEvent } from "@/lib/developer/webhooks"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { buildTemplateMessage } from "@/lib/whatsapp/template-media"
import { attachmentRule, storeMedia, uploadToWhatsApp } from "@/lib/whatsapp/media"
import { metaGraph } from "@/lib/meta/graph"
import { resolveMetaError } from "@/lib/meta/access"
import { recordConversationAssignment } from "@/lib/inbox/assignment-history"

export const runtime = "nodejs"

const WINDOW_MS = 24 * 60 * 60 * 1000
const STATUSES = ["OPEN", "PENDING", "RESOLVED"] as const

async function getMember() {
  const session = await getSession()
  const membership = session?.user.memberships.find(item => item.status === "ACTIVE")
  return membership ? { organizationId: membership.organizationId, userId: session!.user.id, name: session!.user.name, email: session!.user.email } : null
}

async function lastInboundAt(conversationId: string) {
  const message = await prisma.message.findFirst({ where:{ conversationId, direction:"INBOUND" },
    orderBy:{ createdAt:"desc" }, select:{ createdAt:true, sentAt:true } })
  return message ? (message.sentAt || message.createdAt) : null
}

async function latestResponseMetric(conversationId: string) {
  const inbound = await prisma.message.findFirst({ where:{ conversationId, direction:"INBOUND" }, orderBy:{ createdAt:"desc" }, select:{ createdAt:true, sentAt:true } })
  if (!inbound) return { inboundAt:null, responseAt:null, waitingMs:null }
  const inboundAt = inbound.sentAt || inbound.createdAt
  // Measure human first response, not an automated workflow/template send.
  const reply = await prisma.message.findFirst({ where:{ conversationId, direction:"OUTBOUND", senderUserId:{ not:null }, createdAt:{ gt:inbound.createdAt } }, orderBy:{ createdAt:"asc" }, select:{ createdAt:true, sentAt:true } })
  const responseAt = reply ? (reply.sentAt || reply.createdAt) : null
  return { inboundAt, responseAt, waitingMs:responseAt ? Math.max(0, responseAt.getTime() - inboundAt.getTime()) : Math.max(0, Date.now() - inboundAt.getTime()) }
}

const MEDIA_TYPES = ["IMAGE", "VIDEO", "AUDIO", "DOCUMENT", "STICKER"]

function mediaInfo(type: string, mediaUrl: string | null, metadata: Prisma.JsonValue) {
  if (!MEDIA_TYPES.includes(type)) return null
  const meta = (metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : {}) as Record<string, unknown>
  const part = meta[type.toLowerCase()] as { id?: string; filename?: string; mime_type?: string } | undefined
  if (!mediaUrl && !part?.id) return null
  return { filename: (typeof meta.filename === "string" ? meta.filename : part?.filename) || null,
    mime: (typeof meta.mime === "string" ? meta.mime : part?.mime_type) || null }
}

export async function GET(request: Request) {
  try {
    const member = await getMember()
    if (!member) return NextResponse.json({ error:"Unauthorized" }, { status:401 })
    const { organizationId } = member
    const url = new URL(request.url)
    const conversationId = url.searchParams.get("conversationId")

    if (conversationId) {
      const refreshOnly = url.searchParams.get("refresh") === "1"
      let conversation = await prisma.conversation.findFirst({
        where:{ id:conversationId, organizationId },
        include:{
          contact:{ select:{ id:true, name:true, phone:true, email:true, tags:true, metadata:true, optedIn:true, source:true, createdAt:true } },
          phoneNumber:{ select:{ id:true, phoneNumber:true, displayName:true, wabaId:true } },
          instagramAccount:{ select:{ username:true } },
          assignedUser:{ select:{ id:true, name:true } },
          messages:{ orderBy:{ createdAt:"desc" }, take:300,
            select:{ id:true, direction:true, type:true, content:true, status:true, mediaUrl:true, metadata:true, createdAt:true, sentAt:true,
              deliveredAt:true, readAt:true, senderUser:{ select:{ name:true } } } },
        },
      })
      if (!conversation) return NextResponse.json({ error:"Conversation not found." }, { status:404 })

      // Keep the displayed assignment in sync with the workspace's active team. Legacy
      // conversations can point at a user who was removed from this workspace; the
      // browser then renders the first select option ("Unassigned") while POST rejects
      // replies because the stale userId is still stored.
      if (conversation.assignedUserId) {
        const activeAssignee = await prisma.membership.findFirst({
          where: { organizationId, userId: conversation.assignedUserId, status: "ACTIVE" },
          select: { id: true },
        })
        if (!activeAssignee) {
          const cleared = await prisma.conversation.updateMany({
            where: { id: conversation.id, organizationId, assignedUserId: conversation.assignedUserId },
            data: { assignedUserId: null },
          })
          if (cleared.count === 1) {
            await recordConversationAssignment({ organizationId, conversationId: conversation.id, fromUserId: conversation.assignedUserId,
              toUserId: null, changedByUserId: null, reason: "MEMBER_REMOVED" })
            conversation = { ...conversation, assignedUserId: null, assignedUser: null }
          }
          else {
            // A concurrent assignment won the race; return its real state below.
            const latest = await prisma.conversation.findFirst({
              where: { id: conversation.id, organizationId },
              include: { assignedUser: { select: { id: true, name: true } } },
            })
            if (latest) conversation = { ...conversation, assignedUserId: latest.assignedUserId, assignedUser: latest.assignedUser }
          }
        }
      }

      // Auto-heal: If conversation has contact phone but channel was marked INSTAGRAM, heal it to WHATSAPP
      if (conversation.channel === "INSTAGRAM" && conversation.contact?.phone) {
        await prisma.conversation.updateMany({ where: { id: conversation.id, organizationId }, data: { channel: "WHATSAPP" } }).catch(() => {})
        conversation = { ...conversation, channel: "WHATSAPP" }
      }

      // Auto-heal: If conversation has no phone linked but workspace has an active WhatsApp number, link it now
      if (!conversation.phoneNumberId && conversation.channel !== "INSTAGRAM") {
        const activePhone = await prisma.phoneNumber.findFirst({
          where: { waba: { organizationId, status: "CONNECTED" }, status: "CONNECTED" },
          select: { id: true, phoneNumber: true, displayName: true, wabaId: true }
        })
        if (activePhone) {
          await prisma.conversation.updateMany({
            where: { id: conversation.id, organizationId },
            data: { phoneNumberId: activePhone.id }
          }).catch(() => {})
          conversation = { ...conversation, phoneNumber: activePhone, phoneNumberId: activePhone.id }
        }
      }

      if (conversation.unreadCount) await prisma.conversation.updateMany({ where:{ id:conversation.id, organizationId }, data:{ unreadCount:0 } })
      const [inboundAt, responseMetric, templates, quickReplies, adReferral, assignmentHistory] = await Promise.all([
        lastInboundAt(conversation.id),
        latestResponseMetric(conversation.id),
        refreshOnly ? Promise.resolve([]) : prisma.template.findMany({
          where: { organizationId, wabaId: conversation.phoneNumber?.wabaId || "", status: { in: ["APPROVED", "approved"] } },
          select: { id: true, wabaId: true, name: true, language: true, content: true, components: true, mediaAssets: true },
          orderBy: { name: "asc" },
        }),
        refreshOnly ? Promise.resolve([]) : prisma.quickReply.findMany({ where: { organizationId }, select: { id: true, shortcut: true, content: true }, orderBy: { shortcut: "asc" } }),
        refreshOnly ? Promise.resolve(null) : prisma.adReferral.findFirst({
          where: { organizationId, conversationId: conversation.id },
          orderBy: { createdAt: "desc" },
          select: { sourceType: true, sourceId: true, sourceUrl: true, headline: true, body: true, createdAt: true },
        }),
        refreshOnly ? Promise.resolve([]) : prisma.conversationAssignment.findMany({
          where: { organizationId, conversationId: conversation.id }, orderBy: { createdAt: "desc" }, take: 20,
          select: { id: true, fromUserId: true, toUserId: true, changedByUserId: true, reason: true, createdAt: true },
        }),
      ])
      const actorIds = [...new Set(assignmentHistory.flatMap(item => [item.fromUserId, item.toUserId, item.changedByUserId].filter((id): id is string => Boolean(id))))]
      const actors = actorIds.length ? await prisma.membership.findMany({
        where: { organizationId, userId: { in: actorIds } }, select: { user: { select: { id: true, name: true } } },
      }) : []
      const actorNames = new Map(actors.map(item => [item.user.id, item.user.name]))
      const assignmentHistoryView = assignmentHistory.map(item => ({ ...item,
        fromName: item.fromUserId ? actorNames.get(item.fromUserId) || "Former teammate" : "Unassigned",
        toName: item.toUserId ? actorNames.get(item.toUserId) || "Former teammate" : "Unassigned",
        changedByName: item.changedByUserId ? actorNames.get(item.changedByUserId) || "Former teammate" : item.reason === "AUTO" ? "Automatic assignment" : "System",
      }))
      const windowEndsAt = inboundAt ? new Date(inboundAt.getTime() + WINDOW_MS) : null
      // Media details only (the raw WhatsApp payload stays on the server).
      const messages = [...conversation.messages].reverse().map(message => ({
        ...message,
        media: mediaInfo(message.type, message.mediaUrl, message.metadata),
        error: (message.metadata && typeof message.metadata === "object" && "metaError" in message.metadata)
          ? String((message.metadata as any).metaError)
          : null,
      }))
      const activeQuickReplies = quickReplies.length > 0 ? quickReplies : [
        { id: "qr_welcome", shortcut: "welcome", content: "Hi {{name}}! 👋 Welcome! How can our team help you today?" },
        { id: "qr_details", shortcut: "details", content: "Hi {{name}}, please share your requirement or order ID so our team can assist you right away." },
        { id: "qr_pricing", shortcut: "pricing", content: "Here are our available service plans and packages. Let us know which option fits best!" },
        { id: "qr_payment", shortcut: "payment", content: "You can pay securely via UPI, Net Banking, or Card. Let us know when you're ready for the payment link!" },
        { id: "qr_followup", shortcut: "followup", content: "Hi {{name}}, checking in to see if you need any further help from our team." },
      ]
      return NextResponse.json({
        conversation:{ ...conversation, messages },
        windowOpen: Boolean(windowEndsAt && windowEndsAt > new Date()),
        windowEndsAt, responseMetric,
        ...(!refreshOnly ? { templates, quickReplies:activeQuickReplies, adReferral, assignmentHistory: assignmentHistoryView } : {}),
      })
    }

    const status = url.searchParams.get("status") || "OPEN"
    const query = (url.searchParams.get("q") || "").trim()
    const mine = url.searchParams.get("mine") === "1"
    const phoneNumberId = url.searchParams.get("phoneNumberId")
    const bootstrap = url.searchParams.get("bootstrap") !== "0"
    const isAfterHours = status === "AFTER_HOURS"
    const where: Prisma.ConversationWhereInput = {
      organizationId,
      ...(isAfterHours
        ? { awayMessageAt: { not: null }, status: "OPEN" }
        : STATUSES.includes(status as typeof STATUSES[number])
        ? { status }
        : {}),
      ...(mine ? { assignedUserId:member.userId } : {}),
      ...(phoneNumberId && phoneNumberId !== "ALL" ? { phoneNumberId } : {}),
      ...(query ? { OR:[{ contact:{ OR:[
        { name:{ contains:query } },
        { phone:{ contains:query.replace(/\D/g, "") || query } },
      ] } }, { messages:{ some:{ content:{ contains:query } } } }] } : {}),
    }
    const [conversations, counts, members, phoneNumbers, templates, afterHoursCount] = await Promise.all([
      prisma.conversation.findMany({
        where, take:100,
        orderBy:[{ lastMessageAt:{ sort:"desc", nulls:"last" } }, { updatedAt:"desc" }],
        include:{
          contact:{ select:{ id:true, name:true, phone:true, tags:true } },
          phoneNumber:{ select:{ id:true, phoneNumber:true, displayName:true } },
          instagramAccount:{ select:{ username:true } },
          assignedUser:{ select:{ id:true, name:true } },
          messages:{ orderBy:{ createdAt:"desc" }, take:1, select:{ content:true, type:true, direction:true, createdAt:true } },
        },
      }),
      prisma.conversation.groupBy({ by:["status"], where:{ organizationId, ...(phoneNumberId && phoneNumberId !== "ALL" ? { phoneNumberId } : {}) }, _count:{ _all:true } }),
      bootstrap ? prisma.membership.findMany({ where:{ organizationId, status:"ACTIVE" }, select:{ user:{ select:{ id:true, name:true } } } }) : Promise.resolve([]),
      bootstrap ? prisma.phoneNumber.findMany({ where:{ waba:{ organizationId } }, select:{ id:true, phoneNumber:true, displayName:true, status:true, wabaId:true }, orderBy:{ createdAt:"asc" } }) : Promise.resolve([]),
      bootstrap ? prisma.template.findMany({
        where: { organizationId, status: { in: ["APPROVED", "approved"] } },
        select: { id: true, wabaId: true, name: true, language: true, content: true, components: true, mediaAssets: true },
        orderBy: { name: "asc" },
      }) : Promise.resolve([]),
      prisma.conversation.count({
        where: { organizationId, awayMessageAt: { not: null }, status: "OPEN" }
      }).catch(() => 0),
    ])
    const conversationIds = conversations.map(item => item.id)
    const [lastInboundByConversation, lastHumanReplyByConversation] = conversationIds.length ? await Promise.all([
      prisma.message.groupBy({ by:["conversationId"], where:{ conversationId:{ in:conversationIds }, direction:"INBOUND" }, _max:{ createdAt:true } }),
      prisma.message.groupBy({ by:["conversationId"], where:{ conversationId:{ in:conversationIds }, direction:"OUTBOUND", senderUserId:{ not:null } }, _max:{ createdAt:true } }),
    ]) : [[], []]
    const humanReplyAt = new Map(lastHumanReplyByConversation.map(item => [item.conversationId, item._max.createdAt]))
    const latestInboundAt = new Map(lastInboundByConversation.map(item => [item.conversationId, item._max.createdAt]))
    const withResponseState = conversations.map(item => {
      const inboundAt = latestInboundAt.get(item.id) || null
      const responseAt = humanReplyAt.get(item.id) || null
      const awaitingAgent = Boolean(inboundAt && (!responseAt || inboundAt > responseAt))
      return { ...item, responseState:{ awaitingAgent, waitingMs:awaitingAgent ? Math.max(0, Date.now() - inboundAt!.getTime()) : null } }
    })
    const countMap: Record<string, number> = Object.fromEntries(counts.map(item => [item.status, item._count._all]))
    countMap.AFTER_HOURS = afterHoursCount
    return NextResponse.json({
      conversations:withResponseState,
      counts:countMap,
      ...(bootstrap ? { members:members.map(item => item.user), phoneNumbers, templates } : {}),
      me:member.userId,
    })
  } catch (error) {
    return NextResponse.json({ error:error instanceof Error ? error.message : "Could not load inbox." }, { status:500 })
  }
}

const headerMediaSchema = z.object({
  dataUrl: z.string().optional(),
  name: z.string().optional(),
  url: z.string().optional(),
}).optional()

const sendSchema = z.union([
  z.object({
    conversationId:z.string().min(1),
    interactiveKind:z.enum(["BUTTONS","LIST","LOCATION_REQUEST"]),
    body:z.string().trim().min(1).max(1024),
    options:z.array(z.string().trim().min(1).max(24)).max(10).optional(),
    listTitle:z.string().trim().min(1).max(24).optional(),
    buttonText:z.string().trim().min(1).max(20).optional(),
  }).superRefine((value,ctx)=>{
    if(value.interactiveKind==="BUTTONS"){
      if(!value.options?.length||value.options.length>3)ctx.addIssue({code:"custom",message:"Reply buttons need 1 to 3 options.",path:["options"]})
      if(value.options?.some(option=>option.length>20))ctx.addIssue({code:"custom",message:"Reply button labels can be at most 20 characters.",path:["options"]})
    }
    if(value.interactiveKind==="LIST"&&!value.options?.length)ctx.addIssue({code:"custom",message:"Add at least one list option.",path:["options"]})
  }),
  z.object({ conversationId:z.string().min(1), note:z.string().trim().min(1, "Write the note.").max(4096) }),
  z.object({ conversationId:z.string().min(1), text:z.string().trim().min(1).max(4096) }),
  z.object({
    conversationId:z.string().min(1),
    templateId:z.string().min(1),
    parameters:z.array(z.string().trim().min(1).max(1024)).max(20).default([]),
    headerMedia:headerMediaSchema,
  }),
  z.object({ conversationId:z.string().min(1), retryMessageId:z.string().min(1) }),
  z.object({
    newChat:z.literal(true),
    phone:z.string().min(8),
    name:z.string().optional(),
    phoneNumberId:z.string().optional(),
    templateId:z.string().optional(),
    parameters:z.array(z.string()).optional(),
    headerMedia:headerMediaSchema,
  }),
])

export async function POST(request: Request) {
  try {
    const member = await getMember()
    if (!member) return NextResponse.json({ error:"Unauthorized" }, { status:401 })
    const { organizationId } = member
    if ((request.headers.get("content-type") || "").startsWith("multipart/form-data")) return await sendAttachment(request, member)
    const input = sendSchema.parse(await request.json())

    if ("newChat" in input) {
      const cleanPhone = input.phone.replace(/\D/g, "")
      let contact = await prisma.contact.findFirst({ where:{ organizationId, phone:cleanPhone } })
      if (!contact) {
        contact = await prisma.contact.create({
          data:{ organizationId, phone:cleanPhone, name:input.name||null, optedIn:true, source:"INBOX_AGENT" }
        })
      }
      const phoneRecord = input.phoneNumberId
        ? await prisma.phoneNumber.findFirst({ where:{ id:input.phoneNumberId, waba:{ organizationId } }, include:{ waba:true } })
        : await prisma.phoneNumber.findFirst({ where:{ waba:{ organizationId }, status:"CONNECTED" }, include:{ waba:true } })

      let conversation = await prisma.conversation.findFirst({
        where:{ organizationId, contactId:contact.id, ...(phoneRecord ? { phoneNumberId:phoneRecord.id } : {}) }
      })
      if (!conversation) {
        conversation = await prisma.conversation.create({
          data:{
            organizationId, contactId:contact.id, phoneNumberId:phoneRecord?.id||null,
            status:"OPEN", assignedUserId:member.userId,
          }
        })
      }

      if (input.templateId && phoneRecord) {
        const tpl = await prisma.template.findFirst({
          where: { id: input.templateId, organizationId, wabaId: phoneRecord.wabaId, status: { in: ["APPROVED", "approved"] } },
        })
        if (tpl) {
          const accessToken = await getMetaAccessTokenForWaba(organizationId, phoneRecord.waba?.wabaId || "")
          if (accessToken) {
            const templateVars = [...new Set([...(tpl.content || "").matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1])))].sort((a,b)=>a-b)
            const supplied = input.parameters || []
            const resolvedParams = templateVars.map((num, idx) => {
              const val = supplied[idx] || supplied[num - 1]
              return (val && String(val).trim()) ? String(val).trim() : (contact.name || "Customer")
            })
            const preview = (tpl.content || tpl.name).replace(/\{\{(\d+)\}\}/g, (match, number) => resolvedParams[Number(number) - 1] ?? match)
            const target = {
              accessToken,
              metaPhoneNumberId: phoneRecord.phoneNumberId,
              to: contact.phone,
              conversationId: conversation.id,
              senderUserId: member.userId,
            }
            try {
              await sendAndRecord(
                target,
                { type: "template", template: await buildTemplateMessage(tpl, resolvedParams, target, { headerMedia: input.headerMedia }) },
                preview,
                { source: "INBOX_NEW_CHAT", templateId: tpl.id, templateName: tpl.name, parameters: resolvedParams }
              )
            } catch (sendErr: any) {
              await prisma.message.create({
                data: {
                  conversationId: conversation.id,
                  direction: "OUTBOUND",
                  senderUserId: member.userId,
                  type: "TEMPLATE",
                  content: preview,
                  status: "FAILED",
                  sentAt: new Date(),
                  metadata: {
                    source: "INBOX_NEW_CHAT",
                    templateName: tpl.name,
                    parameters: resolvedParams,
                    metaError: sendErr.message || "Meta template send failed",
                  },
                },
              })
            }
          }
        }
      }

      return NextResponse.json({ ok:true, conversationId:conversation.id }, { status:201 })
    }

    const conversation = await prisma.conversation.findFirst({ where:{ id:input.conversationId, organizationId },
      include:{ contact:true, phoneNumber:{include:{waba:{select:{wabaId:true}}}} } })
    if (!conversation) return NextResponse.json({ error:"Conversation not found." }, { status:404 })
    // Internal notes are only visible to the team, never sent to WhatsApp.
    if ("note" in input) {
      const mentionedEmails = [...new Set([...input.note.matchAll(/@([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi)].map(match => match[1].toLowerCase()))]
      const activeMembers = mentionedEmails.length ? await prisma.membership.findMany({
        where: { organizationId, status: "ACTIVE" },
        select: { userId: true, user: { select: { email: true, name: true } } },
      }) : []
      const mentionedMembers = activeMembers.filter(item => mentionedEmails.includes(item.user.email.toLowerCase()))
      const notifyMembers = mentionedMembers.filter(item => item.userId !== member.userId)
      const note = await prisma.message.create({ data:{ conversationId:conversation.id, direction:"NOTE", type:"NOTE", content:input.note,
        senderUserId:member.userId, status:"NOTE", sentAt:new Date(), metadata: { mentionedUserIds: notifyMembers.map(item => item.userId) } } })
      if (notifyMembers.length) await prisma.notification.createMany({ data: notifyMembers.map(item => ({
        organizationId, userId: item.userId, type: "INBOX_MENTION", title: "You were mentioned in an inbox note",
        message: `${member.name || member.email} mentioned you in a conversation note${conversation.contact?.name ? ` about ${conversation.contact.name}` : ""}.`,
        metadata: { conversationId: conversation.id, messageId: note.id, mentionedBy: member.userId },
      })) })
      return NextResponse.json({ ok:true }, { status:201 })
    }
    if (conversation.assignedUserId && conversation.assignedUserId !== member.userId) {
      const assigneeStillActive = await prisma.membership.findFirst({
        where: { organizationId, userId: conversation.assignedUserId, status: "ACTIVE" },
        select: { id: true },
      })
      if (!assigneeStillActive) {
        const cleared = await prisma.conversation.updateMany({
          where: { id: conversation.id, organizationId, assignedUserId: conversation.assignedUserId },
          data: { assignedUserId: null },
        })
        if (cleared.count === 1) conversation.assignedUserId = null
        else {
          const latest = await prisma.conversation.findFirst({ where: { id: conversation.id, organizationId }, select: { assignedUserId: true } })
          conversation.assignedUserId = latest?.assignedUserId || null
        }
      }
    }
    if (!conversation.assignedUserId) {
      const claimed = await prisma.conversation.updateMany({
        where: { id: conversation.id, organizationId, assignedUserId: null },
        data: { assignedUserId: member.userId },
      })
      if (claimed.count === 1) {
        conversation.assignedUserId = member.userId
        await recordConversationAssignment({ organizationId, conversationId: conversation.id, fromUserId: null, toUserId: member.userId,
          changedByUserId: member.userId, reason: "CLAIM" })
        await emitEvent(organizationId, "conversation.assigned", { conversation_id:conversation.id, assigned_user_id:member.userId, by:member.userId })
      } else {
        const latest = await prisma.conversation.findFirst({ where:{ id:conversation.id, organizationId }, select:{ assignedUserId:true } })
        conversation.assignedUserId = latest?.assignedUserId || null
      }
    }
    if (conversation.assignedUserId && conversation.assignedUserId !== member.userId) {
      return NextResponse.json({ error: "This conversation is assigned to another teammate. Ask them to hand it off, or reassign it before replying." }, { status: 409 })
    }
    if (conversation.channel === "INSTAGRAM") {
      // Auto-heal if contact has a phone number or conversation has a linked phone number
      if (conversation.phoneNumberId || conversation.contact?.phone) {
        await prisma.conversation.updateMany({ where: { id: conversation.id, organizationId }, data: { channel: "WHATSAPP" } }).catch(() => {})
        conversation.channel = "WHATSAPP"
      } else if ("templateId" in input) {
        return NextResponse.json({ error:"WhatsApp templates require a recipient phone number, but this contact has no phone number linked." }, { status:400 })
      } else {
        if (!("text" in input)) return NextResponse.json({ error:"Templates are WhatsApp-only. Send a text reply on Instagram." }, { status:400 })
        await sendInstagramText(conversation.id, input.text, member.userId)
        await prisma.conversation.updateMany({ where:{ id:conversation.id, organizationId }, data:{ ...(conversation.assignedUserId ? {} : { assignedUserId:member.userId }) } })
        return NextResponse.json({ ok:true }, { status:201 })
      }
    }
    const activeOrgPhone = await prisma.phoneNumber.findFirst({
      where: { waba: { organizationId, status: "CONNECTED" }, status: "CONNECTED" },
      include: { waba: { select: { wabaId: true } } },
    })

    const phone = (conversation.phoneNumber && conversation.phoneNumber.status === "CONNECTED")
      ? conversation.phoneNumber
      : (activeOrgPhone || conversation.phoneNumber)

    if (!phone) {
      return NextResponse.json({ error: "No active WhatsApp phone number found for this workspace. Please connect a number in WhatsApp Settings." }, { status: 400 })
    }

    // Auto-heal missing or detached phoneNumberId on the conversation
    if (!conversation.phoneNumberId && phone.id) {
      await prisma.conversation.updateMany({
        where: { id: conversation.id, organizationId },
        data: { phoneNumberId: phone.id }
      }).catch(() => {})
    }

    const accessToken = await getMetaAccessTokenForWaba(organizationId, phone.waba?.wabaId || "")
    if (!accessToken) return NextResponse.json({ error: "Reconnect your Meta Business Portfolio before sending." }, { status: 409 })

    const target = { accessToken, metaPhoneNumberId: phone.phoneNumberId, to: conversation.contact.phone,
      conversationId: conversation.id, senderUserId: member.userId }

    if ("interactiveKind" in input) {
      if (conversation.channel === "INSTAGRAM") return NextResponse.json({ error:"WhatsApp interactive messages are not available for Instagram conversations." }, { status:400 })
      const inboundAt = await lastInboundAt(conversation.id)
      if (!inboundAt || Date.now() - inboundAt.getTime() > WINDOW_MS)
        return NextResponse.json({ error:"WhatsApp buttons, lists, and location requests can only be sent during the 24-hour customer service window." }, { status:409 })
      const nonce = Date.now().toString(36)
      const interactive = input.interactiveKind === "LOCATION_REQUEST"
        ? { type:"location_request_message", body:{ type:"text", text:input.body }, action:{ name:"send_location" } }
        : input.interactiveKind === "BUTTONS"
        ? { type:"button", body:{ text:input.body }, action:{ buttons:(input.options || []).map((title,index)=>({ type:"reply", reply:{ id:`inbox_${nonce}_${index+1}`, title } })) } }
        : { type:"list", body:{ text:input.body }, action:{ button:input.buttonText || "View options", sections:[{ title:input.listTitle || "Options", rows:(input.options || []).map((title,index)=>({ id:`inbox_${nonce}_${index+1}`, title })) }] } }
      const summary = input.interactiveKind === "LOCATION_REQUEST" ? `📍 ${input.body}` : `${input.body}\n${(input.options || []).map((title,index)=>`${index+1}. ${title}`).join("\n")}`
      await sendAndRecord(target,{ type:"interactive", interactive },summary,{ source:"INBOX_INTERACTIVE", interactiveKind:input.interactiveKind, options:input.options || [] })
      await prisma.conversation.updateMany({ where:{ id:conversation.id, organizationId }, data:{ flowState:Prisma.JsonNull,
        ...(conversation.assignedUserId ? {} : { assignedUserId:member.userId }) } })
      return NextResponse.json({ ok:true },{ status:201 })
    }

    // 1. Retry failed outbound message
    if ("retryMessageId" in input) {
      const msg = await prisma.message.findFirst({
        where: { id: input.retryMessageId, conversationId: conversation.id },
      })
      if (!msg) return NextResponse.json({ error: "Message not found." }, { status: 404 })

      // Check if original message was a template
      const templateName = (msg.metadata as any)?.templateName
      if (templateName || msg.type === "TEMPLATE") {
        const tpl = await prisma.template.findFirst({
          where: { organizationId, wabaId: phone.wabaId, name: templateName || "", status: { in: ["APPROVED", "approved"] } },
        })
        if (tpl) {
          try {
            const templateVars = [...new Set([...(tpl.content || "").matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1])))].sort((a,b)=>a-b)
            const savedParams = Array.isArray((msg.metadata as any)?.parameters) ? (msg.metadata as any).parameters : []
            const resolvedParams = templateVars.map((num, idx) => {
              const val = savedParams[idx] || savedParams[num - 1]
              return (val && String(val).trim()) ? String(val).trim() : (conversation.contact.name || "Customer")
            })
            await sendAndRecord(
              target,
              { type: "template", template: await buildTemplateMessage(tpl, resolvedParams, target) },
              msg.content || `[Template: ${templateName}]`,
              { source: "INBOX_RETRY", templateId: tpl.id, templateName: tpl.name, parameters: resolvedParams }
            )
              await prisma.message.updateMany({
                where: { id: msg.id, conversationId: conversation.id },
              data: {
                status: "SENT",
                sentAt: new Date(),
                metadata: {
                  ...(typeof msg.metadata === "object" && msg.metadata ? (msg.metadata as any) : {}),
                  retriedAt: new Date().toISOString(),
                  retriedBy: member.userId,
                  metaError: null,
                },
              },
            })
            return NextResponse.json({ ok: true, messageId: msg.id, status: "SENT" })
          } catch (tErr: any) {
            const tErrMsg = tErr.message || "Template retry delivery failed."
            await prisma.message.updateMany({
              where: { id: msg.id, conversationId: conversation.id },
              data: {
                status: "FAILED",
                metadata: {
                  ...(typeof msg.metadata === "object" && msg.metadata ? (msg.metadata as any) : {}),
                  retriedAt: new Date().toISOString(),
                  retriedBy: member.userId,
                  metaError: tErrMsg,
                },
              },
            })
            return NextResponse.json({ error: `Retry failed: ${tErrMsg}`, resolution: resolveMetaError(tErr) }, { status: 400 })
          }
        }
      }

      const textToSend = msg.content || ""
      if (!textToSend) return NextResponse.json({ error: "Message has no text content to retry." }, { status: 400 })

      const inboundAt = await lastInboundAt(conversation.id)
      const windowExpired = !inboundAt || Date.now() - inboundAt.getTime() > WINDOW_MS
      if (windowExpired) {
        return NextResponse.json({
          error: "The 24-hour customer reply window is closed. Meta requires sending an approved template to re-engage with this contact.",
          windowClosed: true,
        }, { status: 409 })
      }

      try {
        const metaRes = await metaGraph<{ messages?: { id: string }[] }>(
          `${phone.phoneNumberId}/messages`,
          accessToken,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              recipient_type: "individual",
              to: conversation.contact.phone,
              type: "text",
              text: { preview_url: true, body: textToSend },
            }),
          }
        )

        const extId = metaRes.messages?.[0]?.id || `wamid.retry_${Date.now()}`
        await prisma.message.updateMany({
          where: { id: msg.id, conversationId: conversation.id },
          data: {
            status: "SENT",
            sentAt: new Date(),
            externalMessageId: extId,
            metadata: {
              ...(typeof msg.metadata === "object" && msg.metadata ? (msg.metadata as any) : {}),
              retriedAt: new Date().toISOString(),
              retriedBy: member.userId,
              metaError: null,
            },
          },
        })

        return NextResponse.json({ ok: true, messageId: msg.id, status: "SENT" })
      } catch (err: any) {
        const errMsg = err.message || "Meta API retry failed."
        const resolution = resolveMetaError(err)
        await prisma.message.updateMany({
          where: { id: msg.id, conversationId: conversation.id },
          data: {
            status: "FAILED",
            metadata: {
              ...(typeof msg.metadata === "object" && msg.metadata ? (msg.metadata as any) : {}),
              retriedAt: new Date().toISOString(),
              retriedBy: member.userId,
              metaError: errMsg,
            },
          },
        })
        return NextResponse.json({ error: `Retry failed: ${errMsg}`, resolution }, { status: 400 })
      }
    }

    let deliveryQueued = false
    if ("text" in input) {
      const inboundAt = await lastInboundAt(conversation.id)
      const windowExpired = !inboundAt || Date.now() - inboundAt.getTime() > WINDOW_MS
      if (windowExpired)
        return NextResponse.json({
          error: "The 24-hour reply window has closed. Send an approved template to re-engage with this contact.",
          windowClosed: true,
        }, { status: 409 })

      try {
        const result = await sendAndRecord(
          target,
          { type:"text", text:{ preview_url:true, body:input.text } },
          input.text,
          { source: "INBOX" }
        )
        deliveryQueued = !result
      } catch (sendErr: any) {
        // Record the failed message in the thread so the user sees it and can retry
        await prisma.message.create({
          data: {
            conversationId: conversation.id,
            direction: "OUTBOUND",
            senderUserId: member.userId,
            type: "TEXT",
            content: input.text,
            status: "FAILED",
            sentAt: new Date(),
            metadata: {
              source: "INBOX",
              metaError: sendErr.message || "Meta delivery failed",
            },
          },
        })
        throw sendErr
      }
    } else {
      const template = await prisma.template.findFirst({
        where: { id: input.templateId, organizationId, wabaId: phone.wabaId, status: { in: ["APPROVED", "approved"] } },
      })
      if (!template) return NextResponse.json({ error: "Choose an approved template for this WhatsApp number." }, { status: 400 })
      const needed = new Set([...(template.content || "").matchAll(/\{\{(\d+)\}\}/g)].map(match => match[1])).size
      if (input.parameters.length < needed)
        return NextResponse.json({ error:`Fill all ${needed} template variable(s).` }, { status:400 })
      const parameters = input.parameters.slice(0, needed)
      const preview = (template.content || template.name).replace(/\{\{(\d+)\}\}/g, (match, number) => parameters[Number(number) - 1] ?? match)
      try {
        const result = await sendAndRecord(
          target,
          { type:"template", template:await buildTemplateMessage(template, parameters, target, { headerMedia: "headerMedia" in input ? input.headerMedia : undefined }) },
          preview,
          {
            source: "INBOX",
            templateId: template.id,
            templateName: template.name,
            parameters,
          }
        )
        deliveryQueued = !result
      } catch (templateSendErr: any) {
        await prisma.message.create({
          data: {
            conversationId: conversation.id,
            direction: "OUTBOUND",
            senderUserId: member.userId,
            type: "TEMPLATE",
            content: preview,
            status: "FAILED",
            sentAt: new Date(),
            metadata: {
              source: "INBOX",
              templateId: template.id,
              templateName: template.name,
              parameters,
              metaError: templateSendErr.message || "Meta template delivery failed",
            },
          },
        }).catch(() => {})
        throw templateSendErr
      }
    }
    // A person replied, so stop any chatbot flow waiting on this customer.
    await prisma.conversation.updateMany({ where:{ id:conversation.id, organizationId }, data:{ flowState:Prisma.JsonNull,
      ...(conversation.assignedUserId ? {} : { assignedUserId:member.userId }) } })
    return NextResponse.json({ ok:true, status: deliveryQueued ? "queued" : "sent" }, { status: deliveryQueued ? 202 : 201 })
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Message could not be sent."
    return NextResponse.json({
      error: message,
      ...(error instanceof z.ZodError ? {} : { resolution: resolveMetaError(error) })
    }, { status: 400 })
  }
}

// Photo, video, audio or document from the agent: stored locally, uploaded to WhatsApp, then sent by media ID.
async function sendAttachment(request: Request, member: { organizationId: string; userId: string }) {
  const form = await request.formData()
  const file = form.get("file")
  const caption = String(form.get("caption") || "").trim().slice(0, 1024)
  const conversation = await prisma.conversation.findFirst({ where:{ id:String(form.get("conversationId") || ""), organizationId:member.organizationId },
    include:{ contact:true, phoneNumber:{include:{waba:{select:{wabaId:true}}}} } })
  if (!conversation) return NextResponse.json({ error:"Conversation not found." }, { status:404 })

  const activeOrgPhone = await prisma.phoneNumber.findFirst({
    where: { waba: { organizationId: member.organizationId, status: "CONNECTED" }, status: "CONNECTED" },
    include: { waba: { select: { wabaId: true } } },
  })
  const phone = (conversation.phoneNumber && conversation.phoneNumber.status === "CONNECTED")
    ? conversation.phoneNumber
    : (activeOrgPhone || conversation.phoneNumber)

  if (!phone) return NextResponse.json({ error:"File sending is available for WhatsApp chats." }, { status:400 })

  if (!conversation.phoneNumberId && phone.id) {
    await prisma.conversation.updateMany({
      where: { id: conversation.id, organizationId: member.organizationId },
      data: { phoneNumberId: phone.id }
    }).catch(() => {})
  }
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error:"Choose a file to send." }, { status:400 })
  const rule = attachmentRule(file.type)
  if (file.size > rule.maxBytes) return NextResponse.json({ error:`This ${rule.kind} is too large. WhatsApp allows up to ${rule.maxBytes / 1024 / 1024} MB.` }, { status:400 })
  const inboundAt = await lastInboundAt(conversation.id)
  if (!inboundAt || Date.now() - inboundAt.getTime() > WINDOW_MS)
    return NextResponse.json({ error:"The 24-hour reply window has closed, so files can't be sent. Send an approved template first." }, { status:409 })
  const accessToken = await getMetaAccessTokenForWaba(member.organizationId, phone.waba.wabaId)
  if (!accessToken) return NextResponse.json({ error:"Reconnect the Meta Business Portfolio that owns this WhatsApp number before sending." }, { status:409 })
  const bytes = new Uint8Array(await file.arrayBuffer())
  const filename = file.name.replace(/[^\w.\- ()]/g, "_").slice(0, 120) || `file.${rule.kind}`
  const mediaId = await uploadToWhatsApp(bytes, file.type, filename, phone.phoneNumberId, accessToken)
  const mediaUrl = await storeMedia(bytes, file.type)
  const result = await sendAndRecord({ accessToken, metaPhoneNumberId:phone.phoneNumberId, to:conversation.contact.phone,
    conversationId:conversation.id, senderUserId:member.userId },
    { type:rule.kind, [rule.kind]:{ id:mediaId, ...(caption && rule.kind !== "audio" ? { caption } : {}),
      ...(rule.kind === "document" ? { filename } : {}) } },
    caption, { source:"INBOX", mime:file.type, filename }, { mediaUrl })
  await prisma.conversation.updateMany({ where:{ id:conversation.id, organizationId:member.organizationId }, data:{ flowState:Prisma.JsonNull,
    ...(conversation.assignedUserId ? {} : { assignedUserId:member.userId }) } })
  return NextResponse.json({ ok:true, id:result, status: result ? "sent" : "queued" }, { status: result ? 201 : 202 })
}

const patchSchema = z.object({
  conversationId:z.string().min(1),
  status:z.enum(STATUSES).optional(),
  assignedUserId:z.string().min(1).nullable().optional(),
  claim:z.boolean().optional(),
})

export async function PATCH(request: Request) {
  try {
    const member = await getMember()
    if (!member) return NextResponse.json({ error:"Unauthorized" }, { status:401 })
    const { organizationId } = member
    const input = patchSchema.parse(await request.json())
    const conversation = await prisma.conversation.findFirst({ where:{ id:input.conversationId, organizationId } })
    if (!conversation) return NextResponse.json({ error:"Conversation not found." }, { status:404 })
    if (input.claim) {
      if (input.assignedUserId !== member.userId) return NextResponse.json({ error:"You can only claim a conversation for yourself." }, { status:400 })
      const claim = await prisma.$transaction(async tx => {
        const claimed = await tx.conversation.updateMany({
          where: { id: conversation.id, organizationId, assignedUserId: null },
          data: { assignedUserId: member.userId, status: "OPEN" },
        })
        if (claimed.count !== 1) return false
        await tx.conversationAssignment.create({ data: { organizationId, conversationId: conversation.id, fromUserId: null,
          toUserId: member.userId, changedByUserId: member.userId, reason: "CLAIM" } })
        return true
      })
      if (!claim) return NextResponse.json({ error:"Another teammate claimed this conversation. Refresh to see the current owner." }, { status:409 })
      const updated = await prisma.conversation.findFirst({ where:{ id:conversation.id, organizationId } })
      await emitEvent(organizationId, "conversation.assigned", { conversation_id:conversation.id, assigned_user_id:member.userId, by:member.userId })
      return NextResponse.json({ conversation:updated })
    }
    if (input.assignedUserId) {
      const assignee = await prisma.membership.findFirst({ where:{ organizationId, userId:input.assignedUserId, status:"ACTIVE" } })
      if (!assignee) return NextResponse.json({ error:"That person is not a member of this workspace." }, { status:400 })
    }
    const changedAssignment = input.assignedUserId !== undefined && input.assignedUserId !== conversation.assignedUserId
    const updated = await prisma.$transaction(async tx => {
      const result = await tx.conversation.updateMany({ where:{ id:conversation.id, organizationId,
        ...(changedAssignment ? { assignedUserId: conversation.assignedUserId } : {}) }, data:{
        ...(input.status ? { status:input.status } : {}),
        ...(input.assignedUserId !== undefined ? { assignedUserId:input.assignedUserId } : {}),
      } })
      if (result.count !== 1) return false
      if (changedAssignment) await tx.conversationAssignment.create({ data: { organizationId, conversationId: conversation.id,
        fromUserId: conversation.assignedUserId, toUserId: input.assignedUserId!, changedByUserId: member.userId, reason: "MANUAL" } })
      return true
    })
    if (!updated) return NextResponse.json({ error:"Conversation changed while you were updating it. Refresh and try again." }, { status:409 })
    const current = await prisma.conversation.findFirst({ where:{ id:conversation.id, organizationId } })
    if (input.assignedUserId && input.assignedUserId !== conversation.assignedUserId)
      await emitEvent(organizationId, "conversation.assigned", { conversation_id:conversation.id, assigned_user_id:input.assignedUserId, by:member.userId })
    return NextResponse.json({ conversation:current })
  } catch (error) {
    return NextResponse.json({ error:error instanceof Error ? error.message : "Could not update conversation." }, { status:400 })
  }
}
