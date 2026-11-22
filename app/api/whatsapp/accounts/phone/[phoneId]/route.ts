import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { getAdminSession } from "@/lib/auth/admin"
import { getSession } from "@/lib/auth/session"

export const runtime = "nodejs"

// DELETE /api/whatsapp/accounts/phone/[phoneId]
// Deletes a duplicate or stale phone number from the workspace directly in-app.
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ phoneId: string }> }
) {
  try {
    const { phoneId } = await params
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

    const phone = await prisma.phoneNumber.findFirst({
      where: {
        OR: [{ id: phoneId }, { phoneNumberId: phoneId }],
        ...(organizationId ? { waba: { organizationId } } : {}),
      },
      include: {
        waba: true,
      },
    })

    if (!phone) {
      return NextResponse.json({ error: "Phone number not found in workspace." }, { status: 404 })
    }

    // Check how many numbers exist on this WABA
    const totalOnWaba = await prisma.phoneNumber.count({
      where: { wabaId: phone.wabaId },
    })

    const url = new URL(request.url)
    const force = url.searchParams.get("force") === "true"

    if (totalOnWaba <= 1 && !force) {
      return NextResponse.json(
        {
          error: "This is the only connected phone number for this WABA. Deleting it will leave the WABA without a channel. Pass force=true to proceed.",
          canForce: true,
        },
        { status: 400 }
      )
    }

    // Delete phone number from database
    await prisma.phoneNumber.delete({
      where: { id: phone.id },
    })

    return NextResponse.json({
      ok: true,
      success: true,
      message: `Phone number ${phone.phoneNumber} (${phone.displayName || "Standard"}) deleted from workspace successfully.`,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete phone number." },
      { status: 500 }
    )
  }
}
