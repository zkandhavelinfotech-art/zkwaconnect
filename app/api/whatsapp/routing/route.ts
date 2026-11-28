import { NextResponse } from "next/server"
import { requireMember, errorStatus } from "@/lib/auth/member"
import {
  getMultiWabaHealth,
  saveMultiWabaRoutingConfig,
  selectOptimalPhoneNumber,
  type MultiWabaRoutingConfig,
} from "@/lib/whatsapp/routing"

export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const health = await getMultiWabaHealth(organizationId)
    return NextResponse.json(health)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load routing health" },
      { status: errorStatus(error) }
    )
  }
}

export async function PUT(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const body: Partial<MultiWabaRoutingConfig> = await request.json()

    const updated = await saveMultiWabaRoutingConfig(organizationId, body)
    const health = await getMultiWabaHealth(organizationId)

    return NextResponse.json({
      ok: true,
      message: "Multi-WABA routing & VIP line policies saved.",
      config: updated,
      lines: health.lines,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update routing policies" },
      { status: errorStatus(error) }
    )
  }
}

export async function POST(request: Request) {
  try {
    const { organizationId } = await requireMember({ manager: true })
    const body = await request.json()
    const { action, contact } = body

    if (action === "simulate") {
      const decision = await selectOptimalPhoneNumber(organizationId, {
        id: contact?.id,
        tags: contact?.tags || [],
        phone: contact?.phone || "919999999999",
      })

      if (!decision) {
        return NextResponse.json(
          { error: "No connected WhatsApp phone lines available to route this contact." },
          { status: 400 }
        )
      }

      return NextResponse.json({
        ok: true,
        decision,
      })
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Simulation failed" },
      { status: errorStatus(error) }
    )
  }
}
