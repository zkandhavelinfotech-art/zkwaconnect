import { prisma } from "@/lib/db/prisma"
import { DEFAULT_PLAN_FEATURES, featuresOf, toFeatureJson } from "@/lib/billing/features"
import { forgetPlans } from "@/lib/billing/plans"

// Add the launch Basic tier to databases created before the tier existed. Upgrade
// the old ₹999 Starter price once while preserving any super-admin price edits.
export async function ensureCommercialPlans() {
  let changed = !(await prisma.plan.findUnique({ where: { slug: "basic" }, select: { id: true } }))
  await prisma.plan.upsert({
    where: { slug: "basic" }, update: {},
    create: {
      name: "Basic", slug: "basic", description: "WhatsApp essentials, basic campaigns and up to 2 chatbots.",
      monthlyPrice: 999, annualPrice: 9990, maxUsers: 1, maxPhoneNumbers: 1, maxMessages: 1000,
      maxClients: 0, maxAdAccounts: 0, maxWorkflows: 2, isPopular: false, status: true,
      features: toFeatureJson(DEFAULT_PLAN_FEATURES.basic),
    },
  })
  const starter = await prisma.plan.findUnique({ where: { slug: "starter" } })
  if (starter && Number(starter.monthlyPrice) === 999) {
    const features = featuresOf(starter)
    await prisma.plan.update({ where: { id: starter.id }, data: {
      name: "Starter", description: starter.description || "WhatsApp growth with Meta Click-to-WhatsApp campaign tools.",
      monthlyPrice: 1499, annualPrice: 14990, maxWorkflows: null,
      status: true,
      features: toFeatureJson([...new Set([...features, "ads" as const])]),
    } })
    changed = true
  }
  if (changed) forgetPlans()
}
