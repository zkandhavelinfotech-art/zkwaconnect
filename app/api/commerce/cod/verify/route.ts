import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { requireMember } from "@/lib/auth/member"
import { itemsOf } from "@/lib/commerce/orders"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { handleCodReply } from "@/lib/integrations/store"
import { trackOrderPurchaseCapi } from "@/lib/meta/capi"
import { serviceWindowOpen } from "@/lib/billing/messaging"
import { findOrCreateConversation } from "@/lib/whatsapp/conversation"
import { generateOrderPaymentLink } from "@/lib/commerce/payment-links"

export const runtime = "nodejs"

// GET /api/commerce/cod/verify
// Lists COD orders with Anti-RTO risk & confirmation statistics
export async function GET(request: Request) {
  try {
    const { organizationId } = await requireMember()
    const { searchParams } = new URL(request.url)
    const filter = searchParams.get("filter") // ALL, PENDING, CONFIRMED, CANCELLED

    const where: any = {
      organizationId,
      OR: [
        { codStatus: { not: null } },
        { paymentMethod: { in: ["COD", "Cash On Delivery", "cod"] } },
      ],
      ...(filter && filter !== "ALL" ? { codStatus: filter } : {}),
    }

    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        contact: {
          select: { id: true, name: true, phone: true, tags: true },
        },
      },
    })

    // Compute Anti-RTO Metrics
    const allCod = await prisma.order.findMany({
      where: {
        organizationId,
        OR: [
          { codStatus: { not: null } },
          { paymentMethod: { in: ["COD", "Cash On Delivery", "cod"] } },
        ],
      },
      select: { codStatus: true, total: true },
    })

    const totalCod = allCod.length
    const confirmedCod = allCod.filter(o => o.codStatus === "CONFIRMED").length
    const cancelledCod = allCod.filter(o => o.codStatus === "CANCELLED").length
    const pendingCod = allCod.filter(o => !o.codStatus || o.codStatus === "PENDING").length
    const answeredCount = confirmedCod + cancelledCod
    const confirmationRatePct = answeredCount > 0 ? Math.round((confirmedCod / answeredCount) * 100) : 0
    const confirmedRevenue = allCod
      .filter(o => o.codStatus === "CONFIRMED")
      .reduce((acc, curr) => acc + Number(curr.total || 0), 0)

    return NextResponse.json({
      orders: orders.map(order => ({
        ...order,
        total: Number(order.total),
        items: itemsOf(order.items),
      })),
      stats: {
        totalCod,
        confirmedCod,
        cancelledCod,
        pendingCod,
        confirmationRatePct,
        confirmedRevenue,
      },
    })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to load COD orders" }, { status: 500 })
  }
}

const actionSchema = z.object({
  action: z.enum(["send_verification", "confirm", "cancel", "convert_prepay"]),
  orderId: z.string().min(1),
})

