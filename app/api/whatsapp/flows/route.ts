import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { getOnboardingOrganizationId } from "@/lib/onboarding/context"
import { requireMember } from "@/lib/auth/member"
import {
  getOrganizationFlows,
  createAndPublishMetaFlow,
  sendInteractiveFlowMessage,
  saveFlowToStore,
  generateMetaFlowJson,
  type NativeFlowDefinition,
} from "@/lib/whatsapp/flows"

export const runtime = "nodejs"

export async function GET() {
  try {
    const { organizationId } = await requireMember()

    const [flows, wabas, phoneNumbers, organization] = await Promise.all([
      getOrganizationFlows(organizationId),
      prisma.waba.findMany({
        where: { organizationId, status: "CONNECTED" },
        select: { id: true, wabaId: true, name: true, currency: true },
      }).catch(() => []),
      prisma.phoneNumber.findMany({
        where: { status: "CONNECTED", waba: { organizationId } },
        select: { id: true, phoneNumber: true, displayName: true, phoneNumberId: true },
      }).catch(() => []),
      prisma.organization.findUnique({ where: { id: organizationId }, select: { slug: true, name: true } }),
    ])

    return NextResponse.json({
      ok: true,
      flows,
      wabas,
      phoneNumbers,
      workspaceSlug: organization?.slug || "",
      workspaceName: organization?.name || "WhatsApp Business",
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load WhatsApp Flows"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const { organizationId } = await requireMember({ manager: true })

    const body = await req.json().catch(() => ({}))
    const action = String(body.action || "create").trim()

    // 1. PREVIEW META FLOW JSON SCHEMA
    if (action === "preview_json") {
      const flowDef = body.flow as NativeFlowDefinition
      if (!flowDef) return NextResponse.json({ error: "Missing flow definition" }, { status: 400 })
      const json = generateMetaFlowJson(flowDef)
      return NextResponse.json({ ok: true, json })
    }

    // 2. CREATE AND PUBLISH TO META CLOUD API (POST /{waba-id}/flows)
    if (action === "create" || action === "publish") {
      const flowDef = body.flow as NativeFlowDefinition
      const wabaId = String(body.wabaId || "").trim()

      if (!flowDef || !flowDef.name || !flowDef.screens?.length) {
        return NextResponse.json({ error: "Flow must have a name and at least 1 screen." }, { status: 400 })
      }
      const ownsWaba = await prisma.waba.count({ where: { organizationId, wabaId } })
      if (!ownsWaba) return NextResponse.json({ error: "Select a WABA owned by this workspace." }, { status: 403 })
      if (flowDef.metaFlowId) {
        const ownedFlows = await getOrganizationFlows(organizationId)
        const ownedFlow = ownedFlows.find(flow => flow.metaFlowId === flowDef.metaFlowId)
        if (!ownedFlow || (ownedFlow.wabaId && ownedFlow.wabaId !== wabaId))
          return NextResponse.json({ error: "This Meta Flow does not belong to the current workspace and WhatsApp account." }, { status: 403 })
      }

      const result = await createAndPublishMetaFlow(organizationId, wabaId, flowDef)
      return NextResponse.json({
        ok: true,
        flowId: result.flowId,
        status: result.status,
        message: result.status === "PUBLISHED"
          ? `🎉 WhatsApp Native Flow "${flowDef.name}" published live to Meta Cloud API!`
          : `Saved flow "${flowDef.name}" as DRAFT on Meta.`,
      })
    }

    // 3. SEND TEST FLOW MESSAGE TO A PHONE NUMBER
    if (action === "send_test") {
      const flowDef = body.flow as NativeFlowDefinition
      const toPhone = String(body.toPhone || "").trim()
      const ctaText = String(body.ctaText || "Open Form").trim()

      if (!toPhone) {
        return NextResponse.json({ error: "Enter a phone number to test." }, { status: 400 })
      }

      const result = await sendInteractiveFlowMessage(organizationId, toPhone, flowDef, ctaText)
      return NextResponse.json(result)
    }

    // 4. DELETE FLOW
    if (action === "delete") {
      const flowId = String(body.flowId || "").trim()
      const key = `whatsapp_native_flows_${organizationId}`
      const existing = await prisma.platformSetting.findUnique({ where: { key } }).catch(() => null)
      if (existing?.value) {
        let list: NativeFlowDefinition[] = typeof existing.value === "string" ? JSON.parse(existing.value) : (existing.value as any)
        if (Array.isArray(list)) {
          list = list.filter(f => f.id !== flowId && f.metaFlowId !== flowId)
          await prisma.platformSetting.update({
            where: { key },
            data: { value: list as any, updatedAt: new Date() },
          })
        }
      }
      return NextResponse.json({ ok: true, message: "Flow deleted successfully." })
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to process WhatsApp Flow action"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
