import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getSession } from "@/lib/auth/session"
import { requireMember } from "@/lib/auth/member"

export const runtime = "nodejs"

// DELETE /api/whatsapp/accounts/[id]
// Deletes a duplicate, stale, or archived WABA record from the tenant workspace directly within the app.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const requestedOrganizationId = new URL(request.url).searchParams.get("organizationId")
    const session = await getSession()
    if (requestedOrganizationId && session?.user.adminRole !== "SUPER_ADMIN")
      return NextResponse.json({ error: "Only the SaaS Super Admin can manage another workspace's WhatsApp account." }, { status: 403 })
    const organizationId = requestedOrganizationId || (await requireMember({ manager: true })).organizationId
    if (!organizationId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    }

    const waba = await prisma.waba.findFirst({
      where: {
        OR: [{ id }, { wabaId: id }],
        organizationId,
      },
      include: {
        phoneNumbers: true,
      },
    })

    if (!waba) {
      return NextResponse.json({ error: "WhatsApp account not found in workspace." }, { status: 404 })
    }

    // Active WABAs must be migrated, disconnected, or diagnosed. This local
    // cleanup endpoint must never be used as a way to deregister a Meta asset.
    if (waba.status === "CONNECTED" && waba.phoneNumbers.some(p => p.status === "CONNECTED")) {
      return NextResponse.json(
        { error: "This WhatsApp account has an active phone number. Use Migration, Disconnect, or Number Diagnostics instead; active WABAs cannot be removed from this workspace." },
        { status: 409 }
      )
    }

    // Remove phone numbers and WABA from the workspace
    const deleted = await prisma.$transaction(async tx => {
      await tx.phoneNumber.deleteMany({ where: { wabaId: waba.id, waba: { organizationId } } })
      return tx.waba.deleteMany({ where: { id: waba.id, organizationId, status: { not: "CONNECTED" } } })
    })
    if (deleted.count !== 1) return NextResponse.json({ error: "WhatsApp account changed while it was being removed. Refresh and try again." }, { status: 409 })

    return NextResponse.json({
      ok: true,
      success: true,
      message: `Account '${waba.name}' (${waba.wabaId}) deleted from workspace successfully.`,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete account from workspace." },
      { status: err?.status || 500 }
    )
  }
}
