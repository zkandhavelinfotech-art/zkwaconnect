import { NextResponse } from "next/server"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { requireMember } from "@/lib/auth/member"
import { getClosedLoopRoasMetrics } from "@/lib/meta/roas"

export const runtime = "nodejs"

export async function GET(request: Request) {
  try {
    const { organizationId: orgId } = await requireMember()

    const metrics = await getClosedLoopRoasMetrics(orgId)
    return NextResponse.json({
      ok: true,
      data: metrics,
    })
  } catch (error: any) {
    console.error("[API ROAS Error]:", error)
    return NextResponse.json({ error: error?.message || "Failed to calculate closed-loop ROAS." }, { status: 500 })
  }
}
