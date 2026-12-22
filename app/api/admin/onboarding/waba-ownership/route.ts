import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getAdminSession } from "@/lib/auth/admin"

export const runtime = "nodejs"

async function superAdmin() {
  const user = await getAdminSession()
  return user?.adminRole === "SUPER_ADMIN" ? user : null
}

export async function GET() {
  const user = await superAdmin()
  if (!user) return NextResponse.json({ error: "Super Admin access required." }, { status: 403 })
  const [wabas, organizations] = await Promise.all([
    prisma.waba.findMany({ include: { organization: { select: { id: true, name: true } }, phoneNumbers: { select: { id: true, phoneNumber: true, status: true, verificationStatus: true } } }, orderBy: { updatedAt: "desc" } }),
    prisma.organization.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  return NextResponse.json({ wabas, organizations })
}

const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("disable"), wabaId: z.string().min(5).max(30) }),
  z.object({ action: z.literal("assign"), wabaId: z.string().min(5).max(30), organizationId: z.string().min(1) }),
  z.object({ action: z.literal("move_phone"), phoneNumberId: z.string().regex(/^\d{5,30}$/), targetWabaId: z.string().min(5).max(30) }),
])

export async function POST(request: Request) {
  const user = await superAdmin()
  if (!user) return NextResponse.json({ error: "Super Admin access required." }, { status: 403 })
  const input = inputSchema.safeParse(await request.json().catch(() => null))
  if (!input.success) return NextResponse.json({ error: "Choose a valid WhatsApp account and action." }, { status: 400 })
  if (input.data.action === "move_phone") {
    const [phone, targetWaba] = await Promise.all([
      prisma.phoneNumber.findUnique({ where: { phoneNumberId: input.data.phoneNumberId }, include: { waba: { include: { organization: { select: { name: true } } } } } }),
      prisma.waba.findUnique({ where: { wabaId: input.data.targetWabaId }, include: { organization: { select: { name: true } } } }),
    ])
    if (!phone || !targetWaba) return NextResponse.json({ error: "Phone number or destination WABA was not found." }, { status: 404 })
    if (phone.wabaId === targetWaba.id) return NextResponse.json({ error: "That phone number is already assigned to this WABA." }, { status: 409 })
    await prisma.$transaction(async tx => {
      await tx.phoneNumber.update({ where: { id: phone.id }, data: { wabaId: targetWaba.id, status: "DISCONNECTED", callingEnabled: false } })
      await tx.auditLog.create({ data: { organizationId: targetWaba.organizationId, userId: user.id, actorType: "ADMIN", action: "PHONE_ASSIGNED_BY_SUPER_ADMIN", resource: "phone_number", resourceId: phone.id,
        metadata: { phoneNumberId: phone.phoneNumberId, phoneNumber: phone.phoneNumber, fromOrganizationName: phone.waba.organization.name, toOrganizationName: targetWaba.organization.name, targetWabaId: targetWaba.wabaId } } })
    })
    return NextResponse.json({ ok: true, message: `${phone.phoneNumber} is assigned to ${targetWaba.organization.name}. Complete verification or registration there before enabling messaging.` })
  }
  const waba = await prisma.waba.findUnique({ where: { wabaId: input.data.wabaId }, include: { organization: { select: { id: true, name: true } }, phoneNumbers: true } })
  if (!waba) return NextResponse.json({ error: "WhatsApp account not found." }, { status: 404 })

  if (input.data.action === "disable") {
    await prisma.$transaction(async tx => {
      await tx.waba.update({ where: { id: waba.id }, data: { status: "DISCONNECTED" } })
      await tx.phoneNumber.updateMany({ where: { wabaId: waba.id, status: "CONNECTED" }, data: { status: "DISCONNECTED", callingEnabled: false } })
      await tx.auditLog.create({ data: { organizationId: waba.organizationId, userId: user.id, actorType: "ADMIN", action: "WABA_DISABLED_BY_SUPER_ADMIN", resource: "waba", resourceId: waba.id, metadata: { wabaId: waba.wabaId } } })
    })
    return NextResponse.json({ ok: true, message: `${waba.name} disabled for ${waba.organization.name}.` })
  }

  const target = await prisma.organization.findUnique({ where: { id: input.data.organizationId }, select: { id: true, name: true } })
  if (!target) return NextResponse.json({ error: "Target workspace not found." }, { status: 404 })
  await prisma.$transaction(async tx => {
    const otherActive = await tx.waba.findMany({ where: { organizationId: target.id, status: "CONNECTED", id: { not: waba.id } }, select: { id: true } })
    if (otherActive.length) {
      const ids = otherActive.map(item => item.id)
      await tx.waba.updateMany({ where: { id: { in: ids } }, data: { status: "DISCONNECTED" } })
      await tx.phoneNumber.updateMany({ where: { wabaId: { in: ids }, status: "CONNECTED" }, data: { status: "DISCONNECTED", callingEnabled: false } })
    }
    await tx.waba.update({ where: { id: waba.id }, data: { organizationId: target.id, status: "CONNECTED" } })
    await tx.phoneNumber.updateMany({ where: { wabaId: waba.id }, data: { status: "DISCONNECTED", callingEnabled: false } })
    await tx.phoneNumber.updateMany({ where: { wabaId: waba.id, verificationStatus: "VERIFIED" }, data: { status: "CONNECTED" } })
    await tx.auditLog.create({ data: { organizationId: target.id, userId: user.id, actorType: "ADMIN", action: "WABA_ASSIGNED_BY_SUPER_ADMIN", resource: "waba", resourceId: waba.id,
      metadata: { wabaId: waba.wabaId, fromOrganizationId: waba.organizationId, fromOrganizationName: waba.organization.name, toOrganizationName: target.name } } })
  })
  return NextResponse.json({ ok: true, message: `${waba.name} is now assigned to ${target.name}. Its previous workspace is disconnected.` })
}
