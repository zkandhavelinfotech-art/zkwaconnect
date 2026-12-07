import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { requireMember } from "@/lib/auth/member"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken, getMetaAccessTokenForWaba } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"

export const runtime = "nodejs"

type StoredGroup = { groupId?: string; requestId: string; subject: string; inviteLink?: string; phoneNumberId: string; status: "CREATING" | "ACTIVE" | "FAILED"; error?: string; createdAt: string }
const storageKey = (organizationId: string) => `whatsapp_groups_${organizationId}`

async function storedGroups(organizationId: string): Promise<StoredGroup[]> {
  const row = await prisma.platformSetting.findUnique({ where: { key: storageKey(organizationId) }, select: { value: true } })
  return Array.isArray(row?.value) ? row.value as unknown as StoredGroup[] : []
}

async function selectedPhone(organizationId: string, id: string | null) {
  const phone = await prisma.phoneNumber.findFirst({ where: { ...(id ? { id } : {}), status: "CONNECTED", waba: { organizationId, status: "CONNECTED" } }, include: { waba: true }, orderBy: { createdAt: "asc" } })
  if (!phone) throw new Error("Connect a WhatsApp Cloud API number before managing groups.")
  return phone
}

async function tokenFor(organizationId: string, wabaId: string) {
  const token = (await getMetaAccessToken(organizationId)) || (await getMetaAccessTokenForWaba(organizationId, wabaId))
  if (!token) throw new Error("Reconnect Meta before managing WhatsApp groups.")
  return token
}

export async function GET(request: NextRequest) {
  try {
    const { organizationId } = await requireMember()
    const phone = await selectedPhone(organizationId, request.nextUrl.searchParams.get("phoneNumberId"))
    const token = await tokenFor(organizationId, phone.waba.wabaId)
    const result = await metaGraph<{ data?: { groups?: Array<{ id: string; subject?: string; created_at?: string }> }; groups?: Array<{ id: string; subject?: string; created_at?: string }> }>(
      `${phone.phoneNumberId}/groups?limit=100`, token)
    const remote = result.data?.groups || result.groups || []
    const cached = (await storedGroups(organizationId)).filter(group => group.phoneNumberId === phone.id)
    const groups = remote.map(group => ({
      ...group,
      ...cached.find(item => item.groupId === group.id),
      groupId: group.id,
      status: "ACTIVE" as const,
    }))
    return NextResponse.json({ groups, pending: cached.filter(item => item.status === "CREATING"), phone: { id: phone.id, number: phone.phoneNumber, displayName: phone.displayName } })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load WhatsApp groups." }, { status: 400 })
  }
}

const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), phoneNumberId: z.string().min(1), subject: z.string().trim().min(1).max(128), description: z.string().trim().max(2048).optional(), joinApprovalMode: z.enum(["approval_required", "auto_approve"]).default("approval_required") }),
  z.object({ action: z.literal("send"), phoneNumberId: z.string().min(1), groupId: z.string().min(1), text: z.string().trim().min(1).max(4096) }),
])

export async function POST(request: NextRequest) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const input = inputSchema.parse(await request.json())
    const phone = await selectedPhone(organizationId, input.phoneNumberId)
    const token = await tokenFor(organizationId, phone.waba.wabaId)

    if (input.action === "create") {
      const result = await metaGraph<{ request_id: string }>(`${phone.phoneNumberId}/groups`, token, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", subject: input.subject, description: input.description || undefined, join_approval_mode: input.joinApprovalMode }),
      })
      const previous = await storedGroups(organizationId)
      await prisma.platformSetting.upsert({ where: { key: storageKey(organizationId) }, create: { key: storageKey(organizationId), value: [{
        requestId: result.request_id, subject: input.subject, phoneNumberId: phone.id, status: "CREATING", createdAt: new Date().toISOString(),
      }] }, update: { value: [...previous.filter(group => group.requestId !== result.request_id), {
        requestId: result.request_id, subject: input.subject, phoneNumberId: phone.id, status: "CREATING", createdAt: new Date().toISOString(),
      }] } })
      return NextResponse.json({ ok: true, requestId: result.request_id, message: "Meta is creating the group. Its invite link will appear here when the group webhook arrives." }, { status: 202 })
    }

    const cached = (await storedGroups(organizationId)).some(group => group.phoneNumberId === phone.id && group.groupId === input.groupId && group.status === "ACTIVE")
    const remote = await metaGraph<{ data?: { groups?: Array<{ id: string }> }; groups?: Array<{ id: string }> }>(`${phone.phoneNumberId}/groups?limit=100`, token)
    const known = cached || (remote.data?.groups || remote.groups || []).some(group => group.id === input.groupId)
    if (!known) return NextResponse.json({ error: "Choose a group connected to this WhatsApp number." }, { status: 404 })
    const result = await metaGraph<{ messages?: { id: string }[] }>(`${phone.phoneNumberId}/messages`, token, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "group", to: input.groupId, type: "text", text: { body: input.text } }),
    })
    return NextResponse.json({ ok: true, messageId: result.messages?.[0]?.id || null }, { status: 201 })
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "WhatsApp group action failed."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
