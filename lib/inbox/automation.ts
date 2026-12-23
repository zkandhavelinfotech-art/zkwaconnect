import { z } from "zod"
import { hasFeature } from "@/lib/billing/limits"
import { emitEvent } from "@/lib/developer/webhooks"
import { prisma } from "@/lib/db/prisma"
import { sendAndRecord } from "@/lib/whatsapp/send"

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const
export type Day = typeof DAYS[number]

export const DAY_NAMES: Record<Day, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
}

const slotSchema = z.object({
  open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/),
})
export const hoursSchema = z.record(z.enum(DAYS), z.array(slotSchema).max(3))
export type Hours = z.infer<typeof hoursSchema>

// Default: Mon–Sat 9:00 AM – 7:00 PM IST (09:00–19:00), Sunday Closed
export const DEFAULT_HOURS: Hours = Object.fromEntries(
  DAYS.map(day => [day, day === "sun" ? [] : [{ open: "09:00", close: "19:00" }]])
) as Hours

export const DEFAULT_AWAY =
  "Hello {{name}}! 🙏 Thank you for reaching out to us. We are currently away (Business Hours: Mon–Sat 9:00 AM – 7:00 PM IST). Your inquiry has been queued for our morning shift, and our team will get back to you first thing at {{next_open_time}}."

export type InboxSettingsView = {
  autoAssign: "OFF" | "ROUND_ROBIN" | "LEAST_BUSY"
  agentIds: string[]
  businessHoursEnabled: boolean
  timezone: string
  hours: Hours
  awayMessage: string
  awayCooldownMinutes: number
}

export async function getInboxSettings(organizationId: string): Promise<InboxSettingsView & { lastAssignedUserId: string | null }> {
  const row = await prisma.inboxSettings.findUnique({ where: { organizationId } })
  const hours = hoursSchema.safeParse(row?.hours)
  return {
    autoAssign: (["OFF", "ROUND_ROBIN", "LEAST_BUSY"].includes(row?.autoAssign || "") ? row!.autoAssign : "OFF") as InboxSettingsView["autoAssign"],
    agentIds: Array.isArray(row?.agentIds) ? row!.agentIds.filter((id): id is string => typeof id === "string") : [],
    businessHoursEnabled: row?.businessHoursEnabled ?? true,
    timezone: row?.timezone || "Asia/Kolkata",
    hours: hours.success ? hours.data : DEFAULT_HOURS,
    awayMessage: row?.awayMessage ?? DEFAULT_AWAY,
    awayCooldownMinutes: row?.awayCooldownMinutes ?? 240,
    lastAssignedUserId: row?.lastAssignedUserId ?? null,
  }
}

// Convert "19:00" to "7:00 PM"
export function format12Hr(time24: string): string {
  const [hStr, mStr] = time24.split(":")
  const h = parseInt(hStr, 10)
  const m = mStr || "00"
  if (isNaN(h)) return time24
  const period = h >= 12 ? "PM" : "AM"
  const formattedHour = h % 12 === 0 ? 12 : h % 12
  return `${formattedHour}:${m} ${period}`
}

// Weekday + "HH:MM" for `at` in the given IANA timezone.
export function localTime(at: Date, timezone: string) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(at)
        .map(part => [part.type, part.value])
    )
    return {
      day: String(parts.weekday).toLowerCase().slice(0, 3) as Day,
      time: `${parts.hour}:${parts.minute}`,
    }
  } catch {
    // Fallback to UTC
    const days: Day[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
    const day = days[at.getUTCDay()]
    const time = `${String(at.getUTCHours()).padStart(2, "0")}:${String(at.getUTCMinutes()).padStart(2, "0")}`
    return { day, time }
  }
}

export function isOpen(settings: Pick<InboxSettingsView, "businessHoursEnabled" | "timezone" | "hours">, at = new Date()): boolean {
  if (!settings.businessHoursEnabled) return true
  const { day, time } = localTime(at, settings.timezone)
  return (settings.hours[day] || []).some(slot => slot.open <= time && time < slot.close)
}

