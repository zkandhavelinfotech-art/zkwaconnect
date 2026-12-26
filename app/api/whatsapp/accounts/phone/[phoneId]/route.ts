import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getSession } from "@/lib/auth/session"
import { requireMember } from "@/lib/auth/member"

export const runtime = "nodejs"

// DELETE /api/whatsapp/accounts/phone/[phoneId]
// Deletes a duplicate or stale phone number from the workspace directly in-app.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ phoneId: string }> }
) {
  try {
    const { phoneId } = await params
    const session = await getSession()
    const requestedOrganizationId = new URL(request.url).searchParams.get("organizationId")
    if (requestedOrganizationId && session?.user.adminRole !== "SUPER_ADMIN")
      return NextResponse.json({ error: "Only the SaaS Super Admin can manage another workspace's phone number." }, { status: 403 })
    const organizationId = requestedOrganizationId || (await requireMember({ manager: true })).organizationId

    const phone = await prisma.phoneNumber.findFirst({
      where: {
        OR: [{ id: phoneId }, { phoneNumberId: phoneId }],
        waba: { organizationId },
      },
      include: {
        waba: true,
      },
    })

    if (!phone) {
      return NextResponse.json({ error: "Phone number not found in workspace." }, { status: 404 })
    }

    if (phone.status === "CONNECTED") {
      return NextResponse.json(
        {
          error: "This is an active WhatsApp channel. Use Migration, Disconnect, or Number Diagnostics instead; active numbers cannot be removed from this workspace.",
        },
        { status: 409 }
      )
    }

    // Delete phone number from database
    const deleted = await prisma.phoneNumber.deleteMany({ where: { id: phone.id, waba: { organizationId }, status: { not: "CONNECTED" } } })
    if (deleted.count !== 1) return NextResponse.json({ error: "Phone number changed while it was being removed. Refresh and try again." }, { status: 409 })

    return NextResponse.json({
      ok: true,
      success: true,
      message: `Phone number ${phone.phoneNumber} (${phone.displayName || "Standard"}) deleted from workspace successfully.`,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete phone number." },
      { status: err?.status || 500 }
    )
  }
}
