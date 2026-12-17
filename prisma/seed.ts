import { randomBytes } from "node:crypto"
import "dotenv/config"
import { DEFAULT_PLAN_FEATURES, toFeatureJson } from "../lib/billing/features"
import { createWorkspace } from "../lib/workspaces"
import { FLOW_PRESETS } from "../lib/flows/presets"
import bcrypt           from "bcryptjs"
import { prisma }       from "../lib/db/prisma"

async function main() {
  console.log("\n==============================================")
  console.log("🌱 ZKWAConnect v4.0.6 — Seeding database")
  console.log("==============================================\n")

  // Plans
  const plans = [
    { name:"Free",         slug:"free",         monthlyPrice:0,    annualPrice:0,      maxUsers:1,   maxPhoneNumbers:1,  maxMessages:250,    maxClients:0, maxAdAccounts:0 },
    { name:"Basic",        slug:"basic",        description:"WhatsApp essentials, basic campaigns and up to 2 chatbots.", monthlyPrice:999,  annualPrice:9990,   maxUsers:1,   maxPhoneNumbers:1,  maxMessages:1000,   maxClients:0, maxAdAccounts:0, maxWorkflows:2 },
    { name:"Starter",      slug:"starter",      description:"WhatsApp growth with Meta Click-to-WhatsApp campaign tools.", monthlyPrice:1499, annualPrice:14990,  maxUsers:3,   maxPhoneNumbers:1,  maxMessages:1000,   maxClients:0, maxAdAccounts:1, maxWorkflows:null },
    { name:"Business",     slug:"business",     monthlyPrice:2499, annualPrice:24990,  maxUsers:10,  maxPhoneNumbers:3,  maxMessages:10000,  maxClients:0, maxAdAccounts:3 },
    { name:"Professional", slug:"professional", monthlyPrice:4999, annualPrice:49990,  maxUsers:25,  maxPhoneNumbers:10, maxMessages:50000,  maxClients:0, maxAdAccounts:10 },
    { name:"Enterprise",   slug:"enterprise",   monthlyPrice:9999, annualPrice:99990,  maxUsers:100, maxPhoneNumbers:25, maxMessages:100000, maxClients:25, maxAdAccounts:50 },
    { name:"Twilio",       slug:"twilio",       monthlyPrice:1499, annualPrice:14990, maxUsers:3,   maxPhoneNumbers:1,  maxMessages:1000,   maxClients:0, maxAdAccounts:0 },
  ]
  for (const p of plans) {
    await prisma.plan.upsert({ where:{ slug:p.slug }, update:{},
      create: { ...p, features: toFeatureJson(DEFAULT_PLAN_FEATURES[p.slug] || DEFAULT_PLAN_FEATURES.starter), isPopular: p.slug === "business", status: p.slug !== "twilio" } })
    console.log(`  ✅ Plan: ${p.name} (₹${p.monthlyPrice}/mo)`)
  }

  // Demo account: local development only (or SEED_DEMO=on). Never on the live site by default.
  const production = process.env.NODE_ENV === "production"
  if (process.env.SEED_DEMO === "on" || (!production && process.env.SEED_DEMO !== "off")) {
    const demoUser = await prisma.user.upsert({
      where:  { email:"demo@zkwaconnect.in" },
      update: { name:"Demo User", passwordHash: await bcrypt.hash("demo1234",12), status:"ACTIVE", adminRole:"NONE", twoFactorEnabledAt:null },
      create: { email:"demo@zkwaconnect.in", name:"Demo User",
        passwordHash: await bcrypt.hash("demo1234",12), status:"ACTIVE" },
    })
    console.log(`  ✅ Demo user: ${demoUser.email}`)

    const demoOrg = await prisma.organization.upsert({
      where:  { slug:"demo-org" },
      update: {},
      create: { name:"Demo Business", slug:"demo-org",
        country:"IN", timezone:"Asia/Kolkata", currency:"INR", status:"TRIAL" },
    })
    console.log(`  ✅ Demo org: ${demoOrg.name}`)

    await prisma.membership.upsert({
      where:  { organizationId_userId:{ organizationId:demoOrg.id, userId:demoUser.id } },
      update: {},
      create: { organizationId:demoOrg.id, userId:demoUser.id, role:"OWNER", status:"ACTIVE" },
    })

    // Isolated demo tenants let the client portal demonstrate two separate homecare agencies.
    // They use demo-specific slugs so they can never attach the demo user to a live client workspace.
    const demoHomecareClients = [
      { name:"Muruga Homecare Service Demo", slug:"muruga-homecare-service-demo", legalName:"Muruga Homecare Service",
        website:"https://murugahomecare.com", email:"murugahomecareservice@gmail.com", phone:"+91 8925677119", flowId:"muruga-homecare" },
      { name:"Sai Mangala Homecare Service Demo", slug:"sai-mangala-homecare-service-demo", legalName:"Sai Mangala Homecare Service",
        website:"https://saimangalahomecare.com", email:"saimangalahomecare@gmail.com", phone:"+91 7358120119", flowId:"sai-mangala-homecare" },
    ]
    for (const client of demoHomecareClients) {
      const existing = await prisma.organization.findUnique({ where:{ slug:client.slug } })
      const organization = existing || await createWorkspace(demoUser.id, {
        name:client.name, legalName:client.legalName, businessType:"Homecare Service Agency", industry:"Home Care and Home Nursing",
        website:client.website, email:client.email, phone:client.phone, country:"IN", state:"Tamil Nadu", timezone:"Asia/Kolkata",
      })
      await prisma.membership.upsert({ where:{ organizationId_userId:{ organizationId:organization.id, userId:demoUser.id } },
        update:{ status:"ACTIVE", role:"OWNER" }, create:{ organizationId:organization.id, userId:demoUser.id, role:"OWNER", status:"ACTIVE" } })
      await prisma.onboarding.upsert({ where:{ organizationId:organization.id }, update:{},
        create:{ organizationId:organization.id, currentStep:"NOT_STARTED", status:"NOT_STARTED" } })
      const preset = FLOW_PRESETS.find(item => item.id === client.flowId)
      if (!preset) throw new Error(`Missing demo intake flow: ${client.flowId}`)
      const workflow = await prisma.workflow.findFirst({ where:{ organizationId:organization.id, name:preset.name }, select:{ id:true } })
      if (!workflow) {
        const start = preset.flow.nodes.find(node => node.type === "start")
        await prisma.workflow.create({ data:{ organizationId:organization.id, name:preset.name,
          triggerType:start?.data.triggerType || "WELCOME", triggerValue:(start?.data.keywords || []).join(", "),
          replyText:"", handoffToHuman:true, status:"PAUSED", priority:20, flow:preset.flow as any } })
      }
    }

    await prisma.onboarding.upsert({
      where:  { organizationId:demoOrg.id },
      update: {},
      create: { organizationId:demoOrg.id, currentStep:"NOT_STARTED", status:"NOT_STARTED" },
    })

    const starter = await prisma.plan.findUnique({ where:{ slug:"starter" } })
    if (starter) {
      const subId = `sub_demo_${demoOrg.id.slice(0,8)}`
      await prisma.subscription.upsert({
        where:  { id:subId },
        update: {},
        create: { id:subId, organizationId:demoOrg.id, planId:starter.id,
          status:"TRIAL", startDate:new Date(),
          trialEndsAt:new Date(Date.now()+7*86_400_000),
          currentPeriodStart:new Date(), currentPeriodEnd:new Date(Date.now()+7*86_400_000) },
      })
      console.log("  ✅ Demo subscription: Starter TRIAL (7 days)")
    }
  }

  // WABA / Company Owner Account (ZKandhavel Infotech)
  const wabaEmail = (process.env.WABA_EMAIL || process.env.SEED_ADMIN_EMAIL || "zkandhavelinfotech@gmail.com").toLowerCase()
  const wabaPassword = process.env.WABA_PASSWORD || process.env.SEED_ADMIN_PASSWORD || (production ? "" : randomBytes(18).toString("base64url"))
  if (!wabaPassword) throw new Error("Set WABA_PASSWORD or SEED_ADMIN_PASSWORD before seeding production.")
  const existingWaba = await prisma.user.findUnique({ where: { email: wabaEmail } })
  const wabaUser = await prisma.user.upsert({
    where: { email: wabaEmail },
    update: { name: "ZKandhavel Infotech Super Admin", status: "ACTIVE", adminRole: "SUPER_ADMIN" },
    create: {
      email: wabaEmail,
      name: "ZKandhavel Infotech Super Admin",
      passwordHash: await bcrypt.hash(wabaPassword, 12),
      status: "ACTIVE",
      adminRole: "SUPER_ADMIN",
    },
  })
  console.log(`  ✅ WABA user: ${wabaUser.email}`)

  const wabaOrg = await prisma.organization.upsert({
    where: { slug: "zkandavel-infotech" },
    update: {},
    create: {
      name: "ZKandhavel Infotech",
      slug: "zkandavel-infotech",
      email: wabaEmail,
      billingExempt: true,
      country: "IN",
      timezone: "Asia/Kolkata",
      currency: "INR",
      status: "ACTIVE",
    },
  })

  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: wabaOrg.id, userId: wabaUser.id } },
    update: {},
    create: { organizationId: wabaOrg.id, userId: wabaUser.id, role: "OWNER", status: "ACTIVE" },
  })

  // Admin user
  // Live requires an explicit strong password; no shared fallback credential exists.
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "zkandhavelinfotech@gmail.com").toLowerCase()
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || (adminEmail === wabaEmail ? wabaPassword : (production ? "" : randomBytes(18).toString("base64url")))
  if (!adminPassword) throw new Error("Set SEED_ADMIN_PASSWORD before seeding production.")
  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } })
  const adminUser = await prisma.user.upsert({
    where:  { email:adminEmail },
    update: { name:"ZKandhavel Infotech Super Admin", status:"ACTIVE", adminRole:"SUPER_ADMIN" },
    create: { email:adminEmail, name:"ZKandhavel Infotech Super Admin",
      passwordHash: await bcrypt.hash(adminPassword,12),
      status:"ACTIVE", adminRole:"SUPER_ADMIN" },
  })
  console.log(`  ✅ Admin user: ${adminUser.email}`)

  console.log("\n==============================================")
  console.log("🎉 SEED COMPLETE")
  console.log("==============================================")
  console.log(`  WABA     : ${wabaEmail} / ${existingWaba ? "(existing account — password unchanged)" : wabaPassword}`)
  if (!production) console.log("  Customer : demo@zkwaconnect.in  / demo1234")
  console.log(`  Admin    : ${adminEmail} / ${existingAdmin ? "(existing account — password unchanged)" : adminPassword}`)
  console.log("==============================================\n")
}

main()
  .catch(e => { console.error("❌ Seed failed:", e); process.exit(1) })
  .finally(() => prisma.$disconnect())
