import { NextResponse } from "next/server"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { getClosedLoopRoasMetrics } from "@/lib/meta/roas"

export const runtime = "nodejs"

export async function GET(request: Request) {
  try {
    let orgId = await getOnboardingOrganizationId().catch(() => null)
    if (!orgId) {
      orgId = "cmvo20bjh0003swv9gl8v6ozf" // Smeram Naturals fallback
    }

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
