import { prisma } from "@/lib/db/prisma"

export const HOMECARE_CLIENTS = [
  {
    name: "Muruga Homecare Service",
    slugs: ["muruga-homecare", "muruga-homecare-service"],
    email: "murugahomecareservice@gmail.com",
    phone: "+91 8925677119",
    website: "https://murugahomecare.com",
    flowId: "muruga-homecare",
  },
  {
    name: "Sai Mangala Homecare Service",
    slugs: ["sai-mangala-homecare", "sai-mangala-homecare-service"],
    email: "saimangalahomecare@gmail.com",
    phone: "+91 7358120119",
    website: "https://saimangalahomecare.com",
    flowId: "sai-mangala-homecare",
  },
] as const

// Internal businesses retain the Professional plan identity while billing and usage charges are exempt.
export async function setHomecareProfessionalNoCharge(organizationId: string, db: any = prisma) {
  const organization = await db.organization.findUnique({ where: { id: organizationId }, select: { id: true } })
  if (!organization) throw new Error("Homecare workspace not found.")
  const professional = await db.plan.findUnique({ where: { slug: "professional" } })
  if (!professional) throw new Error("Professional plan is missing. Run the database seed first.")
  const subscriptions = await db.subscription.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" } })
  if (subscriptions.some((subscription: { razorpaySubscriptionId?: string | null }) => subscription.razorpaySubscriptionId))
    throw new Error("This workspace has a payment provider subscription. Cancel it with the provider before changing the workspace to no-charge billing.")

  const now = new Date()
  const selected = subscriptions[0]
  for (const subscription of subscriptions.slice(1)) {
    if (["TRIAL", "ACTIVE", "PENDING_PAYMENT"].includes(subscription.status)) {
      await db.subscription.update({ where: { id: subscription.id }, data: { status: "CANCELLED", cancelledAt: now, autoRenew: false } })
    }
  }
  const subscription = selected
    ? await db.subscription.update({ where: { id: selected.id }, data: { planId: professional.id, status: "ACTIVE", billingInterval: "MONTHLY",
        startDate: selected.startDate || now, trialEndsAt: null, currentPeriodStart: now, currentPeriodEnd: null, cancelledAt: null, autoRenew: false } })
    : await db.subscription.create({ data: { organizationId, planId: professional.id, status: "ACTIVE", billingInterval: "MONTHLY",
        startDate: now, currentPeriodStart: now, currentPeriodEnd: null, autoRenew: false } })
  await db.organization.update({ where: { id: organizationId }, data: { billingExempt: true, status: "ACTIVE" } })
  return subscription
}
