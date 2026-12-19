import { prisma } from "@/lib/db/prisma"

/** Records a successful authenticated return at workspace scope for cohort retention reporting. */
export async function recordWorkspaceLogin(userId: string) {
  const memberships = await prisma.membership.findMany({ where: { userId, status: "ACTIVE" }, select: { organizationId: true } })
  if (!memberships.length) return
  await prisma.auditLog.createMany({ data: memberships.map(({ organizationId }) => ({
    userId, organizationId, actorType: "USER", action: "WORKSPACE_LOGIN", resource: "Organization", resourceId: organizationId,
  })) })
}