// Calculates the next time business will open from `at`
export function getNextOpenTime(
  settings: Pick<InboxSettingsView, "businessHoursEnabled" | "timezone" | "hours">,
  at = new Date()
): string {
  if (!settings.businessHoursEnabled) return "Now (Open 24/7)"
  const { day: currentDay, time: currentTime } = localTime(at, settings.timezone)
  const dayIndex = DAYS.indexOf(currentDay)

  // 1. Check if there is a later slot today
  const todaySlots = settings.hours[currentDay] || []
  for (const slot of todaySlots) {
    if (slot.open > currentTime) {
      return `Today at ${format12Hr(slot.open)}`
    }
  }

  // 2. Scan the next 7 days in order
  for (let offset = 1; offset <= 7; offset++) {
    const nextDay = DAYS[(dayIndex + offset) % 7]
    const slots = settings.hours[nextDay] || []
    if (slots.length > 0) {
      const firstSlot = slots[0]
      const label = offset === 1 ? "Tomorrow" : DAY_NAMES[nextDay]
      return `${label} at ${format12Hr(firstSlot.open)}`
    }
  }

  return "Tomorrow at 9:00 AM"
}

// Summary description for UI / tooltips
export function formatBusinessHoursSummary(hours: Hours, timezone = "Asia/Kolkata"): string {
  const tzLabel = timezone === "Asia/Kolkata" ? "IST" : timezone
  const monSatSame = DAYS.slice(0, 6).every(day => {
    const s1 = hours[day] || []
    const s0 = hours["mon"] || []
    return JSON.stringify(s1) === JSON.stringify(s0)
  })

  if (monSatSame && (hours["mon"] || []).length > 0) {
    const s = hours["mon"]?.[0]
    if (s) {
      const sunClosed = (hours["sun"] || []).length === 0
      return `Mon–Sat ${format12Hr(s.open)} – ${format12Hr(s.close)} ${tzLabel}${sunClosed ? " (Sun: Closed)" : ""}`
    }
  }

  return `Custom operational schedule (${tzLabel})`
}

// Assign an unassigned conversation to the next agent (round robin) or the agent with the fewest open chats.
export async function autoAssignConversation(organizationId: string, conversationId: string) {
  const settings = await getInboxSettings(organizationId)
  if (settings.autoAssign === "OFF") return null

  // Gracefully check feature
  const enabled = await hasFeature(organizationId, "inboxAutomation").catch(() => true)
  if (!enabled) return null

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, organizationId },
    select: { assignedUserId: true },
  })
  if (!conversation || conversation.assignedUserId) return null

  const members = await prisma.membership.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      ...(settings.agentIds.length ? { userId: { in: settings.agentIds } } : {}),
    },
    select: { userId: true },
    orderBy: { createdAt: "asc" },
  })
  const candidates = members.map(member => member.userId)
  if (!candidates.length) return null

  let chosen: string
  if (settings.autoAssign === "ROUND_ROBIN") {
    const previous = settings.lastAssignedUserId ? candidates.indexOf(settings.lastAssignedUserId) : -1
    chosen = candidates[(previous + 1) % candidates.length]
  } else {
    const load = await prisma.conversation.groupBy({
      by: ["assignedUserId"],
      where: {
        organizationId,
        status: { in: ["OPEN", "PENDING"] },
        assignedUserId: { in: candidates },
      },
      _count: { _all: true },
    })
    const count = (id: string) => load.find(row => row.assignedUserId === id)?._count._all || 0
    chosen = candidates.reduce((best, id) => (count(id) < count(best) ? id : best), candidates[0])
  }

  // Only assign if still unassigned (another message may have raced us).
  const updated = await prisma.$transaction(async tx => {
    const claimed = await tx.conversation.updateMany({
      where: { id: conversationId, organizationId, assignedUserId: null },
      data: { assignedUserId: chosen },
    })
    if (!claimed.count) return false
    await tx.conversationAssignment.create({ data: {
      organizationId, conversationId, fromUserId: null, toUserId: chosen, changedByUserId: null, reason: "AUTO",
    } })
    return true
  })
  if (!updated) return null

  await prisma.inboxSettings.upsert({
    where: { organizationId },
    update: { lastAssignedUserId: chosen },
    create: { organizationId, lastAssignedUserId: chosen },
  })
  await emitEvent(organizationId, "conversation.assigned", {
    conversation_id: conversationId,
    assigned_user_id: chosen,
    by: "auto",
  })
  return chosen
}

