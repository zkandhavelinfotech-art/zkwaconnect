import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { getAdminSession } from "@/lib/auth/admin"
import { getSession } from "@/lib/auth/session"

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
    const session = await getSession()

    let organizationId = await getOnboardingOrganizationId()
    if (!organizationId && admin) {
      const url = new URL(request.url)
      organizationId = url.searchParams.get("organizationId") || null
    }

    if (!organizationId && !admin && !session) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    }

    const waba = await prisma.waba.findFirst({
      where: {
        OR: [{ id }, { wabaId: id }],
        ...(organizationId ? { organizationId } : {}),
      },
      include: {
        phoneNumbers: true,
      },
    })

    if (!waba) {
      return NextResponse.json({ error: "WhatsApp account not found in workspace." }, { status: 404 })
    }

    // Safety guard: Prevent accidental deletion of an active connected number
    if (waba.status === "CONNECTED" && waba.phoneNumbers.some(p => p.status === "CONNECTED")) {
      const url = new URL(request.url)
      const force = url.searchParams.get("force") === "true"
      if (!force) {
        return NextResponse.json(
          { error: "This WhatsApp account is currently active. Please disconnect it before deleting, or pass force=true." },
          { status: 400 }
        )
      }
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
