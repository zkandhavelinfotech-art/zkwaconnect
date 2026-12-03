import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, requireMember } from "@/lib/auth/member"
import { validAllowlistEntry } from "@/lib/auth/ip-allowlist"

type Governance = { retentionDays: number; auditRetentionDays: number; legalHold: boolean; ipAllowlist: { enabled: boolean; entries: string[] }; sso: { mode: "NONE" | "GOOGLE" | "SAML"; scimConfigured: boolean } }
const defaults: Governance = { retentionDays: 365, auditRetentionDays: 730, legalHold: false, ipAllowlist: { enabled: false, entries: [] }, sso: { mode: "NONE", scimConfigured: false } }
const input = z.object({ action: z.enum(["save", "export"]), retentionDays: z.number().int().min(30).max(3650).optional(), auditRetentionDays: z.number().int().min(90).max(3650).optional(), legalHold: z.boolean().optional(), ipAllowlist: z.object({ enabled: z.boolean(), entries: z.array(z.string().trim().max(43)).max(50) }).optional(), sso: z.object({ mode: z.enum(["NONE", "GOOGLE", "SAML"]), scimConfigured: z.boolean() }).optional() })
const keyFor = (organizationId: string) => `enterprise_governance_${organizationId}`

async function read(organizationId: string) {
  const record = await prisma.platformSetting.findUnique({ where: { key: keyFor(organizationId) } })
  return { ...defaults, ...(record?.value && typeof record.value === "object" ? record.value as Partial<Governance> : {}) } as Governance
}

export async function GET(request: Request) {
  try {
    const member = await requireMember({ manager: true })
    const config = await read(member.organizationId)
    if (new URL(request.url).searchParams.get("export") === "workspace") {
      if (member.role !== "OWNER") return NextResponse.json({ error: "Only the workspace owner can export data." }, { status: 403 })
      const [organization, contacts, conversations] = await Promise.all([
        prisma.organization.findUniqueOrThrow({ where: { id: member.organizationId }, select: { id: true, name: true, slug: true, createdAt: true } }),
        prisma.contact.findMany({ where: { organizationId: member.organizationId }, select: { id: true, name: true, phone: true, email: true, tags: true, optedIn: true, createdAt: true } }),
        prisma.conversation.findMany({ where: { organizationId: member.organizationId }, select: { id: true, status: true, createdAt: true, updatedAt: true } }),
      ])
      await prisma.auditLog.create({ data: { organizationId: member.organizationId, userId: member.userId, actorType: "USER", action: "ENTERPRISE_DATA_EXPORT", resource: "workspace", metadata: { contacts: contacts.length, conversations: conversations.length } } })
      return NextResponse.json({ exportedAt: new Date().toISOString(), organization, contacts, conversations }, { headers: { "Content-Disposition": `attachment; filename="zkwa-export-${organization.slug}.json"`, "Cache-Control": "no-store" } })
    }
    return NextResponse.json({ config, capabilities: { dataExport: true, retentionSweep: false, ipAllowlistEnforced: process.env.TRUST_PROXY_HEADERS === "true", googleOauthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), samlConfigured: Boolean(process.env.SAML_ENTRYPOINT && process.env.SAML_CERT), scimConfigured: Boolean(process.env.SCIM_BEARER_TOKEN), certificateMonitoring: Boolean(process.env.DOMAIN_MONITOR_WEBHOOK_URL) } })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: errorStatus(error) }) }
}

export async function POST(request: Request) {
  try {
    const member = await requireMember({ manager: true })
    if (member.role !== "OWNER") return NextResponse.json({ error: "Only the workspace owner can change enterprise controls." }, { status: 403 })
    const body = input.parse(await request.json())
    if (body.action === "export") return NextResponse.json({ url: "/api/enterprise/governance?export=workspace", message: "Your export is generated on demand and audited." })
    if (body.ipAllowlist?.enabled && process.env.TRUST_PROXY_HEADERS !== "true") return NextResponse.json({ error: "IP allowlists require TRUST_PROXY_HEADERS=true after your reverse proxy is configured." }, { status: 409 })
    if (body.ipAllowlist && body.ipAllowlist.entries.some(entry => !validAllowlistEntry(entry))) return NextResponse.json({ error: "Use valid IPv4 addresses or CIDRs, for example 203.0.113.10 or 203.0.113.0/24." }, { status: 422 })
    const current = await read(member.organizationId)
    const config: Governance = { ...current, ...(body.retentionDays !== undefined ? { retentionDays: body.retentionDays } : {}), ...(body.auditRetentionDays !== undefined ? { auditRetentionDays: body.auditRetentionDays } : {}), ...(body.legalHold !== undefined ? { legalHold: body.legalHold } : {}), ...(body.ipAllowlist ? { ipAllowlist: body.ipAllowlist } : {}), ...(body.sso ? { sso: body.sso } : {}) }
    await prisma.platformSetting.upsert({ where: { key: keyFor(member.organizationId) }, create: { key: keyFor(member.organizationId), value: config }, update: { value: config } })
    await prisma.auditLog.create({ data: { organizationId: member.organizationId, userId: member.userId, actorType: "USER", action: "ENTERPRISE_GOVERNANCE_UPDATED", resource: "governance", metadata: { legalHold: config.legalHold, retentionDays: config.retentionDays, allowlistEnabled: config.ipAllowlist.enabled, sso: config.sso.mode } } })
    return NextResponse.json({ ok: true, config, message: "Enterprise governance controls saved." })
  } catch (error) { return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Failed" }, { status: errorStatus(error) }) }
}