// Outside business hours, reply once (per cooldown) with the away message and queue the chat for the morning shift.
export async function sendAwayMessageIfClosed(input: {
  organizationId: string
  conversationId: string
  to: string
  metaPhoneNumberId: string
  getAccessToken: () => Promise<string>
  at?: Date
  contactName?: string | null
  contactId?: string
}): Promise<boolean> {
  const settings = await getInboxSettings(input.organizationId)
  const rawMessage = settings.awayMessage.trim()
  const at = input.at || new Date()

  // If business hours are disabled or currently open, do not send OOO message
  if (!settings.businessHoursEnabled || !rawMessage || isOpen(settings, at)) {
    return false
  }

  // Check cooldown to avoid spamming the customer
  const cutoff = new Date(at.getTime() - settings.awayCooldownMinutes * 60_000)
  const claimed = await prisma.conversation.updateMany({
    where: {
      id: input.conversationId,
      OR: [{ awayMessageAt: null }, { awayMessageAt: { lt: cutoff } }],
    },
    data: {
      awayMessageAt: at,
    },
  })
  if (!claimed.count) {
    return false
  }

  // Format dynamic placeholders
  const nextOpen = getNextOpenTime(settings, at)
  const tzLabel = settings.timezone === "Asia/Kolkata" ? "IST" : settings.timezone
  const personalizedMessage = rawMessage
    .replace(/\{\{\s*name\s*\}\}/gi, input.contactName || "there")
    .replace(/\{\{\s*next_open_time\s*\}\}/gi, nextOpen)
    .replace(/\{\{\s*timezone\s*\}\}/gi, tzLabel)

  // 1. Dispatch Out-Of-Office WhatsApp Message
  try {
    const accessToken = await input.getAccessToken()
    await sendAndRecord(
      {
        accessToken,
        metaPhoneNumberId: input.metaPhoneNumberId,
        to: input.to,
        conversationId: input.conversationId,
      },
      { type: "text", text: { preview_url: false, body: personalizedMessage } },
      personalizedMessage,
      {
        source: "AWAY_MESSAGE",
        outOfOffice: true,
        queuedForMorningShift: true,
        businessHours: settings.hours,
      }
    )
  } catch (sendErr) {
    console.error("[OUT_OF_OFFICE_SEND_ERROR]", sendErr)
  }

  // 2. Queue for Morning Shift: Tag contact with "After Hours"
  if (input.contactId) {
    try {
      const contact = await prisma.contact.findUnique({
        where: { id: input.contactId },
        select: { tags: true },
      })
      const existingTags = Array.isArray(contact?.tags)
        ? (contact!.tags as string[]).filter((t): t is string => typeof t === "string")
        : []
      if (!existingTags.includes("After Hours")) {
        await prisma.contact.update({
          where: { id: input.contactId },
          data: { tags: [...existingTags, "After Hours"] },
        })
      }
    } catch (tagErr) {
      console.warn("[OUT_OF_OFFICE_TAG_WARN]", tagErr)
    }
  }

  // 3. Create an internal alert notification so morning shift agents see all queued chats
  try {
    await prisma.notification.create({
      data: {
        organizationId: input.organizationId,
        type: "AFTER_HOURS_CHAT",
        title: "🌙 Inbound Chat Queued (After Hours)",
        message: `Inbound chat from ${input.contactName || input.to} received outside business hours. Sent automated OOO reply and queued for morning shift.`,
        metadata: {
          conversationId: input.conversationId,
          phone: input.to,
          queuedAt: at.toISOString(),
          nextOpenTime: nextOpen,
        },
      },
    })
  } catch {}

  // 4. Emit developer webhook event
  await emitEvent(input.organizationId, "inbox.after_hours_received", {
    conversation_id: input.conversationId,
    phone: input.to,
    contact_name: input.contactName || null,
    next_open_time: nextOpen,
  }).catch(() => null)

  return true
}
