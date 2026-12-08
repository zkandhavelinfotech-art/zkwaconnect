import { isMysqlDatabase, prisma } from "@/lib/db/prisma"

export type TagCount = { tag: string; count: number }

/**
 * Counts contact tags for an organization across both PostgreSQL and MySQL/MariaDB.
 */
export async function countContactTags(organizationId: string, optedInOnly = false): Promise<TagCount[]> {
  if (!isMysqlDatabase()) {
    return optedInOnly
      ? prisma.$queryRaw<TagCount[]>`
          SELECT tag, COUNT(*)::int AS count
          FROM contacts, jsonb_array_elements_text(CASE WHEN jsonb_typeof(tags) = 'array' THEN tags ELSE '[]'::jsonb END) AS tag
          WHERE "organizationId" = ${organizationId} AND "optedIn" = true
          GROUP BY tag ORDER BY count DESC, tag ASC LIMIT 200`
      : prisma.$queryRaw<TagCount[]>`
          SELECT tag, COUNT(*)::int AS count
          FROM contacts, jsonb_array_elements_text(CASE WHEN jsonb_typeof(tags) = 'array' THEN tags ELSE '[]'::jsonb END) AS tag
          WHERE "organizationId" = ${organizationId}
          GROUP BY tag ORDER BY count DESC, tag ASC LIMIT 200`
  }

  const rows = await prisma.contact.findMany({
    where: { organizationId, ...(optedInOnly ? { optedIn: true } : {}) },
    select: { tags: true },
  })
  const counts = new Map<string, number>()
  for (const row of rows) {
    const rawTags = typeof row.tags === "string"
      ? (() => { try { return JSON.parse(row.tags) } catch { return [] } })()
      : row.tags
    if (!Array.isArray(rawTags)) continue
    for (const item of rawTags) {
      if (typeof item !== "string") continue
      const tag = item.trim()
      if (tag) counts.set(tag, (counts.get(tag) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 200)
}

/**
 * Lists distinct custom attribute keys on contacts for segment filtering across PostgreSQL and MySQL/MariaDB.
 */
export async function contactAttributeKeys(organizationId: string): Promise<{ key: string }[]> {
  if (!isMysqlDatabase()) {
    return prisma.$queryRaw<{ key: string }[]>`
      SELECT DISTINCT key FROM contacts, jsonb_object_keys(CASE WHEN jsonb_typeof(metadata->'attributes') = 'object' THEN metadata->'attributes' ELSE '{}'::jsonb END) AS key
      WHERE "organizationId" = ${organizationId} ORDER BY key LIMIT 100`.catch(() => [])
  }

  const rows = await prisma.contact.findMany({
    where: { organizationId },
    select: { metadata: true },
  }).catch(() => [])
  const keys = new Set<string>()
  for (const row of rows) {
    const meta = typeof row.metadata === "string"
      ? (() => { try { return JSON.parse(row.metadata) } catch { return null } })()
      : row.metadata
    if (!meta || typeof meta !== "object" || Array.isArray(meta)) continue
    const attributes = (meta as Record<string, unknown>).attributes
    if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) continue
    for (const key of Object.keys(attributes)) {
      if (key) keys.add(key)
    }
  }
  return [...keys].sort((a, b) => a.localeCompare(b)).slice(0, 100).map(key => ({ key }))
}
