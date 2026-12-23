import { prisma } from "@/lib/db/prisma"
import { metaGraphAll } from "@/lib/meta/graph"

export type MetaTemplateComponent = {
  type: "HEADER" | "BODY" | "FOOTER" | "BUTTONS" | string
  format?: "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | "LOCATION" | string
  text?: string
  buttons?: Array<{
    type: "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | "COPY_CODE" | "FLOW" | string
    text: string
    url?: string
    phone_number?: string
  }>
  [key: string]: unknown
}

export type MetaTemplate = {
  id: string
  name: string
  language: string
  category: string
  status: string
  components?: MetaTemplateComponent[]
  rejected_reason?: string
}

function extractBodyText(components?: MetaTemplateComponent[]): string | null {
  return components?.find(c => c.type === "BODY")?.text || null
}

/**
 * Synchronizes approved and pending message templates from Meta Graph API into the local database.
 * Auto-called during WABA migration, onboarding, and webhook updates.
 */
export async function syncWabaTemplates(
  organizationId: string,
  rawWabaId: string,
  accessToken: string
): Promise<{ count: number; templates: MetaTemplate[] }> {
  try {
    const dbWaba = await prisma.waba.findFirst({
      where: { organizationId, wabaId: rawWabaId },
    })
    if (!dbWaba) throw new Error("WhatsApp Business Account is not connected to this workspace.")

    const templates = await metaGraphAll<MetaTemplate>(
      `${rawWabaId}/message_templates?fields=id,name,language,category,status,components,rejected_reason&limit=100`,
      accessToken
    )
    if (!templates.length) return { count: 0, templates: [] }

    const targetWabaDbId = dbWaba?.id || ""

    await Promise.all(
      templates.map(tpl =>
        prisma.template.upsert({
          where: {
            organizationId_wabaId_name_language: {
              organizationId,
              wabaId: targetWabaDbId,
              name: tpl.name,
              language: tpl.language,
            },
          },
          create: {
            organizationId,
            wabaId: targetWabaDbId,
            metaTemplateId: tpl.id,
            name: tpl.name,
            language: tpl.language,
            category: tpl.category,
            status: tpl.status,
            content: extractBodyText(tpl.components),
            components: (tpl.components as object) || undefined,
            rejectionReason: tpl.rejected_reason,
          },
          update: {
            metaTemplateId: tpl.id,
            category: tpl.category,
            status: tpl.status,
            content: extractBodyText(tpl.components),
            components: (tpl.components as object) || undefined,
            rejectionReason: tpl.rejected_reason,
            ...(targetWabaDbId ? { wabaId: targetWabaDbId } : {}),
          },
        })
      )
    )

    return { count: templates.length, templates }
  } catch (err: any) {
    console.warn(`[SYNC_WABA_TEMPLATES_WARN] Failed for WABA ${rawWabaId}:`, err.message || err)
    return { count: 0, templates: [] }
  }
}
