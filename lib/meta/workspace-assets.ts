import { prisma } from "@/lib/db/prisma"
import { metaGraph } from "@/lib/meta/graph"

export async function workspaceBusinessId(organizationId: string) {
  const [connection, waba] = await Promise.all([
    prisma.metaConnection.findFirst({ where: { organizationId, status: "CONNECTED" }, orderBy: { updatedAt: "desc" }, select: { businessManagerId: true } }),
    prisma.waba.findFirst({ where: { organizationId, metaBusinessId: { not: null } }, orderBy: { updatedAt: "desc" }, select: { metaBusinessId: true } }),
  ])
  return connection?.businessManagerId || waba?.metaBusinessId || null
}

export async function workspacePageIds(accessToken: string, businessId: string) {
  const paths = [`${businessId}/owned_pages?fields=id&limit=100`, `${businessId}/client_pages?fields=id&limit=100`]
  const results = await Promise.all(paths.map(path => metaGraph<{ data?: { id: string }[] }>(path, accessToken).catch(() => ({ data: [] as { id: string }[] }))))
  return new Set(results.flatMap(result => (result.data || []).map(page => page.id)))
}
