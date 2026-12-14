import { NextResponse } from "next/server"
import { z } from "zod"
import { getSession } from "@/lib/auth/session"
import { billingOptions, razorpayConfigured, saveBillingOptions } from "@/lib/billing/autopay"
import { publicUrl } from "@/lib/payments/requests"

async function superAdmin() {
  const session = await getSession()
  if (session?.user.adminRole !== "SUPER_ADMIN") throw Object.assign(new Error("Super admin access required."), { status: 403 })
}
const fail = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: (error as { status?: number }).status || 400 })

// How customers can pay for plans: direct UPI (always) and Razorpay auto-renewal (optional).
export async function GET() {
  try {
    await superAdmin()
    return NextResponse.json({ ...(await billingOptions()), razorpayConfigured: razorpayConfigured(), upiConfigured: Boolean(process.env.UPI_ID),
      webhook: publicUrl("/api/webhooks/payments/razorpay") })
  } catch (error) { return fail(error) }
}

export async function PUT(request: Request) {
  try {
    await superAdmin()
    const { autopay, trialDays, showFreePlan, showTwilioGatewayAddon } = z.object({ autopay: z.boolean().optional(), trialDays: z.number().int().min(1).max(365).optional(), showFreePlan: z.boolean().optional(), showTwilioGatewayAddon: z.boolean().optional() }).parse(await request.json())
    if (autopay === undefined && trialDays === undefined && showFreePlan === undefined && showTwilioGatewayAddon === undefined) throw new Error("Choose a billing option to update.")
    const current = await billingOptions()
    const next = { autopay: autopay ?? current.autopay, trialDays: trialDays ?? current.trialDays, showFreePlan: showFreePlan ?? current.showFreePlan,
      showTwilioGatewayAddon: showTwilioGatewayAddon ?? current.showTwilioGatewayAddon }
    if (next.autopay && !razorpayConfigured()) throw new Error("Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the server first.")
    await saveBillingOptions(next)
    const message = showTwilioGatewayAddon !== undefined ? (showTwilioGatewayAddon ? "The Twilio Global Gateway add-on is now visible on public pricing." : "The Twilio Global Gateway add-on is hidden from public pricing.")
      : showFreePlan !== undefined ? (showFreePlan ? "The Free plan is now visible on public pricing cards." : "The public pricing page now shows paid plans only; Free remains available as an internal fallback.")
      : trialDays !== undefined ? `Billing settings saved. New workspaces receive a ${next.trialDays}-day trial.`
      : next.autopay ? "Customers can now pay with automatic renewal." : "Automatic renewal is off for new purchases."
    return NextResponse.json({ ok: true, message })
  } catch (error) { return fail(error) }
}
