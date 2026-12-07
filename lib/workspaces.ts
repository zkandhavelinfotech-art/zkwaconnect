import { prisma } from "@/lib/db/prisma"
import { isCompanyEmail } from "@/lib/company"
import { getBillingSettings } from "@/lib/billing/settings"

async function uniqueSlug(base: string, db: any = prisma): Promise<string> {
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "workspace"
  for (let i = 0; ; i++) {
    const candidate = i === 0 ? slug : `${slug}-${i}`
    if (!(await db.organization.findUnique({ where: { slug: candidate } }))) return candidate
  }
}

// A project workspace: organization + owner membership + onboarding. Customers get a 7-day Business trial (TRIAL_DAYS);
// projects created by the platform owner's company logins are internal (no plan, no limits).
export type WorkspaceRegistration = {
  name: string
  legalName?: string
  businessType?: string
  industry?: string
  website?: string
  email?: string
  phone?: string
  country?: string
  state?: string
  billingAddress?: string
  billingCity?: string
  billingPostalCode?: string
  timezone?: string
  gstin?: string
  wabaIntent?: "CREATE_OR_SELECT" | "MIGRATE" | "ISSUE_HELP"
  currentProvider?: string
  migrationPhone?: string
  existingWabaId?: string
  issueType?: string
  issueDetails?: string
  hasMetaPortfolio?: boolean
}

export async function createWorkspace(userId: string, input: WorkspaceRegistration, db: any = prisma) {
  const slug = await uniqueSlug(input.name, db)
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } })
  const internal = await isCompanyEmail(user?.email)
  const organization = await db.organization.create({ data: {
    name: input.name, slug, legalName: input.legalName, businessType: input.businessType, industry: input.industry,
    website: input.website, email: input.email, phone: input.phone, country: input.country || "IN", state: input.state,
    billingAddress: input.billingAddress, billingCity: input.billingCity, billingPostalCode: input.billingPostalCode,
    timezone: input.timezone || "Asia/Kolkata", gstin: input.gstin,
    status: internal ? "ACTIVE" : "TRIAL", billingExempt: internal,
    memberships: { create: { userId, role: "OWNER", status: "ACTIVE" } },
    onboarding: { create: {
      currentStep: "ACCOUNT_CREATED", status: "ACCOUNT_CREATED", wabaIntent: input.wabaIntent || "CREATE_OR_SELECT",
      currentProvider: input.currentProvider, migrationPhone: input.migrationPhone, existingWabaId: input.existingWabaId,
      issueType: input.issueType, issueDetails: input.issueDetails, hasMetaPortfolio: input.hasMetaPortfolio,
      migrationStatus: input.wabaIntent === "MIGRATE" ? "REQUESTED" : null,
    } },
  } })
  const trialPlan = internal ? null
    : await db.plan.findFirst({ where: { slug: "business", status: true } }) || await db.plan.findUnique({ where: { slug: "starter" } })
  if (trialPlan) {
    const trialEnd = new Date(Date.now() + (await getBillingSettings()).trialDays * 86_400_000)
    await db.subscription.create({ data: { organizationId: organization.id, planId: trialPlan.id, status: "TRIAL",
      startDate: new Date(), trialEndsAt: trialEnd, currentPeriodStart: new Date(), currentPeriodEnd: trialEnd } })
  }
  return organization
}
