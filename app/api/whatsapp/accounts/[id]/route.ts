import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { getAdminSession } from "@/lib/auth/admin"

export const runtime = "nodejs"

// DELETE /api/whatsapp/accounts/[id]
// Deletes a duplicate, stale, or archived WABA record from the tenant workspace directly within the app.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const admin = await getAdminSession()

    let organizationId = await getOnboardingOrganizationId()
    if (!organizationId && admin) {
      const url = new URL(request.url)
      organizationId = url.searchParams.get("organizationId") || null
    }

    // An authenticated user without an active workspace is not an admin bypass.
    // Every WABA lookup below must retain an explicit tenant boundary.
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
    await prisma.$transaction([
      prisma.phoneNumber.deleteMany({ where: { wabaId: waba.id } }),
      prisma.waba.delete({ where: { id: waba.id } }),
    ])

    return NextResponse.json({
      ok: true,
      success: true,
      message: `Account '${waba.name}' (${waba.wabaId}) deleted from workspace successfully.`,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete account from workspace." },
      { status: 500 }
    )
  }
}
