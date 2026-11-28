import { NextResponse } from "next/server"
import { hasFeature } from "@/lib/billing/limits"
import { lockedError } from "@/lib/billing/plans"
import { consentSettings, DEFAULT_OPT_IN, DEFAULT_OPT_OUT } from "@/lib/inbox/consent"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, MANAGER_ROLES, requireMember } from "@/lib/auth/member"
import {
  getInboxSettings,
  hoursSchema,
  isOpen,
  getNextOpenTime,
  formatBusinessHoursSummary,
  localTime,
  format12Hr,
} from "@/lib/inbox/automation"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { getMetaAccessToken } from "@/lib/onboarding/context"

export async function GET() {
  try {
    const { organizationId, role } = await requireMember()
    const [settings, members, phoneNumbers] = await Promise.all([
      getInboxSettings(organizationId),
      prisma.membership.findMany({
        where: { organizationId, status: "ACTIVE" },
        select: { role: true, user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.phoneNumber.findMany({
        where: { waba: { organizationId }, status: "CONNECTED" },
        select: { id: true, phoneNumberId: true, phoneNumber: true, displayName: true },
      }),
    ])

    const { lastAssignedUserId: _, ...view } = settings
    const consent = await consentSettings(organizationId)
    const openNow = isOpen(settings)
    const nextOpenTime = getNextOpenTime(settings)
    const summary = formatBusinessHoursSummary(settings.hours, settings.timezone)
    const { day, time } = localTime(new Date(), settings.timezone)

    return NextResponse.json({
      settings: {
        ...view,
        optOutEnabled: consent.enabled,
        optOutKeywords: consent.optOutKeywords,
        optInKeywords: consent.optInKeywords,
        optOutMessage: consent.optOutMessage,
        optInMessage: consent.optInMessage,
      },
      openNow,
      nextOpenTime,
      summary,
      currentTime: `${time} (${format12Hr(time)} ${settings.timezone === "Asia/Kolkata" ? "IST" : settings.timezone})`,
      currentDay: day,
      phoneNumbers,
      canEdit: MANAGER_ROLES.includes(role),
      members: members.map(member => ({ ...member.user, role: member.role })),
    })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: errorStatus(error) })
  }
}

const schema = z.object({
  autoAssign: z.enum(["OFF", "ROUND_ROBIN", "LEAST_BUSY"]),
  agentIds: z.array(z.string().min(1)).max(200),
  businessHoursEnabled: z.boolean(),
  timezone: z.string().refine(zone => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone })
      return true
    } catch {
      return false
    }
  }, "Unknown timezone."),
  hours: hoursSchema,
  awayMessage: z.string().trim().max(4096),
  awayCooldownMinutes: z.number().int().min(15).max(10080),
  optOutEnabled: z.boolean().default(true),
  optOutKeywords: z.array(z.string().trim().min(2).max(40)).max(20).default([]),
  optInKeywords: z.array(z.string().trim().min(2).max(40)).max(20).default([]),
  optOutMessage: z.string().trim().max(1024).default(""),
  optInMessage: z.string().trim().max(1024).default(""),
}).superRefine((value, ctx) => {
  for (const [day, slots] of Object.entries(value.hours)) {
    for (const slot of slots) {
      if (slot.open >= slot.close) {
        ctx.addIssue({
          code: "custom",
          path: ["hours", day],
          message: `${day.toUpperCase()}: closing time must be after opening time.`,
        })
      }
    }
  }
  if (value.businessHoursEnabled && !value.awayMessage) {
    ctx.addIssue({ code: "custom", path: ["awayMessage"], message: "Write the away message, or turn business hours off." })
  }
})

export async function PUT(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const input = schema.parse(await request.json())

    // Check billing features gracefully
    const hasAutoFeature = await hasFeature(organizationId, "inboxAutomation").catch(() => true)
    if (input.autoAssign !== "OFF" && !hasAutoFeature) {
      throw await lockedError("inboxAutomation")
    }

    const valid = await prisma.membership.findMany({
      where: { organizationId, status: "ACTIVE", userId: { in: input.agentIds } },
      select: { userId: true },
    })

    const data = {
      ...input,
      agentIds: valid.map(member => member.userId),
      hours: input.hours as Prisma.InputJsonValue,
      optOutKeywords: input.optOutKeywords.length ? input.optOutKeywords : DEFAULT_OPT_OUT,
      optInKeywords: input.optInKeywords.length ? input.optInKeywords : DEFAULT_OPT_IN,
    }

    await prisma.inboxSettings.upsert({
      where: { organizationId },
      update: data,
      create: { organizationId, ...data },
    })

    return NextResponse.json({ ok: true, message: "Operational hours & out-of-office rules saved successfully." })
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Failed"
    return NextResponse.json({ error: message }, { status: errorStatus(error) })
  }
}

// POST: Send test Out-of-Office message to WhatsApp number
export async function POST(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const body = await request.json()
    const { action, toPhone, testMessage } = body

    if (action === "test_away_message") {
      const cleanPhone = String(toPhone || "").replace(/[^0-9]/g, "")
      if (!cleanPhone || cleanPhone.length < 10) {
        return NextResponse.json({ error: "Please provide a valid recipient WhatsApp phone number." }, { status: 400 })
      }

      const phone = await prisma.phoneNumber.findFirst({
        where: { waba: { organizationId }, status: "CONNECTED" },
      })
      if (!phone) {
        return NextResponse.json({ error: "No connected WhatsApp phone number found in this workspace." }, { status: 400 })
      }

      const settings = await getInboxSettings(organizationId)
      const nextOpen = getNextOpenTime(settings)
      const tzLabel = settings.timezone === "Asia/Kolkata" ? "IST" : settings.timezone

      const messageToSend = (testMessage || settings.awayMessage)
        .replace(/\{\{\s*name\s*\}\}/gi, "Tester")
        .replace(/\{\{\s*next_open_time\s*\}\}/gi, nextOpen)
        .replace(/\{\{\s*timezone\s*\}\}/gi, tzLabel)

      const accessToken = await getMetaAccessToken(organizationId)
      if (!accessToken) {
        return NextResponse.json({ error: "No connected Meta Cloud API token found." }, { status: 400 })
      }

      // Upsert contact & conversation for test record
      const contact = await prisma.contact.upsert({
        where: { organizationId_phone: { organizationId, phone: cleanPhone } },
        create: { organizationId, phone: cleanPhone, name: "Test User", source: "TEST" },
        update: {},
      })

      let conversation = await prisma.conversation.findFirst({
        where: { organizationId, contactId: contact.id, phoneNumberId: phone.id },
      })
      if (!conversation) {
        conversation = await prisma.conversation.create({
          data: { organizationId, contactId: contact.id, phoneNumberId: phone.id, status: "OPEN" },
        })
      }

      await sendAndRecord(
        {
          accessToken,
          metaPhoneNumberId: phone.phoneNumberId,
          to: cleanPhone,
          conversationId: conversation.id,
        },
        { type: "text", text: { preview_url: false, body: messageToSend } },
        messageToSend,
        { source: "TEST_AWAY_MESSAGE", isTest: true }
      )

      return NextResponse.json({
        ok: true,
        message: `Test Out-of-Office message dispatched to +${cleanPhone}.`,
        preview: messageToSend,
      })
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to dispatch test message" },
      { status: errorStatus(error) }
    )
  }
}
