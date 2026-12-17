import { NextResponse } from "next/server"
import { z } from "zod"
import { Prisma } from "@/generated/prisma/client"
import { prisma }        from "@/lib/db/prisma"
import { getSession }    from "@/lib/auth/session"
import { audienceWhere, materializeRecipients } from "@/lib/campaigns/audience"
import { syncCampaignCounts } from "@/lib/campaigns/worker"
import { mappingProblems, readMapping, templateVariableNumbers } from "@/lib/campaigns/variables"
import { countContactTags } from "@/lib/contacts/tags"
import { effectiveMode, getMessagingSettings, normalizeCategory } from "@/lib/billing/messaging"
import { priceOf, walletRateCardReady } from "@/lib/billing/messaging-pricing"
import { planState } from "@/lib/billing/limits"

export const maxDuration=60

async function getOrg() {
  const session = await getSession()
  const m = session?.user.memberships.find(m => m.status === "ACTIVE")
  if (!m) throw new Error("Unauthorized")
  return { organizationId: m.organizationId, role: m.role }
}

export async function GET(req: Request) {
  try {
    const { organizationId } = await getOrg()
    const url    = new URL(req.url)
    const status = url.searchParams.get("status")
    if (url.searchParams.has("estimate")) {
      const audienceType = url.searchParams.get("audienceType") || (url.searchParams.get("labels") ? "TAGS" : "ALL")
      const labels = (url.searchParams.get("labels") || "").split(",").map(label => label.trim()).filter(Boolean)
      const recipientWhere = await audienceWhere(organizationId, audienceType, labels)
      const count = await prisma.contact.count({ where: recipientWhere })
      const templateId = url.searchParams.get("templateId")
      const phoneNumberId = url.searchParams.get("phoneNumberId")
      if (!templateId || !phoneNumberId) return NextResponse.json({ count, quote: null })
      if (count > 500) return NextResponse.json({ count, quote: null, quoteError: "Campaign launches are capped at 500 contacts. Narrow the audience before estimating costs." })
      const [template, organization, settings, state] = await Promise.all([
        prisma.template.findFirst({ where: { id: templateId, organizationId }, select: { category: true } }),
        prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { currency: true, messagingBillingMode: true, billingExempt: true } }),
        getMessagingSettings(), planState(organizationId),
      ])
      if (!template) return NextResponse.json({ count, quote: null, quoteError: "Choose a template in this workspace to estimate message costs." })
      const category = normalizeCategory(template.category)
      const recipients = await prisma.contact.findMany({ where: recipientWhere, take: 500, select: { id: true } })
      let serviceWindowFreeMessages = 0
      if (category === "UTILITY" && recipients.length) {
        const recentInbound = await prisma.conversation.findMany({
          where: { organizationId, phoneNumberId, contactId: { in: recipients.map(row => row.id) }, messages: { some: { direction: "INBOUND", createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } } },
          select: { contactId: true }, distinct: ["contactId"],
        })
        serviceWindowFreeMessages = recentInbound.length
      }
      const billableMessages = Math.max(0, count - serviceWindowFreeMessages)
      const mode = organization.billingExempt ? "DIRECT" : effectiveMode(settings, organization.messagingBillingMode)
      const rateCardReviewed = Boolean(settings.rateCardReviewedAt && settings.rateCardSource.trim())
      const pricingReady = billableMessages === 0 || (rateCardReviewed && walletRateCardReady(settings, mode, category))
      const currencyMatches = organization.currency.toUpperCase() === settings.currency.toUpperCase()
      const unit = priceOf(settings, mode, category)
      const estimatedMetaCost = pricingReady && currencyMatches ? settings.metaRates[category] * billableMessages : null
      const estimatedWalletDebit = pricingReady && currencyMatches ? unit.wallet * billableMessages : null
      const estimatedZkwaFee = estimatedWalletDebit == null ? null : mode === "RESELLER"
        ? Math.max(0, estimatedWalletDebit - (settings.metaRates[category] * billableMessages))
        : estimatedWalletDebit
      const remainingPlanMessages = state.limits.messages == null ? null : Math.max(0, state.limits.messages - state.usage.messages)
      return NextResponse.json({ count, quote: { category, mode, currency: organization.currency, currencyMatches, pricingReady,
        rateCardReviewedAt: settings.rateCardReviewedAt || null, rateCardSource: settings.rateCardSource || null,
        totalMessages: count, serviceWindowFreeMessages, billableMessages, estimatedMetaCost, estimatedZkwaFee,
        estimatedWalletDebit, remainingPlanMessages, planLimitExceeded: remainingPlanMessages != null && count > remainingPlanMessages,
        metaAllowanceNote: "Account-level Meta free allowances are not deducted because availability is not exposed reliably by the connected account. Eligible utility messages inside an open 24-hour service window are estimated as free." } })
    }
    const [campaigns, phoneNumbers, templates, audienceTags] = await Promise.all([
      prisma.campaign.findMany({
        where:   { organizationId, ...(status ? { status } : {}) },
        include: {
          phoneNumber: { select: { displayName:true, phoneNumber:true } },
          template:    { select: { name:true, language:true, status:true, content:true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.phoneNumber.findMany({
        where: { waba: { organizationId }, status: "CONNECTED" },
        select: { id:true, phoneNumber:true, displayName:true, wabaId:true },
      }),
      prisma.template.findMany({ where: { organizationId }, orderBy: { updatedAt:"desc" } }),
      countContactTags(organizationId, true),
    ])
    return NextResponse.json({ campaigns, phoneNumbers, templates, audienceTags })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Unauthorized" }, { status: 401 })
  }
}

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phoneNumberId: z.string().min(1),
  templateId: z.string().min(1),
  audienceType: z.enum(["ALL", "TAGS", "RETARGET"]),
  audienceLabels: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  templateParameters: z.record(z.string().regex(/^\d{1,2}$/),z.string().max(1024)).default({}),
})

export async function POST(req: Request) {
  try {
    const { organizationId } = await getOrg()
    const input = createSchema.parse(await req.json())
    if (input.audienceType === "TAGS" && input.audienceLabels.length === 0)
      return NextResponse.json({ error: "Choose at least one contact label." }, { status: 400 })
    if (input.audienceType === "RETARGET" && input.audienceLabels.length === 0)
      return NextResponse.json({ error: "Invalid retargeting campaign configuration." }, { status: 400 })

    const [phoneNumber, template] = await Promise.all([
      prisma.phoneNumber.findFirst({
        where: { id: input.phoneNumberId, waba: { organizationId }, status: "CONNECTED" },
      }),
      prisma.template.findFirst({
        where: { id: input.templateId, organizationId, status: "APPROVED" },
      }),
    ])
    if (!phoneNumber) return NextResponse.json({ error: "Choose a connected phone number in this workspace." }, { status: 400 })
    if (!template) return NextResponse.json({ error: "Choose an approved WhatsApp template." }, { status: 400 })
    if (template.wabaId !== phoneNumber.wabaId)
      return NextResponse.json({ error: "The selected template belongs to a different WhatsApp account." }, { status: 400 })

    const audienceWhereClause = await audienceWhere(organizationId, input.audienceType, input.audienceLabels)
    const totalCount = await prisma.contact.count({ where: audienceWhereClause })
    const campaign = await prisma.campaign.create({
      data: {
        organizationId,
        phoneNumberId: phoneNumber.id,
        templateId: template.id,
        name: input.name,
        audienceType: input.audienceType,
        audienceLabels: input.audienceType !== "ALL" ? input.audienceLabels : undefined,
        templateParameters: input.templateParameters as Prisma.InputJsonValue,
        totalCount,
        status: "DRAFT",
      },
      include: {
        phoneNumber: { select: { displayName:true, phoneNumber:true } },
        template: { select: { name:true, language:true, status:true } },
      },
    })
    return NextResponse.json({ campaign, message: "Campaign draft saved. Launch it from the campaign list when ready." }, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not create campaign." }, { status: 400 })
  }
}

export async function PATCH(req: Request) {
  try {
    const { organizationId } = await getOrg()
    const { id, action }     = await req.json() as { id:string; action:string }
    const campaign = await prisma.campaign.findFirst({ where: { id, organizationId },include:{template:true,phoneNumber:true} })
    if (!campaign) return NextResponse.json({ error: "Not found" }, { status: 404 })

    if(action==="launch"){
      if(!campaign.template||campaign.template.status!=="APPROVED")
        return NextResponse.json({error:"Campaign requires an approved WhatsApp template."},{status:400})
      if(campaign.status!=="DRAFT"&&campaign.status!=="PAUSED")
        return NextResponse.json({error:"Only draft or paused campaigns can launch."},{status:409})
      const labels=Array.isArray(campaign.audienceLabels)?campaign.audienceLabels.filter((label):label is string=>typeof label==="string"):[]
      const where=await audienceWhere(organizationId,campaign.audienceType,labels,campaign.segmentId)
      const audienceCount=await prisma.contact.count({where})
      if(audienceCount===0)return NextResponse.json({error:"No opted-in contacts match this campaign audience."},{status:400})
      if(audienceCount>500)return NextResponse.json({error:"This launch is limited to 500 recipients. Narrow the audience with contact labels."},{status:400})
      const numbers=templateVariableNumbers(campaign.template.content)
      const mapping=readMapping(campaign.variableMapping,campaign.templateParameters)
      const problems=mappingProblems(numbers,mapping)
      if(problems.length)return NextResponse.json({error:problems[0]},{status:400})

      // Queue recipients first; only the shared worker may deliver. It atomically claims
      // each row, enforces billing/quota, retries definitive provider rejections, and keeps
      // already-sent recipients from being duplicated when a paused campaign resumes.
      await materializeRecipients(id)
      const queued=await prisma.campaignRecipient.count({where:{campaignId:id,status:"QUEUED"}})
      if(!queued)return NextResponse.json({error:"No queued recipients remain. Review the campaign report or create a new campaign to target these contacts again."},{status:409})
      await prisma.campaign.update({where:{id},data:{status:"RUNNING",startedAt:campaign.startedAt||new Date(),completedAt:null,pausedReason:null}})
      await syncCampaignCounts(id)
      const updated=await prisma.campaign.findUniqueOrThrow({where:{id}})
      return NextResponse.json({campaign:updated,message:`Campaign queued for ${queued} recipient(s). Delivery status will update as the worker processes the queue.`})
    }

    const newStatus: Record<string,string> = {
      pause:"PAUSED", resume:"RUNNING", cancel:"CANCELLED"
    }
    if (!newStatus[action]) return NextResponse.json({ error: "Invalid action" }, { status: 400 })

    const updated = await prisma.campaign.update({
      where: { id },
      data:  {
        status: newStatus[action],
        ...(action === "cancel" ? { completedAt: new Date() } : {}),
      },
    })
    return NextResponse.json({ campaign: updated })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 })
  }
}

export async function DELETE(req: Request) {
  try {
    const { organizationId } = await getOrg()
    const id = new URL(req.url).searchParams.get("id") || ""
    if (!id) return NextResponse.json({ error: "Campaign ID is required." }, { status: 400 })
    const campaign = await prisma.campaign.findFirst({ where: { id, organizationId } })
    if (!campaign) return NextResponse.json({ error: "Campaign not found." }, { status: 404 })
    if (["RUNNING", "STARTING"].includes(campaign.status))
      return NextResponse.json({ error: "Pause or cancel a running campaign before deleting it." }, { status: 400 })
    await prisma.campaign.delete({ where: { id } })
    return NextResponse.json({ ok: true, message: `Campaign "${campaign.name}" deleted.` })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not delete campaign." }, { status: 400 })
  }
}
