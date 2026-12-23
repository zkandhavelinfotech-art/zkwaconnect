import { prisma } from "@/lib/db/prisma"
import { isUpiId, paymentAccounts } from "@/lib/payments/accounts"

export interface PaymentLinkResult {
  paymentUrl: string
  provider: "UPI" | "RAZORPAY"
  totalAmount: number
  orderNumber: string
}

/**
 * Generates an instant UPI deep link or Razorpay payment link for an order.
 * Can apply custom amounts (e.g. ₹50 off discount when converting from COD to Prepaid).
 */
export async function generateOrderPaymentLink(options: {
  orderId: string
  organizationId: string
  customAmount?: number
  method?: "UPI" | "RAZORPAY"
  discountNote?: string
}): Promise<PaymentLinkResult> {
  const { orderId, organizationId, customAmount, method = "UPI" } = options

  const order = await prisma.order.findFirstOrThrow({
    where: { id: orderId, organizationId },
    include: { contact: true },
  })

  const totalAmount = customAmount !== undefined && customAmount > 0 ? customAmount : Number(order.total)
  const amountInPaise = Math.round(totalAmount * 100)
  const accounts = await paymentAccounts(organizationId)
  const tenantUpi = accounts.UPI
  const tenantRazorpay = accounts.RAZORPAY
  const payeeName = tenantUpi?.payeeName || ""
  const upiVpa = tenantUpi?.upiId && isUpiId(tenantUpi.upiId) ? tenantUpi.upiId : ""

  let paymentUrl = ""
  let provider: "UPI" | "RAZORPAY" = method

  // 1. RAZORPAY PAYMENT LINK API (if keys exist and method requested)
  const razorpayKeyId = tenantRazorpay?.keyId
  const razorpayKeySecret = tenantRazorpay?.keySecret

  if (method === "RAZORPAY" && razorpayKeyId && razorpayKeySecret) {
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
          description: `Payment for Order ${order.orderNumber || order.id} ${options.discountNote ? `(${options.discountNote})` : ""}`,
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
            discountNote: options.discountNote || "",
          },
        }),
      })

      const rzpData = await rzpResponse.json()
      if (rzpResponse.ok && rzpData.short_url) {
        paymentUrl = rzpData.short_url
        provider = "RAZORPAY"
      }
    } catch (err: any) {
      console.warn("[Razorpay] Failed, falling back to Native UPI:", err.message)
    }
  }

  // 2. NATIVE UPI DEEP LINK (instant universal Indian payment link)
  if (!paymentUrl) {
    if (!upiVpa) throw new Error(method === "RAZORPAY"
      ? "Configure this workspace's Razorpay account or a UPI fallback before generating a payment link."
      : "Configure this workspace's UPI account before generating a payment link.")
    provider = "UPI"
    const cleanOrderNumber = order.orderNumber || `WA-${order.id.slice(-6)}`
    const note = options.discountNote
      ? `Payment for Order ${cleanOrderNumber} - ${options.discountNote}`
      : `Payment for Order ${cleanOrderNumber}`
    paymentUrl = `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=${encodeURIComponent(payeeName)}&am=${totalAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`
  }

  // Update order with payment link and checkout URL
  await prisma.order.update({
    where: { id: order.id },
    data: {
      checkoutUrl: paymentUrl,
      paymentMethod: provider,
      ...(customAmount ? { total: customAmount } : {}),
    },
  })

  return {
    paymentUrl,
    provider,
    totalAmount,
    orderNumber: order.orderNumber || `WA-${order.id.slice(-6)}`,
  }
}
