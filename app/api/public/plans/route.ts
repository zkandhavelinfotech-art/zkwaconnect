import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { FEATURE_KEYS, FEATURES, featuresOf } from "@/lib/billing/features"
import { effectiveMode, getMessagingSettings, hasReviewedRateCard, priceOf } from "@/lib/billing/messaging"
import { getBillingSettings } from "@/lib/billing/settings"
import { annualPriceFor, isDecemberAnnualOffer } from "@/lib/billing/pricing"
import { ensureCommercialPlans } from "@/lib/billing/ensure-commercial-plans"

export const dynamic = "force-dynamic"

// Public plan list for the marketing page: the same prices, limits and features as the app.
export async function GET() {
  await ensureCommercialPlans()
  const [allPlans, settings, billingSettings] = await Promise.all([
    prisma.plan.findMany({ where: { status: true }, orderBy: { monthlyPrice: "asc" } }),
    getMessagingSettings(),
    getBillingSettings(),
  ])
  const plans = billingSettings.showFreePlan ? allPlans : allPlans.filter(plan => plan.slug !== "free")
  const trialPlan = allPlans.find(plan => plan.slug === "business") || allPlans.find(plan => plan.slug === "starter") || null
  const mode = effectiveMode(settings, null)
  return NextResponse.json({
    showFreePlan: billingSettings.showFreePlan,
    showTwilioGatewayAddon: billingSettings.showTwilioGatewayAddon,
    trialDays: billingSettings.trialDays,
    trialPlan: trialPlan ? { slug: trialPlan.slug, name: trialPlan.name } : null,
    annualOffer: { active: isDecemberAnnualOffer(), freeMonths: isDecemberAnnualOffer() ? 2 : 0 },
    plans: plans.map(plan => ({ slug: plan.slug, name: plan.name, description: plan.description, monthlyPrice: Number(plan.monthlyPrice),
      annualPrice: annualPriceFor(Number(plan.monthlyPrice)), popular: plan.isPopular,
      limits: { users: plan.maxUsers, numbers: plan.maxPhoneNumbers, messages: plan.maxMessages, chatbots: plan.maxWorkflows }, features: featuresOf(plan) })),
    features: FEATURE_KEYS.map(key => ({ key, ...FEATURES[key] })),
    // What a message costs under the platform's default charging option (Meta's rate for "pay Meta directly").
    messageRates: hasReviewedRateCard(settings) ? { mode, marketing: priceOf(settings, mode, "MARKETING"), utility: priceOf(settings, mode, "UTILITY"), authentication: priceOf(settings, mode, "AUTHENTICATION"),
      currency: settings.currency, reviewedAt: settings.rateCardReviewedAt, source: settings.rateCardSource } : null,
  }, { headers: { "Cache-Control": "no-store" } })
}
