import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, requireMember } from "@/lib/auth/member"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { serviceWindowOpen } from "@/lib/billing/messaging"
import { sendAndRecord } from "@/lib/whatsapp/send"
import { isUpiId, paymentAccounts } from "@/lib/payments/accounts"

export const runtime = "nodejs"

const paymentLinkSchema = z.object({
  orderId: z.string().min(1),
  amount: z.number().positive().optional(),
  method: z.enum(["UPI", "RAZORPAY"]).default("UPI"),
  dispatchWhatsApp: z.boolean().default(true),
  customNote: z.string().optional(),
})

// POST /api/commerce/payment-link
// Generates a native UPI deep-link or Razorpay Payment Link and dispatches it directly to the customer in WhatsApp.
export async function POST(request: Request) {
  try {
    const { organizationId, userId } = await requireMember()
    const input = paymentLinkSchema.parse(await request.json())

    const order = await prisma.order.findFirst({
      where: { id: input.orderId, organizationId },
      include: { contact: true },
    })

    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 })
    }

    const totalAmount = input.amount && input.amount > 0 ? input.amount : Number(order.total)
    const amountInPaise = Math.round(totalAmount * 100)
    const accounts = await paymentAccounts(organizationId)
    const tenantUpi = accounts.UPI
    const tenantRazorpay = accounts.RAZORPAY
    const payeeName = tenantUpi?.payeeName || ""
    const upiVpa = tenantUpi?.upiId && isUpiId(tenantUpi.upiId) ? tenantUpi.upiId : ""
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://zkwaconnect.in"

    let paymentUrl = ""
    let providerUsed = input.method

    // 1. RAZORPAY PAYMENT LINK API
    const razorpayKeyId = tenantRazorpay?.keyId
    const razorpayKeySecret = tenantRazorpay?.keySecret

    if (input.method === "RAZORPAY" && razorpayKeyId && razorpayKeySecret) {
      try {
        const authHeader = `Basic ${Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString("base64")}`
        const rzpResponse = await fetch("https://api.razorpay.com/v1/payment_links", {
          method: "POST",
          headers: {
            Authorization: authHeader,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: amountInPaise,
            currency: order.currency || "INR",
            accept_partial: false,
            description: `Payment for Order ${order.orderNumber || order.id}`,
            customer: {
              name: order.customerName || "Customer",
              contact: order.customerPhone ? `+${order.customerPhone.replace(/\D/g, "")}` : undefined,
              email: order.customerEmail || undefined,
            },
            notify: { sms: false, email: false },
            reminder_enable: false,
            notes: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              organizationId,
              source: "ZKCommerce_WhatsApp",
            },
          }),
        })

        const rzpData = await rzpResponse.json()
        if (rzpResponse.ok && rzpData.short_url) {
          paymentUrl = rzpData.short_url
          providerUsed = "RAZORPAY"
        } else {
          console.warn("[Razorpay] API Error, falling back to Native UPI:", rzpData.error?.description)
        }
      } catch (err: any) {
        console.warn("[Razorpay] Failed, falling back to Native UPI:", err.message)
      }
    }

    // 2. NATIVE UPI DEEP LINK (or fallback)
    if (!paymentUrl) {
      if (!upiVpa) {
        const error = input.method === "RAZORPAY"
          ? "Configure this workspace's Razorpay account or a UPI fallback before generating a payment link."
          : "Configure this workspace's UPI account before generating a payment link."
        return NextResponse.json({ error }, { status: 409 })
      }
      providerUsed = "UPI"
      const cleanOrderNumber = order.orderNumber || `WA-${order.id.slice(-6)}`
      const upiDeepLink = `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=${encodeURIComponent(payeeName)}&am=${totalAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Payment for Order ${cleanOrderNumber}`)}`
      paymentUrl = upiDeepLink
    }

    // 3. Update Order with payment details
    const changedOrder = await prisma.order.updateMany({
      where: { id: order.id, organizationId },
      data: {
        checkoutUrl: paymentUrl,
        paymentMethod: providerUsed,
        ...(input.amount && input.amount > 0 ? { total: input.amount } : {}),
      },
    })
    if (changedOrder.count !== 1) return NextResponse.json({ error: "Order ownership changed. Refresh and retry." }, { status: 409 })
    const updatedOrder = await prisma.order.findFirst({ where: { id: order.id, organizationId } })

    let messageDispatched = false
    let dispatchNotice = "Payment link generated."

    // 4. Dispatch Payment Link to customer via WhatsApp
    if (input.dispatchWhatsApp && order.conversationId) {
      const conversation = await prisma.conversation.findUnique({
        where: { id: order.conversationId, organizationId },
        include: { contact: true, phoneNumber: true },
      })

      if (conversation?.phoneNumber) {
        const token = await getMetaAccessToken(organizationId)
        if (token) {
          const isWindowOpen = await serviceWindowOpen(conversation.id)
          if (!isWindowOpen) {
            dispatchNotice = "Payment link generated. 24h reply window is closed; customer needs a template message."
          } else {
            const formattedTotal = totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            const orderNum = order.orderNumber || `WA-${order.id.slice(-6)}`

            const messageText = providerUsed === "RAZORPAY"
              ? `🛍️ *Order Payment Request: ${orderNum}*\nTotal Amount: *₹${formattedTotal}*\n\n💳 *Pay instantly via UPI / Cards / NetBanking:*\n👉 ${paymentUrl}\n\n${input.customNote ? `${input.customNote}\n\n` : ""}We will confirm and dispatch your order immediately upon payment confirmation! 🚀`
              : `🛍️ *Order Payment Request: ${orderNum}*\nTotal Amount: *₹${formattedTotal}*\n\n💳 *Pay via UPI (GPay / PhonePe / Paytm):*\n👉 UPI ID: *${upiVpa}*\n👉 Pay Link: ${paymentUrl}\n\n${input.customNote ? `${input.customNote}\n\n` : ""}Please complete the payment to confirm your order! 🚀`

            await sendAndRecord(
              {
                accessToken: token,
                metaPhoneNumberId: conversation.phoneNumber.phoneNumberId,
                to: conversation.contact.phone,
                conversationId: conversation.id,
                senderUserId: userId,
              },
              { type: "text", text: { preview_url: true, body: messageText } },
              `💳 Sent payment link for order ${orderNum} (₹${formattedTotal})`,
              {
                source: "COMMERCE_PAYMENT_LINK",
                orderId: order.id,
                amount: totalAmount,
                paymentUrl,
                provider: providerUsed,
              }
            )

            messageDispatched = true
            dispatchNotice = `✓ Payment link dispatched to +${conversation.contact.phone} on WhatsApp!`
          }
        }
      }
    }

    return NextResponse.json({
      ok: true,
      paymentUrl,
      provider: providerUsed,
      order: updatedOrder,
      messageDispatched,
      message: dispatchNotice,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Failed to generate payment link." },
      { status: errorStatus(error) }
    )
  }
}
