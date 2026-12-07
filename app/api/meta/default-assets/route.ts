import { NextResponse } from "next/server"
import { z } from "zod"
import { requireMember } from "@/lib/auth/member"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { workspaceBusinessId } from "@/lib/meta/workspace-assets"
import { getScopedAdAccounts } from "@/lib/meta/ad-account-scope"
import { getWorkspaceDefaultMetaAssets, saveWorkspaceDefaultMetaAssets } from "@/lib/meta/workspace-default-assets"
import { assertAdAccountTotal, planState } from "@/lib/billing/limits"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Edge<T> = { data: T[] }
type Page = { id: string; name?: string }
type AdAccount = { id: string; name?: string; account_id?: string; account_status?: number; currency?: string; timezone_name?: string; business?: { id?: string; name?: string } }

async function selectableAssets(organizationId: string) {
  const token = await getMetaAccessToken(organizationId)
  if (!token) throw Object.assign(new Error("Connect Facebook to load this workspace’s assets."), { status: 409 })
  const businessId = await workspaceBusinessId(organizationId)
  if (!businessId) throw Object.assign(new Error("Choose this workspace’s Business Portfolio first."), { status: 409 })

  const [ownedPages, clientPages, ownedAccounts, clientAccounts, userAccounts] = await Promise.all([
    metaGraph<Edge<Page>>(`${businessId}/owned_pages?fields=id,name&limit=100`, token).catch(() => ({ data: [] as Page[] })),
    metaGraph<Edge<Page>>(`${businessId}/client_pages?fields=id,name&limit=100`, token).catch(() => ({ data: [] as Page[] })),
    metaGraph<Edge<AdAccount>>(`${businessId}/owned_ad_accounts?fields=id,name,account_id,account_status,currency,timezone_name&limit=100`, token).catch(() => ({ data: [] as AdAccount[] })),
    metaGraph<Edge<AdAccount>>(`${businessId}/client_ad_accounts?fields=id,name,account_id,account_status,currency,timezone_name&limit=100`, token).catch(() => ({ data: [] as AdAccount[] })),
    metaGraph<Edge<AdAccount>>("me/adaccounts?fields=id,name,account_id,account_status,currency,timezone_name,business{id,name}&limit=100", token).catch(() => ({ data: [] as AdAccount[] })),
  ])

  const pages = new Map<string, Page>()
  for (const page of [...ownedPages.data, ...clientPages.data]) pages.set(page.id, page)

  const accounts = new Map<string, AdAccount>()
  for (const account of [...ownedAccounts.data, ...clientAccounts.data])
    accounts.set(account.id, { ...account, business: { id: businessId } })
  for (const account of userAccounts.data) {
    if (account.business?.id === businessId && !accounts.has(account.id)) accounts.set(account.id, account)
  }
  const scoped = await getScopedAdAccounts(organizationId, [...accounts.values()])
  return {
    pages: [...pages.values()].sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id)),
    adAccounts: scoped.accounts.map(account => ({ id: account.id, name: account.name || account.id })).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

function failure(error: unknown) {
  return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load Meta assets." }, { status: (error as { status?: number })?.status || 500 })
}

export async function GET() {
  try {
    const member = await requireMember()
    const [assets, saved] = await Promise.all([
      selectableAssets(member.organizationId),
      getWorkspaceDefaultMetaAssets(member.organizationId),
    ])
    const valid = saved && assets.pages.some(page => page.id === saved.pageId) && assets.adAccounts.some(account => account.id === saved.adAccountId) ? saved : null
    return NextResponse.json({ ...assets, defaults: valid, canManage: ["OWNER", "ADMIN", "MANAGER"].includes(member.role) }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) { return failure(error) }
}

export async function POST(request: Request) {
  try {
    const member = await requireMember({ manager: true })
    const input = z.object({ pageId: z.string().regex(/^\d+$/), adAccountId: z.string().regex(/^act_\d+$/) }).parse(await request.json())
    const assets = await selectableAssets(member.organizationId)
    if (!assets.pages.some(page => page.id === input.pageId)) return NextResponse.json({ error: "Choose a Page assigned to this workspace’s selected Business Portfolio." }, { status: 403 })
    if (!assets.adAccounts.some(account => account.id === input.adAccountId)) return NextResponse.json({ error: "Choose an ad account assigned to this workspace’s selected Business Portfolio." }, { status: 403 })
    const [saved, state] = await Promise.all([getWorkspaceDefaultMetaAssets(member.organizationId), planState(member.organizationId)])
    await assertAdAccountTotal(member.organizationId, Math.max(0, state.usage.adAccounts - (saved ? 1 : 0)) + 1)
    await saveWorkspaceDefaultMetaAssets(member.organizationId, input)
    return NextResponse.json({ ok: true, defaults: input, message: "Default Facebook Page and ad account saved for this workspace." })
  } catch (error) { return failure(error) }
}
