import { NextResponse } from "next/server"
import { z } from "zod"
import { requireMember } from "@/lib/auth/member"
import { sendShippingAlert } from "@/lib/commerce/shipping"

export const runtime = "nodejs"

const shippingSchema = z.object({
  orderId: z.string().min(1),
  stage: z.enum(["DISPATCHED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"]),
  trackingNumber: z.string().trim().optional(),
  trackingUrl: z.string().trim().optional(),
  courierName: z.string().trim().optional(),
})

// POST /api/commerce/shipping/notify
// Dispatches live shipping & tracking milestone alert to the customer via WhatsApp
export async function POST(request: Request) {
  try {
    const { organizationId, userId } = await requireMember()
    const input = shippingSchema.parse(await request.json())

    const result = await sendShippingAlert({
      orderId: input.orderId,
      organizationId,
      stage: input.stage,
      trackingNumber: input.trackingNumber,
      trackingUrl: input.trackingUrl,
      courierName: input.courierName,
      senderUserId: userId,
    })

    return NextResponse.json(result)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to dispatch shipping alert." }, { status: 500 })
  }
}
