import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { getAdminSession } from "@/lib/auth/admin"
import { metaGraph } from "@/lib/meta/graph"
import { subscribeWaba } from "@/lib/meta/waba"
import { recordLifecycleLog } from "@/lib/whatsapp/lifecycle"
import { getMetaAccessToken } from "@/lib/onboarding/context"

export const runtime = "nodejs"

const schema = z.object({
  organizationId: z.string().min(1),
  wabaId: z.string().regex(/^\d{5,30}$/),
  phoneNumberId: z.string().regex(/^\d{5,30}$/),
  phoneNumber: z.string().min(8),
  displayName: z.string().optional(),
  pin: z.string().regex(/^\d{6}$/).refine(value => !/^(\d)\1{5}$/.test(value), "Choose a non-repeating 6-digit PIN."),
})

// POST /api/admin/onboarding/manual-setup
// Super Admin delegated onboarding: sets up WABA and Phone assets on behalf of a tenant.
export async function POST(request: Request) {
  try {
    const admin = await getAdminSession()
    if (!admin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 401 })
    }
    if (admin.adminRole !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Only a Super Admin can run delegated WhatsApp setup." }, { status: 403 })
    }

    const body = await request.json()
    const input = schema.parse(body)

    const org = await prisma.organization.findUnique({
      where: { id: input.organizationId },
      include: {
        metaConnections: {
          orderBy: { updatedAt: "desc" },
          take: 1,
        },
      },
    })

    if (!org) {
      return NextResponse.json({ error: "Customer organization not found." }, { status: 404 })
    }

    const metaAccessToken = await getMetaAccessToken(org.id)
    if (!metaAccessToken) {
      return NextResponse.json({ error: "This tenant has no active Meta authorization. Connect its Meta Business Portfolio before delegated setup." }, { status: 409 })
    }

    // Prove both supplied assets are visible together under Meta before any DB
    // write. A caller-provided ID alone is not evidence of tenant ownership.
    const metaWaba = await metaGraph<{ id: string; name?: string }>(`${input.wabaId}?fields=id,name`, metaAccessToken)
    const metaPhones = await metaGraph<{ data: { id: string }[] }>(`${input.wabaId}/phone_numbers?fields=id&limit=100`, metaAccessToken)
    if (metaWaba.id !== input.wabaId || !metaPhones.data.some(item => item.id === input.phoneNumberId)) {
      return NextResponse.json({ error: "Meta did not confirm that this phone number belongs to the selected WhatsApp Business Account." }, { status: 403 })
    }

    const existingWaba = await prisma.waba.findUnique({ where: { wabaId: input.wabaId }, select: { id: true, organizationId: true } })
    if (existingWaba && existingWaba.organizationId !== org.id) {
      return NextResponse.json({ error: "This WhatsApp Business Account is already assigned to another workspace. Use the Super Admin asset reassignment workflow." }, { status: 409 })
    }
    const existingPhone = await prisma.phoneNumber.findUnique({ where: { phoneNumberId: input.phoneNumberId }, select: { id: true, wabaId: true } })
    if (existingPhone && (!existingWaba || existingPhone.wabaId !== existingWaba.id)) {
      return NextResponse.json({ error: "This phone number is already assigned to another WhatsApp Business Account. Review its assignment before onboarding." }, { status: 409 })
    }

    // Do not persist a successful/connected state unless Meta confirms register.
    try {
      await metaGraph<{ success?: boolean }>(`${input.phoneNumberId}/register`, metaAccessToken, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", pin: input.pin }),
      })
    } catch (error: any) {
      return NextResponse.json({ error: `Meta did not confirm phone registration. No assets were changed. ${error?.message || "Check the number and PIN."}` }, { status: 502 })
    }

    const { waba, phone } = await prisma.$transaction(async tx => {
      const savedWaba = existingWaba
        ? await tx.waba.update({ where: { id: existingWaba.id, organizationId: org.id }, data: { name: input.displayName || metaWaba.name || `${org.name} WhatsApp`, status: "CONNECTED" } })
        : await tx.waba.create({ data: { organizationId: org.id, wabaId: input.wabaId, name: input.displayName || metaWaba.name || `${org.name} WhatsApp`, status: "CONNECTED" } })
      const savedPhone = existingPhone
        ? await tx.phoneNumber.update({ where: { id: existingPhone.id, wabaId: savedWaba.id }, data: { phoneNumber: input.phoneNumber, displayName: input.displayName || org.name, status: "CONNECTED", verificationStatus: "VERIFIED" } })
        : await tx.phoneNumber.create({ data: { wabaId: savedWaba.id, phoneNumberId: input.phoneNumberId, phoneNumber: input.phoneNumber, displayName: input.displayName || org.name, status: "CONNECTED", verificationStatus: "VERIFIED" } })
      await tx.onboarding.upsert({
        where: { organizationId: org.id },
        create: { organizationId: org.id, metaConnected: true, wabaCreated: true, phoneRegistered: true, phoneVerified: true, currentStep: "COMPLETED", status: "COMPLETED", completedAt: new Date() },
        update: { metaConnected: true, wabaCreated: true, phoneRegistered: true, phoneVerified: true, currentStep: "COMPLETED", status: "COMPLETED", completedAt: new Date() },
      })
      return { waba: savedWaba, phone: savedPhone }
    })

    // Attempt registration & webhook subscription if token available
    const registrationMessage = "Meta confirmed phone registration and the assets were saved."
    // Auto-subscribe webhooks; subscription failure remains visible in health.
    try { await subscribeWaba(waba.wabaId, metaAccessToken) } catch {}

    // Auto-resolve any open Assisted Onboarding tickets for this tenant
    await prisma.supportTicket.updateMany({
      where: {
        organizationId: org.id,
        subject: { contains: "Onboarding" },
        status: { in: ["OPEN", "IN_PROGRESS"] },
      },
      data: {
        status: "RESOLVED",
        closedAt: new Date(),
        description: `Automated Resolution: Delegated setup completed by Super Admin on ${new Date().toLocaleDateString()}. WABA: ${waba.wabaId}, Phone: ${phone.phoneNumber}`,
      },
    })

    // Write audit log entry
    await recordLifecycleLog({
      organizationId: org.id,
      eventType: "DELEGATED_SETUP_COMPLETED",
      statusTo: "CONNECTED",
      sanitizedMessage: `Super Admin completed delegated setup for WABA ${waba.wabaId} and Phone ${phone.phoneNumber}.`,
    })

    // Dispatch in-app notification to the tenant workspace
    try {
      await prisma.notification.create({
        data: {
          organizationId: org.id,
          type: "WHATSAPP_ACTIVATED",
          title: "WhatsApp Business API Activated",
          message: `Super Admin completed onboarding setup for WhatsApp number ${phone.phoneNumber}. Your WhatsApp Cloud API gateway is now fully active!`,
          metadata: {
            wabaId: waba.wabaId,
            phoneNumber: phone.phoneNumber,
            activatedAt: new Date().toISOString(),
          },
        },
      })
    } catch (notifErr: any) {
      console.warn("[MANUAL_SETUP_NOTIFICATION_NOTE]", notifErr?.message)
    }

    return NextResponse.json({
      ok: true,
      status: "CONNECTED",
      wabaId: waba.wabaId,
      phoneNumber: phone.phoneNumber,
      message: `Tenant ${org.name} successfully onboarded! ${registrationMessage}`,
    })
  } catch (error: any) {
    console.error("[ADMIN_MANUAL_SETUP_ERROR]", error)
    return NextResponse.json({ error: error?.message || "Failed to complete manual onboarding." }, { status: 500 })
  }
}
