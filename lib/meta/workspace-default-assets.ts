import { prisma } from "@/lib/db/prisma"

export type WorkspaceDefaultMetaAssets = {
  pageId: string
  adAccountId: string
}

const settingKey = (organizationId: string) => `meta_workspace_default_assets_${organizationId}`

export async function getWorkspaceDefaultMetaAssets(organizationId: string): Promise<WorkspaceDefaultMetaAssets | null> {
  const setting = await prisma.platformSetting.findUnique({ where: { key: settingKey(organizationId) }, select: { value: true } })
  const value = setting?.value as Partial<WorkspaceDefaultMetaAssets> | undefined
  if (!value || typeof value.pageId !== "string" || typeof value.adAccountId !== "string") return null
  return { pageId: value.pageId, adAccountId: value.adAccountId }
}

export async function saveWorkspaceDefaultMetaAssets(organizationId: string, assets: WorkspaceDefaultMetaAssets) {
  const key = settingKey(organizationId)
  await prisma.platformSetting.upsert({ where: { key }, create: { key, value: assets }, update: { value: assets } })
}