// POST /api/commerce/cod/verify
// Dispatches 1-Click WhatsApp verification button or updates COD verification status
export async function POST(request: Request) {
  try {
    const { organizationId, userId } = await requireMember()
    const input = actionSchema.parse(await request.json())

    const order = await prisma.order.findFirst({
      where: { id: input.orderId, organizationId },
      include: { contact: true },
    })

    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 })
    }

    if (input.action === "confirm" || input.action === "cancel") {
      const result = await handleCodReply(organizationId, `cod_${input.action}:${order.id}`)
      if (input.action === "confirm") {
        trackOrderPurchaseCapi(organizationId, order.id).catch(err =>
          console.warn("[COD CAPI Purchase error]:", err)
        )
      }
      return NextResponse.json({
        ok: true,
        message: `Order #${order.orderNumber || order.id.slice(-6)} marked as ${input.action.toUpperCase()}.`,
        result,
      })
    }

    if (input.action === "convert_prepay") {
      const originalTotal = Number(order.total)
      const discountedTotal = Math.max(1, originalTotal - 50)
      const payment = await generateOrderPaymentLink({
        orderId: order.id,
        organizationId,
        customAmount: discountedTotal,
        discountNote: "Flat ₹50 OFF Prepaid Discount",
      })

      // Update COD status to indicate prepaid offer active
      await prisma.order.update({
        where: { id: order.id },
        data: {
          codStatus: "PENDING",
          note: `Prepaid offer generated: Flat ₹50 OFF (Original: ₹${originalTotal}, Discounted: ₹${discountedTotal})`,
        },
      })

      // Send payment link over WhatsApp if customer phone exists
      if (order.customerPhone) {
        const phone = await prisma.phoneNumber.findFirst({
          where: { status: "CONNECTED", waba: { organizationId, status: "CONNECTED" } },
        })
        const token = await getMetaAccessToken(organizationId)
        if (phone && token) {
          const conversation = await findOrCreateConversation({
            organizationId,
            phoneNumberId: phone.id,
            contactId: order.contactId!,
            reopen: false,
          })
          const orderNum = order.orderNumber || `WA-${order.id.slice(-6)}`
          const messageText = `🎉 *Special Offer Applied: Flat ₹50 OFF!*\n\nConvert your Cash on Delivery (COD) order *#${orderNum}* to Online Payment and get instant *₹50 OFF*!\n\nOriginal Amount: ~₹${originalTotal.toFixed(2)}~\n*Discounted Amount: ₹${discountedTotal.toFixed(2)}*\n\n💳 *Pay instantly via UPI (GPay / PhonePe) / Cards:*\n👉 ${payment.paymentUrl}\n\n⚡ Once paid, your order gets *Same-Day Express Dispatch* & 100% Guaranteed Delivery! 🚀`

          await sendAndRecord(
            {
              accessToken: token,
              metaPhoneNumberId: phone.phoneNumberId,
              to: order.customerPhone,
              conversationId: conversation.id,
              senderUserId: userId,
            },
            { type: "text", text: { preview_url: true, body: messageText } },
            `💳 Sent ₹50 OFF Prepaid conversion link for Order #${orderNum}`,
            { source: "COD_PREPAY_CONVERT", orderId: order.id, discountedTotal }
          ).catch(err => console.warn("[COD Prepay message error]:", err))
        }
      }

      return NextResponse.json({
        ok: true,
        message: `₹50 Pre-Pay discount link generated and dispatched to customer!`,
        paymentUrl: payment.paymentUrl,
        discountedTotal,
      })
    }

    // Action: "send_verification" -> Send 1-click WhatsApp buttons
    const phone = await prisma.phoneNumber.findFirst({
      where: {
        status: "CONNECTED",
        waba: { organizationId, status: "CONNECTED" },
      },
    })

    if (!phone) {
      return NextResponse.json({ error: "No connected WhatsApp phone number found." }, { status: 400 })
    }

    const token = await getMetaAccessToken(organizationId)
    if (!token) {
      return NextResponse.json({ error: "Meta Access Token is not active." }, { status: 400 })
    }

    let contact = order.contact
    if (!contact && order.customerPhone) {
      contact = await prisma.contact.upsert({
        where: { organizationId_phone: { organizationId, phone: order.customerPhone } },
        create: {
          organizationId,
          phone: order.customerPhone,
          name: order.customerName,
          source: "COMMERCE_ORDER",
          optedIn: true,
        },
        update: {},
      })
      await prisma.order.update({ where: { id: order.id }, data: { contactId: contact.id } })
    }

    if (!contact) {
      return NextResponse.json({ error: "Customer phone number not available for this order." }, { status: 400 })
    }

    const conversation = await findOrCreateConversation({
      organizationId,
      phoneNumberId: phone.id,
      contactId: contact.id,
      reopen: false,
    })

    const items = itemsOf(order.items)
    const itemsSummary = items.map(i => `${i.quantity}x ${i.name}`).join(", ") || "Ordered Items"
    const formattedTotal = Number(order.total).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    const orderNum = order.orderNumber || `WA-${order.id.slice(-6)}`

    const isWindowOpen = await serviceWindowOpen(conversation.id)

    if (isWindowOpen) {
      // Send interactive buttons directly (Confirm, Pay Online with ₹50 Off, or Cancel)
      const promptText = `Hello ${contact.name || "Customer"}! 🙏\n\nThank you for placing your Cash on Delivery (COD) order *${orderNum}* for *₹${formattedTotal}*.\n\n📦 *Items:* ${itemsSummary}\n\n💡 *Special Pre-Pay Offer:* Convert to Online Payment to get *Flat ₹50 OFF* + Express Dispatch 🚀\n\nPlease select an option below:`

      await sendAndRecord(
        {
          accessToken: token,
          metaPhoneNumberId: phone.phoneNumberId,
          to: contact.phone,
          conversationId: conversation.id,
          senderUserId: userId,
        },
        {
          type: "interactive",
          interactive: {
            type: "button",
            body: { text: promptText },
            action: {
              buttons: [
                {
                  type: "reply",
                  reply: {
                    id: `cod_confirm:${order.id}`,
                    title: "Confirm Order ✅",
                  },
                },
                {
                  type: "reply",
                  reply: {
                    id: `cod_prepay:${order.id}`,
                    title: "Pay Online (₹50 Off)",
                  },
                },
                {
                  type: "reply",
                  reply: {
                    id: `cod_cancel:${order.id}`,
                    title: "Cancel Order ❌",
                  },
                },
              ],
            },
          },
        },
        `📱 Sent 1-Click COD Verification for Order ${orderNum}`,
        {
          source: "ANTI_RTO_VERIFICATION",
          orderId: order.id,
          orderNumber: orderNum,
          type: "INTERACTIVE_BUTTONS",
        }
      )
    } else {
      // Send text fallback with instructions
      const promptText = `Hello ${contact.name || "Customer"}! 🙏\n\nThank you for placing your Cash on Delivery (COD) order *${orderNum}* for *₹${formattedTotal}*.\n\n📦 *Items:* ${itemsSummary}\n\n👉 *Reply "Confirm" to verify COD order*,\n👉 *Reply "Pay Online" to get Flat ₹50 OFF*,\n👉 *Reply "Cancel" to cancel order*.`

      await sendAndRecord(
        {
          accessToken: token,
          metaPhoneNumberId: phone.phoneNumberId,
          to: contact.phone,
          conversationId: conversation.id,
          senderUserId: userId,
        },
        { type: "text", text: { preview_url: false, body: promptText } },
        `📱 Sent COD Verification message for Order ${orderNum}`,
        {
          source: "ANTI_RTO_VERIFICATION",
          orderId: order.id,
          orderNumber: orderNum,
          type: "TEXT_PROMPT",
        }
      )
    }

    // Update order with pending COD status if unset
    await prisma.order.update({
      where: { id: order.id },
      data: {
        codStatus: order.codStatus || "PENDING",
        conversationId: conversation.id,
      },
    })

    return NextResponse.json({
      ok: true,
      message: `1-Click COD verification sent to +${contact.phone} for Order ${orderNum}!`,
    })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to dispatch verification." }, { status: 500 })
  }
}
