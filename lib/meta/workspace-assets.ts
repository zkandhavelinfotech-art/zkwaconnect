import { prisma } from "@/lib/db/prisma"
import { metaGraph } from "@/lib/meta/graph"

export async function workspaceBusinessId(organizationId: string) {
  const [connection, waba] = await Promise.all([
    prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED" }, orderBy: { updatedAt: "desc" }, select: { businessManagerId: true } }),
    prisma.waba.findFirst({ where: { organizationId, metaBusinessId: { not: null } }, orderBy: { updatedAt: "desc" }, select: { metaBusinessId: true } }),
  ])
  return connection?.businessManagerId || waba?.metaBusinessId || null
}

/**
 * Returns the workspace's linked Meta Business Portfolio ID, automatically
 * linking it when the connected Facebook token manages exactly one portfolio
 * that is not already assigned to another workspace.
 */
export async function resolveWorkspaceBusinessId(organizationId: string, accessToken: string) {
  const existing = await workspaceBusinessId(organizationId)
  if (existing) return existing

  const result = await metaGraph<{ data?: { id?: string }[] }>("me/businesses?fields=id&limit=2", accessToken).catch(() => ({ data: [] }))
  const businesses = (result.data || []).filter((item): item is { id: string } => typeof item.id === "string" && /^\d{5,30}$/.test(item.id))
  if (businesses.length !== 1) return null

  const candidateId = businesses[0].id
  const [otherConnection, otherWaba] = await Promise.all([
    prisma.metaConnection.findFirst({ where: { organizationId: { not: organizationId }, businessManagerId: candidateId, status: "CONNECTED" }, select: { id: true } }),
    prisma.waba.findFirst({ where: { organizationId: { not: organizationId }, metaBusinessId: candidateId }, select: { id: true } }),
  ])
  if (otherConnection || otherWaba) return null

  const connection = await prisma.metaConnection.findFirst({
    where: { organizationId, status: "CONNECTED" },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  })
  if (connection) {
    await prisma.metaConnection.update({
      where: { id: connection.id },
      data: { businessManagerId: candidateId, lastSyncedAt: new Date() },
    }).catch(() => null)
  }
  return candidateId
}

export async function workspacePageIds(accessToken: string, businessId: string) {
  const paths = [`${businessId}/owned_pages?fields=id&limit=100`, `${businessId}/client_pages?fields=id&limit=100`]
  const results = await Promise.all(paths.map(path => metaGraph<{ data?: { id: string }[] }>(path, accessToken).catch(() => ({ data: [] as { id: string }[] }))))
  return new Set(results.flatMap(result => (result.data || []).map(page => page.id)))
}
