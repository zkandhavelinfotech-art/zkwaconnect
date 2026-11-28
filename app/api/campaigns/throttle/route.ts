import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { requireMember } from "@/lib/auth/member"
import { evaluatePhoneThrottle } from "@/lib/campaigns/throttle"

export const runtime = "nodejs"

// GET /api/campaigns/throttle
// Returns Meta 24-hr policy, quality health, and tier warming metrics for connected numbers
export async function GET() {
  try {
    const { organizationId } = await requireMember()

    const phoneNumbers = await prisma.phoneNumber.findMany({
      where: {
        waba: { organizationId },
        status: "CONNECTED",
      },
      select: {
        id: true,
        phoneNumber: true,
        displayName: true,
        qualityRating: true,
        messagingLimit: true,
        createdAt: true,
      },
    })

    const reports = await Promise.all(
      phoneNumbers.map(async phone => {
        const throttle = await evaluatePhoneThrottle(phone.id)
        return {
          id: phone.id,
          phoneNumber: phone.phoneNumber,
          displayName: phone.displayName,
          ...throttle,
        }
      })
    )

    return NextResponse.json({ phoneNumbers: reports })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to load throttle metrics" }, { status: 500 })
  }
}
