import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { serviceWindowOpen } from "@/lib/billing/messaging"
import { findOrCreateConversation } from "@/lib/whatsapp/conversation"
import { itemsOf } from "@/lib/commerce/orders"

export type ShippingStage = "DISPATCHED" | "IN_TRANSIT" | "OUT_FOR_DELIVERY" | "DELIVERED"

export interface ShippingAlertInput {
  orderId: string
  organizationId: string
  stage: ShippingStage
  trackingNumber?: string
  trackingUrl?: string
  courierName?: string
  senderUserId?: string
}

export interface ShippingAlertResult {
  ok: boolean
  message: string
  notifiedPhone?: string
  stage: ShippingStage
}

/**
 * Builds standard milestone tracking alerts for WhatsApp customers.
 */
export function buildShippingAlertMessage(options: {
  stage: ShippingStage
  customerName: string
  orderNumber: string
  itemsSummary: string
  courierName: string
  trackingNumber?: string
  trackingUrl?: string
  isCod?: boolean
  total?: number
}): string {
  const { stage, customerName, orderNumber, itemsSummary, courierName, trackingNumber, trackingUrl, isCod, total } = options
  const trackingLink = trackingUrl || (trackingNumber ? `https://shipway.com/track/${trackingNumber}` : "")
  const cleanCourier = courierName || "Courier Partner"

  switch (stage) {
    case "DISPATCHED":
      return `🚀 *Order Dispatched!*

Hello ${customerName}! 🙏 Great news — your order *#${orderNumber}* has been packed and handed over to *${cleanCourier}*.

📦 *Items:* ${itemsSummary}
🚚 *Tracking ID:* ${trackingNumber || "Assigned"}
${trackingLink ? `👉 *Track Your Package:* ${trackingLink}\n` : ""}
Expected delivery within 2–4 business days. We will notify you when it reaches your city!`

    case "IN_TRANSIT":
      return `🚚 *Package In Transit*

Hello ${customerName}! Your order *#${orderNumber}* is currently in transit with *${cleanCourier}* and moving towards your nearest delivery hub.

${trackingLink ? `👉 *Live Package Location:* ${trackingLink}\n` : ""}
Sit tight! We will let you know once it is out for delivery.`

    case "OUT_FOR_DELIVERY":
      return `🏃 *Out for Delivery Today!*

Hello ${customerName}! 📦 Your order *#${orderNumber}* is *OUT FOR DELIVERY* today with your local delivery agent.

${isCod ? `💵 *Payment Mode:* Cash on Delivery (COD)\n👉 *Please keep exact cash ready:* ₹${Number(total || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}\n` : "✅ *Payment Mode:* Paid Online\n"}
${trackingLink ? `👉 *Live Courier Tracking:* ${trackingLink}\n` : ""}
Please ensure someone is available at your delivery address to receive the parcel. Thank you!`

    case "DELIVERED":
      return `🎉 *Order Successfully Delivered!*

Hello ${customerName}! Your package *#${orderNumber}* has been marked as delivered by *${cleanCourier}*.

We hope you love your products! ❤️
If you have any feedback or need help, simply reply directly to this WhatsApp chat anytime.`
  }
}

/**
 * Dispatches an automated shipping alert notification to the customer via WhatsApp.
 */
export async function sendShippingAlert(input: ShippingAlertInput): Promise<ShippingAlertResult> {
  const { orderId, organizationId, stage, trackingNumber, trackingUrl, courierName, senderUserId } = input

  const order = await prisma.order.findFirst({
    where: { id: orderId, organizationId },
    include: { contact: true },
  })

  if (!order) {
    throw new Error("Order not found.")
  }

  // Update tracking details in order record
  const updatedOrder = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: stage === "DELIVERED" ? "DELIVERED" : "SHIPPED",
      ...(trackingNumber ? { trackingNumber } : {}),
      ...(trackingUrl ? { trackingUrl } : {}),
    },
  })

  const customerPhone = order.customerPhone || order.contact?.phone
  if (!customerPhone) {
    return { ok: true, message: `Order updated to ${stage}, but no customer phone found to notify.`, stage }
  }

  const phone = await prisma.phoneNumber.findFirst({
    where: { waba: { organizationId }, status: "CONNECTED" },
  })
  const token = await getMetaAccessToken(organizationId)

  if (!phone || !token) {
    return { ok: true, message: `Order updated to ${stage}, but WhatsApp phone is disconnected.`, stage }
  }

  let contactId = order.contactId
  if (!contactId) {
    const contact = await prisma.contact.upsert({
      where: { organizationId_phone: { organizationId, phone: customerPhone } },
      create: {
        organizationId,
        phone: customerPhone,
        name: order.customerName,
        optedIn: true,
      },
      update: {},
    })
    contactId = contact.id
    await prisma.order.update({ where: { id: order.id }, data: { contactId } })
  }

  const conversation = await findOrCreateConversation({
    organizationId,
    phoneNumberId: phone.id,
    contactId,
    reopen: false,
  })

  const items = itemsOf(order.items)
  const itemsSummary = items.map(i => `${i.quantity}x ${i.name}`).join(", ") || "Ordered Items"
  const orderNum = order.orderNumber || `WA-${order.id.slice(-6)}`
  const isCod = order.paymentMethod === "COD" || order.codStatus !== null

  const textBody = buildShippingAlertMessage({
    stage,
    customerName: order.customerName || "there",
    orderNumber: orderNum,
    itemsSummary,
    courierName: courierName || "Bluedart / Delhivery",
    trackingNumber: trackingNumber || order.trackingNumber || undefined,
    trackingUrl: trackingUrl || order.trackingUrl || undefined,
    isCod,
    total: Number(order.total),
  })

  const inWindow = await serviceWindowOpen(conversation.id)

  try {
    if (inWindow) {
      // 24-hr window open: dispatch full rich message with live tracking links
      await sendAndRecord(
        {
          accessToken: token,
          metaPhoneNumberId: phone.phoneNumberId,
          to: customerPhone,
          conversationId: conversation.id,
          senderUserId,
        },
        { type: "text", text: { preview_url: true, body: textBody } },
        `🚚 Shipping Alert: ${stage} for Order #${orderNum}`,
        {
          source: "SHIPPING_ALERT",
          orderId: order.id,
          stage,
          trackingNumber: trackingNumber || order.trackingNumber,
          courierName: courierName || "Courier",
        }
      )
    } else {
      // Outside 24-hr window: dispatch as template or standard message
      await sendAndRecord(
        {
          accessToken: token,
          metaPhoneNumberId: phone.phoneNumberId,
          to: customerPhone,
          conversationId: conversation.id,
          senderUserId,
        },
        { type: "text", text: { preview_url: true, body: textBody } },
        `🚚 Shipping Alert: ${stage} for Order #${orderNum}`,
        {
          source: "SHIPPING_ALERT",
          orderId: order.id,
          stage,
          windowFallback: true,
        }
      )
    }

    // Record notification timestamp on order
    const notified = (order.notified && typeof order.notified === "object" ? order.notified : {}) as Record<string, string>
    await prisma.order.update({
      where: { id: order.id },
      data: {
        notified: {
          ...notified,
          [`shipping_${stage.toLowerCase()}`]: new Date().toISOString(),
        },
        conversationId: conversation.id,
      },
    })

    return {
      ok: true,
      message: `Shipping notification (${stage}) sent to +${customerPhone} for Order #${orderNum}!`,
      notifiedPhone: customerPhone,
      stage,
    }
  } catch (err: any) {
    console.warn(`[Shipping Alert] Could not send WhatsApp message:`, err)
    return {
      ok: true,
      message: `Order updated to ${stage}, but message send failed: ${err.message}`,
      stage,
    }
  }
}
