import { NextResponse } from "next/server"
import { z } from "zod"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { itemsOf, itemsText } from "@/lib/commerce/orders"
import { sweepAbandonedCartSequences } from "@/lib/commerce/abandoned-cart"

export const runtime = "nodejs"

async function getMember() {
  const session = await getSession()
  const membership = session?.user.memberships.find(item => item.status === "ACTIVE")
  return membership ? { organizationId: membership.organizationId, userId: session!.user.id } : null
}

const SETTING_PREFIX = "abandoned_cart_bot"

export async function GET(request: Request) {
  try {
    const member = await getMember()
    if (!member) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { organizationId } = member

    const [abandonedOrders, recoveredOrders, setting] = await Promise.all([
      prisma.order.findMany({
        where: {
          organizationId,
          status: { in: ["CHECKOUT", "NEW"] },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.order.findMany({
        where: {
          organizationId,
          status: "RECOVERED",
        },
        orderBy: { updatedAt: "desc" },
        take: 50,
      }),
      prisma.platformSetting.findUnique({
        where: { key: `${SETTING_PREFIX}:${organizationId}` },
      }),
    ])

    const config = (setting?.value as Record<string, unknown>) || {
      enabled: true,
      delayMinutes: 30,
      discountCode: "SAVE10",
      discountPercent: 10,
    }

    const abandonedCount = abandonedOrders.length
    const recoveredCount = recoveredOrders.length
    const recoveredRevenue = recoveredOrders.reduce((sum, o) => sum + Number(o.total), 0)
    const lostRevenue = abandonedOrders.reduce((sum, o) => sum + Number(o.total), 0)

    return NextResponse.json({
      config,
      stats: {
        abandonedCount,
        recoveredCount,
        lostRevenue,
        recoveredRevenue,
        recoveryRate: abandonedCount + recoveredCount > 0
          ? Math.round((recoveredCount / (abandonedCount + recoveredCount)) * 100)
          : 0,
      },
      abandonedOrders: abandonedOrders.map(o => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        total: Number(o.total),
        currency: o.currency,
        itemsSummary: itemsText(itemsOf(o.items)),
        createdAt: o.createdAt,
      })),
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load abandoned cart details." },
      { status: 500 }
    )
  }
}

const configSchema = z.object({
  action: z.enum(["update_config", "sweep_recovery"]),
  enabled: z.boolean().optional(),
  delayMinutes: z.number().min(5).max(1440).optional(),
  discountCode: z.string().trim().max(20).optional(),
  discountPercent: z.number().min(0).max(90).optional(),
})

export async function POST(request: Request) {
  try {
    const member = await getMember()
    if (!member) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { organizationId, userId } = member

    const input = configSchema.parse(await request.json())

    if (input.action === "update_config") {
      const updatedConfig = {
        enabled: input.enabled ?? true,
        delayMinutes: input.delayMinutes ?? 30,
        discountCode: input.discountCode ?? "SAVE10",
        discountPercent: input.discountPercent ?? 10,
      }
      await prisma.platformSetting.upsert({
        where: { key: `${SETTING_PREFIX}:${organizationId}` },
        create: {
          key: `${SETTING_PREFIX}:${organizationId}`,
          value: updatedConfig,
        },
        update: {
          value: updatedConfig,
        },
      })
      return NextResponse.json({ ok: true, message: "Abandoned cart recovery bot settings saved." })
    }

    // Execute 2-step automated sequence (Step 1 at 15m, Step 2 at 6h with 10% coupon)
    const sweep = await sweepAbandonedCartSequences(organizationId)

    return NextResponse.json({
      ok: true,
      message: `2-Step Recovery sweep completed: Sent ${sweep.step1Sent} Step 1 reminder(s) (15m checkout button) and ${sweep.step2Sent} Step 2 offer(s) (6h 10% discount).`,
      step1Sent: sweep.step1Sent,
      step2Sent: sweep.step2Sent,
      skipped: sweep.skipped,
      errors: sweep.errors,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to process recovery sweep." },
      { status: 400 }
    )
  }
}
