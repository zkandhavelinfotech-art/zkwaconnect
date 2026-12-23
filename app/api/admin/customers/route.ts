import { NextResponse } from "next/server"
import { forgetPlanCache, planState } from "@/lib/billing/limits"
import { z } from "zod"
import { insensitive, prisma } from "@/lib/db/prisma"
import { getSession }    from "@/lib/auth/session"
import { createGstInvoice } from "@/lib/billing/invoices"
import { hashPassword } from "@/lib/auth/password"
import { createWorkspace } from "@/lib/workspaces"
import { setActiveWorkspace } from "@/lib/auth/session"
import { isDemoWorkspaceSlug } from "@/lib/workspaces/demo"

async function assertAdmin() {
  const s = await getSession()
  if (!s?.user || !["SUPER_ADMIN","ADMIN","SUPPORT"].includes(s.user.adminRole))
    throw new Error("Admin access required")
  return s.user
}

export async function GET(req: Request) {
  try {
    await assertAdmin()
    const url  = new URL(req.url)
    const q    = url.searchParams.get("q") || ""
    const page = Math.max(1, Number(url.searchParams.get("page") || 1))
    const limit = 25

    const where: any = q ? {
      OR: [
        { name:  { contains: q, ...insensitive() } },
        { email: { contains: q, ...insensitive() } },
      ]
    } : {}

    const [total, organizations, plans, signupRequests] = await Promise.all([
      prisma.organization.count({ where }),
      prisma.organization.findMany({
        where,
        include: {
          memberships:   { where: { role: "OWNER" }, include: { user: { select: { name:true, email:true } } }, take: 1 },
          subscriptions: { where: { status: { not: "PENDING_PAYMENT" } }, include: { plan: true }, orderBy: { createdAt: "desc" }, take: 1 },
          onboarding:    { select: { currentStep: true, phoneVerified: true } },
          wabas: {
            include: {
              phoneNumbers: {
                select: {
                  id: true,
                  phoneNumber: true,
                  phoneNumberId: true,
                  displayName: true,
                  status: true,
                  verificationStatus: true,
                  qualityRating: true,
                },
              },
            },
            orderBy: { updatedAt: "desc" },
            take: 20,
          },
          metaConnections: { select: { id:true, status:true, businessManagerId:true, updatedAt:true }, take: 1 },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit, take: limit,
      }),
      prisma.plan.findMany({ where: { status:true }, orderBy: { monthlyPrice:"asc" }, select: { id:true, name:true, monthlyPrice:true } }),
      prisma.auditLog.findMany({
        where: { action: "SIGNUP_REQUESTED" },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id:true, metadata:true, createdAt:true },
      }),
    ])
    const withUsage = await Promise.all(organizations.map(async organization => {
      const state = await planState(organization.id)
      return { ...organization, isDemo: isDemoWorkspaceSlug(organization.slug),
        planUsage: { planName: state.planName, status: state.status, limits: state.limits, usage: state.usage } }
    }))
    return NextResponse.json({ organizations: withUsage, plans, signupRequests, total, page, pages: Math.ceil(total / limit) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Forbidden" }, { status: 403 })
  }
}

// SaaS-owner provisioning: creates the client's isolated tenant and login in one operation.
// The platform admin is added as an ADMIN member so they can enter the tenant and complete Meta onboarding.
export async function POST(req: Request) {
  try {
    const admin = await assertAdmin()
    const input = z.object({
      organizationName: z.string().trim().min(2).max(100),
      ownerName: z.string().trim().min(2).max(100),
      email: z.string().trim().email(),
      password: z.string().min(10).max(128),
      phone: z.string().trim().max(24).optional(),
      internal: z.boolean().default(false),
      signupRequestId: z.string().min(1).optional(),
    }).parse(await req.json())
    const email = input.email.toLowerCase()
    if (await prisma.user.findUnique({ where: { email } }))
      return NextResponse.json({ error: "A user with this email already exists." }, { status: 409 })

    const owner = await prisma.user.create({ data: {
      name: input.ownerName, email, phone: input.phone || null,
      passwordHash: await hashPassword(input.password), passwordChangedAt: new Date(),
    } })
    try {
      const workspace = await createWorkspace(owner.id, { name: input.organizationName })
      await prisma.$transaction([
        prisma.membership.upsert({
          where: { organizationId_userId: { organizationId: workspace.id, userId: admin.id } },
          create: { organizationId: workspace.id, userId: admin.id, role: "ADMIN", status: "ACTIVE" },
          update: { role: "ADMIN", status: "ACTIVE" },
        }),
        prisma.organization.update({ where: { id: workspace.id }, data: {
          ...(input.internal ? { billingExempt: true, status: "ACTIVE" } : {}),
          email, phone: input.phone || null,
        } }),
        prisma.auditLog.create({ data: {
          userId: admin.id, organizationId: workspace.id, actorType: "ADMIN", action: "CUSTOMER_PROVISIONED", resource: "Organization", resourceId: workspace.id,
          metadata: { ownerEmail: email, managedOnboarding: true },
        } }),
        ...(input.signupRequestId ? [prisma.auditLog.updateMany({
          where: { id: input.signupRequestId, action: "SIGNUP_REQUESTED" },
          data: { action: "SIGNUP_REQUEST_FULFILLED", resourceId: workspace.id, organizationId: workspace.id, userId: admin.id },
        })] : []),
      ])
      return NextResponse.json({
        ok: true, workspace: { id: workspace.id, name: workspace.name, slug: workspace.slug },
        login: { email, loginUrl: "/login" },
        message: `${workspace.name} was created. Open onboarding to connect the client's Meta assets before sharing credentials.`,
      }, { status: 201 })
    } catch (error) {
      await prisma.user.delete({ where: { id: owner.id } }).catch(() => null)
      throw error
    }
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not provision customer."
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

export async function PATCH(req: Request) {
  try {
    await assertAdmin()
    const input = z.object({
      id: z.string().min(1),
      action: z.enum(["suspend", "activate", "extend-trial", "assign-plan", "set-internal", "open-onboarding", "switch-waba", "switch-workspace"]),
      internal: z.boolean().optional(),
      trialDays: z.number().int().min(1).max(365).optional(),
      planId: z.string().min(1).optional(),
      wabaId: z.string().optional(),
    }).parse(await req.json())
    const { id, action, trialDays, planId, wabaId } = input
    if (action === "switch-waba" && wabaId) {
      const targetWaba = await prisma.waba.findFirst({
        where: { organizationId: id, wabaId },
        include: { phoneNumbers: true },
      })
      if (!targetWaba) return NextResponse.json({ error: "WABA not found for this tenant." }, { status: 404 })

      await prisma.$transaction([
        prisma.waba.update({ where: { id: targetWaba.id }, data: { status: "CONNECTED" } }),
        prisma.phoneNumber.updateMany({ where: { wabaId: targetWaba.id }, data: { status: "CONNECTED" } }),
        prisma.waba.updateMany({ where: { organizationId: id, id: { not: targetWaba.id } }, data: { status: "DISCONNECTED" } }),
        prisma.onboarding.upsert({
          where: { organizationId: id },
          create: { organizationId: id, metaConnected: true, wabaCreated: true, phoneRegistered: targetWaba.phoneNumbers.length > 0, phoneVerified: targetWaba.phoneNumbers.length > 0, currentStep: "COMPLETED", status: "COMPLETED" },
          update: { metaConnected: true, wabaCreated: true, phoneRegistered: targetWaba.phoneNumbers.length > 0, phoneVerified: targetWaba.phoneNumbers.length > 0, currentStep: "COMPLETED", status: "COMPLETED" },
        }),
      ])
      return NextResponse.json({ ok: true, message: `Activated WABA ${targetWaba.name} (${targetWaba.wabaId}) as active sending account.` })
    }
    if (action === "open-onboarding" || action === "switch-workspace") {
      const admin = await assertAdmin()
      await prisma.membership.upsert({
        where: { organizationId_userId: { organizationId: id, userId: admin.id } },
        create: { organizationId: id, userId: admin.id, role: "ADMIN", status: "ACTIVE" },
        update: { role: "ADMIN", status: "ACTIVE" },
      })
      await setActiveWorkspace(id)
      return NextResponse.json({ ok: true, redirect: action === "open-onboarding" ? "/onboarding" : "/app/settings" })
    }
    if (action === "set-internal") {
      const updated = await prisma.organization.update({ where: { id }, data: { billingExempt: Boolean(input.internal), ...(input.internal ? { status: "ACTIVE" } : {}) } })
      forgetPlanCache(id)
      return NextResponse.json({ ok: true, tenant: updated, message: input.internal ? "Marked internal: all features, no limits, no charges." : "Back on normal plans and limits." })
    }
    const org = await prisma.organization.findUnique({ where: { id } })
    if (!org) return NextResponse.json({ error: "Organization not found" }, { status: 404 })

    if (action === "suspend") {
      const updated = await prisma.organization.update({ where: { id }, data: { status: "SUSPENDED" } })
      return NextResponse.json({ ok: true, tenant: updated, message: `${org.name} suspended.` })
    }

    if (action === "activate") {
      const updated = await prisma.organization.update({ where: { id }, data: { status: "ACTIVE" } })
      return NextResponse.json({ ok: true, tenant: updated, message: `${org.name} activated.` })
    }

    if (action === "extend-trial") {
      const days = trialDays || 14
      const sub = await prisma.subscription.findFirst({ where: { organizationId: id }, orderBy: { createdAt: "desc" } })
      if (!sub) return NextResponse.json({ error: "No subscription to extend." }, { status: 400 })
      const currentEnd = sub.trialEndsAt ? new Date(sub.trialEndsAt) : new Date()
      const newEnd = new Date(Math.max(currentEnd.getTime(), Date.now()) + days * 86_400_000)
      const updated = await prisma.subscription.update({
        where: { id: sub.id },
        data: { status: "TRIAL", trialEndsAt: newEnd, currentPeriodEnd: newEnd },
      })
      forgetPlanCache(id)
      return NextResponse.json({ ok: true, subscription: updated, message: `Trial extended by ${days} days until ${newEnd.toLocaleDateString()}.` })
    }

    if (action === "assign-plan" && planId) {
      if (!org.billingAddress || !org.billingCity || !org.state || !org.billingPostalCode)
        return NextResponse.json({ error: "Tenant needs a complete billing profile before plan assignment." }, { status: 400 })
      const [plan, current] = await Promise.all([
        prisma.plan.findFirst({ where: { id: planId, status:true } }),
        prisma.subscription.findFirst({ where: { organizationId:id, status:{in:["TRIAL","ACTIVE","PAST_DUE"]} },
          include:{plan:true},orderBy:{createdAt:"desc"} }),
      ])
      if (!plan) return NextResponse.json({ error: "Plan not found." }, { status: 404 })
      if (current && Number(plan.monthlyPrice) <= Number(current.plan.monthlyPrice))
        return NextResponse.json({ error: "Select a higher-priced plan." }, { status: 400 })
      const start = new Date()
      const end = new Date(start)
      end.setMonth(end.getMonth() + 1)
      const result = await prisma.$transaction(async tx => {
        const subscription = await tx.subscription.create({
          data:{organizationId:id,planId:plan.id,status:"PAST_DUE",startDate:start,currentPeriodStart:start,currentPeriodEnd:end},
        })
        const invoice = await createGstInvoice(tx, org, subscription.id, Number(plan.monthlyPrice))
        return {subscription,invoice}
      })
      return NextResponse.json({ok:true,subscriptionId:result.subscription.id,
        invoice:{id:result.invoice.id,invoiceNumber:result.invoice.invoiceNumber,total:result.invoice.total}}, {status:201})
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to update tenant" }, { status: 400 })
  }
}
