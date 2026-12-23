import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/db/prisma"
import { metaGraph, metaGraphAll } from "@/lib/meta/graph"
import { TEMPLATE_LIBRARY } from "@/lib/templates/library"

type MetaTemplate = {
  id: string
  name: string
  language: string
  category: string
  status?: string
  components?: { type?: string; text?: string; [key: string]: unknown }[]
  rejected_reason?: string
}

function industryWelcome(industry: string | null, businessName: string) {
  const normalized = (industry || "").toLowerCase()
  const libraryIndustry = normalized.includes("home") || normalized.includes("nursing") || normalized.includes("care")
    ? "Homecare"
    : normalized.includes("software") || normalized.includes("saas") || normalized.includes("technology") || normalized === "it"
      ? "IT & Software"
      : "General"
  const preset = TEMPLATE_LIBRARY.find(template => template.industry === libraryIndustry && /welcome/i.test(template.name))
  if (preset) {
    const variableCount = [...preset.body.matchAll(/\{\{(\d+)\}\}/g)].length
    const examples = preset.examples.slice(0, variableCount)
    if (variableCount > 1) examples[1] = businessName
    return { body: preset.body, examples }
  }

  const industryLabel = (industry || "customer support").trim().slice(0, 80)
  return {
    body: "Hi {{1}}, welcome to {{2}}! Thanks for contacting our {{3}} team. Reply to this message with your question or requirement and we will help you with the next step.",
    examples: ["Priya", businessName, industryLabel],
  }
}

/** Creates or syncs the tenant's industry-aware welcome template with Meta. */
export async function ensureDefaultWelcomeTemplate(input: {
  organizationId: string
  wabaDbId: string
  metaWabaId: string
  accessToken: string
}) {
  const organization = await prisma.organization.findUnique({
    where: { id: input.organizationId },
    select: { name: true, industry: true },
  })
  if (!organization) throw new Error("Workspace profile was not found.")

  const welcome = industryWelcome(organization.industry, organization.name)
  const slug = (organization.industry || "general").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "general"
  const name = `zk_welcome_${slug}`
  const language = "en_US"
  const components = [{
    type: "BODY",
    text: welcome.body,
    example: { body_text: [welcome.examples] },
  }]

  const existing = (await metaGraphAll<MetaTemplate>(
    `${input.metaWabaId}/message_templates?fields=id,name,language,category,status,components,rejected_reason&limit=100`,
    input.accessToken,
  )).find(template => template.name === name && template.language === language)

  const submitted = existing || await metaGraph<MetaTemplate>(`${input.metaWabaId}/message_templates`, input.accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, language, category: "MARKETING", components }),
  })
  if (!submitted.id) throw new Error("Meta did not return an ID for the welcome template.")

  return prisma.template.upsert({
    where: { organizationId_wabaId_name_language: {
      organizationId: input.organizationId,
      wabaId: input.wabaDbId,
      name,
      language,
    } },
    create: {
      organizationId: input.organizationId,
      wabaId: input.wabaDbId,
      metaTemplateId: submitted.id,
      name,
      language,
      category: submitted.category || "MARKETING",
      status: submitted.status || "PENDING",
      content: submitted.components?.find(component => component.type === "BODY")?.text || welcome.body,
      components: (submitted.components || components) as Prisma.InputJsonValue,
      rejectionReason: submitted.rejected_reason || null,
    },
    update: {
      metaTemplateId: submitted.id,
      category: submitted.category || "MARKETING",
      status: submitted.status || "PENDING",
      content: submitted.components?.find(component => component.type === "BODY")?.text || welcome.body,
      components: (submitted.components || components) as Prisma.InputJsonValue,
      rejectionReason: submitted.rejected_reason || null,
    },
  })
}
