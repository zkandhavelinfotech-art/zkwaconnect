import { prisma } from "@/lib/db/prisma"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { findOrCreateConversation } from "@/lib/whatsapp/conversation"
import { itemsOf, itemsText } from "@/lib/commerce/orders"

export interface SweepResult {
  step1Sent: number
  step2Sent: number
  skipped: number
  errors: string[]
}

/**
 * Executes the 2-step automated Abandoned Cart Recovery sequence:
 * Step 1 (15m): Warm reminder with product details and 1-click "Complete Order" checkout link.
 * Step 2 (6h): Limited-time 10% discount urgency coupon code (e.g. SAVE10) with expiry countdown.
 */
export async function sweepAbandonedCartSequences(targetOrganizationId?: string): Promise<SweepResult> {
  const now = new Date()
  const cutoff15m = new Date(now.getTime() - 15 * 60 * 1000)
  const cutoff6h = new Date(now.getTime() - 6 * 60 * 60 * 1000)

  const where: any = {
    status: { in: ["CHECKOUT", "NEW"] },
    customerPhone: { not: null },
    createdAt: { lte: cutoff15m },
    ...(targetOrganizationId ? { organizationId: targetOrganizationId } : {}),
  }

  const carts = await prisma.order.findMany({
    where,
    include: { contact: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  })

  let step1Sent = 0
  let step2Sent = 0
  let skipped = 0
  const errors: string[] = []

  for (const cart of carts) {
    const notified = (cart.notified && typeof cart.notified === "object" ? cart.notified : {}) as Record<string, string>
    const customerPhone = cart.customerPhone || cart.contact?.phone
    if (!customerPhone) {
      skipped++
      continue
    }

    // Check contact opt-in status (protects against spam)
    if (cart.contact && cart.contact.optedIn === false) {
      skipped++
      continue
    }

    const phone = await prisma.phoneNumber.findFirst({
      where: { waba: { organizationId: cart.organizationId }, status: "CONNECTED" },
    })
    const token = await getMetaAccessToken(cart.organizationId)

    if (!phone || !token) {
      errors.push(`No connected WhatsApp line for workspace ${cart.organizationId}`)
      continue
    }

    const conversation = await findOrCreateConversation({
      organizationId: cart.organizationId,
      phoneNumberId: phone.id,
      contactId: cart.contactId!,
      reopen: false,
    })

    const items = itemsOf(cart.items)
    const summary = itemsText(items)
    const customerName = cart.customerName || cart.contact?.name || "there"
    const orderNum = cart.orderNumber || `WA-${cart.id.slice(-6)}`
    const checkoutUrl = cart.checkoutUrl || `https://zkwaconnect.in/checkout/${orderNum}`
    const formattedTotal = Number(cart.total).toLocaleString("en-IN", { minimumFractionDigits: 2 })

    // Check Step 1: 15 minutes after abandon
    if (!notified.cart_step1 && cart.createdAt <= cutoff15m) {
      try {
        const text = `Hi ${customerName}! 👋 We noticed you left *${summary}* in your cart (Total: ₹${formattedTotal}).\n\nYour items are currently reserved, but our stock is moving quickly!\n\n👉 *Tap here to review your cart & complete your order:*\n${checkoutUrl}`

        await sendAndRecord(
          {
            accessToken: token,
            metaPhoneNumberId: phone.phoneNumberId,
            to: customerPhone,
            conversationId: conversation.id,
          },
          { type: "text", text: { preview_url: true, body: text } },
          `🛒 Abandoned Cart Step 1 Reminder for Order #${orderNum}`,
          { source: "ABANDONED_CART_SEQUENCE", step: 1, orderId: cart.id }
        )

        // Set remindAt to 6 hours from now for Step 2
        await prisma.order.update({
          where: { id: cart.id },
          data: {
            remindAt: new Date(now.getTime() + 6 * 60 * 60 * 1000),
            notified: {
              ...notified,
              cart_step1: now.toISOString(),
            },
            conversationId: conversation.id,
          },
        })
        step1Sent++
      } catch (err: any) {
        errors.push(`Step 1 error on ${cart.id}: ${err.message}`)
      }
      continue
    }

    // Check Step 2: 6 hours after abandon (Limited-time 10% coupon code)
    if (notified.cart_step1 && !notified.cart_step2 && cart.createdAt <= cutoff6h) {
      try {
        const discountUrl = checkoutUrl.includes("?")
          ? `${checkoutUrl}&coupon=SAVE10`
          : `${checkoutUrl}?coupon=SAVE10`

        const text = `⏰ *Special 10% OFF for ${customerName}!*

Still thinking about *${summary}*? Complete your purchase now and save an extra *10% OFF* on your order!

🎟️ Coupon Code: *SAVE10*
👉 *Claim 10% Discount & Checkout:*
${discountUrl}

⚡ *Hurry:* This limited-time coupon expires in 4 hours!`

        await sendAndRecord(
          {
            accessToken: token,
            metaPhoneNumberId: phone.phoneNumberId,
            to: customerPhone,
            conversationId: conversation.id,
          },
          { type: "text", text: { preview_url: true, body: text } },
          `🎟️ Abandoned Cart Step 2 (10% OFF SAVE10) for Order #${orderNum}`,
          { source: "ABANDONED_CART_SEQUENCE", step: 2, orderId: cart.id, coupon: "SAVE10" }
        )

        await prisma.order.update({
          where: { id: cart.id },
          data: {
            remindAt: null,
            notified: {
              ...notified,
              cart_step2: now.toISOString(),
            },
            conversationId: conversation.id,
          },
        })
        step2Sent++
      } catch (err: any) {
        errors.push(`Step 2 error on ${cart.id}: ${err.message}`)
      }
    }
  }

  return { step1Sent, step2Sent, skipped, errors }
}
