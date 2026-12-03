import { prisma } from "@/lib/db/prisma"

type Governance = { retentionDays?: number; auditRetentionDays?: number; legalHold?: boolean }

// This is intentionally opt-in. It deletes only message records; contacts,
// invoices and account records need separately approved retention rules.
export async function runRetentionSweep(dryRun = false) {
  const settings = await prisma.platformSetting.findMany({ where: { key: { startsWith: "enterprise_governance_" } } })
  const outcomes: { organizationId: string; skipped?: string; messages: number; auditLogs: number }[] = []
  for (const setting of settings) {
    const organizationId = setting.key.slice("enterprise_governance_".length)
    const policy = (setting.value || {}) as Governance
    if (policy.legalHold) { outcomes.push({ organizationId, skipped: "legal_hold", messages: 0, auditLogs: 0 }); continue }
    const messageBefore = new Date(Date.now() - Math.max(30, policy.retentionDays || 365) * 86_400_000)
    const auditBefore = new Date(Date.now() - Math.max(90, policy.auditRetentionDays || 730) * 86_400_000)
    const [messages, auditLogs] = await Promise.all([
      prisma.message.count({ where: { createdAt: { lt: messageBefore }, conversation: { organizationId } } }),
      prisma.auditLog.count({ where: { organizationId, createdAt: { lt: auditBefore } } }),
    ])
    if (!dryRun) {
      await prisma.$transaction([
        prisma.message.deleteMany({ where: { createdAt: { lt: messageBefore }, conversation: { organizationId } } }),
        prisma.auditLog.deleteMany({ where: { organizationId, createdAt: { lt: auditBefore } } }),
      ])
      await prisma.auditLog.create({ data: { organizationId, actorType: "SYSTEM", action: "RETENTION_SWEEP", resource: "message_and_audit_logs", metadata: { messagesDeleted: messages, auditLogsDeleted: auditLogs, messageBefore, auditBefore } } })
    }
    outcomes.push({ organizationId, messages, auditLogs })
  }
  return { dryRun, outcomes }
}
