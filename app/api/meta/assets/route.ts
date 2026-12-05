import { NextResponse } from "next/server"
import { requireMember } from "@/lib/auth/member"
import { getMetaAccessToken } from "@/lib/onboarding/context"
import { metaGraph } from "@/lib/meta/graph"
import { META_SCOPE_GROUPS } from "@/lib/meta/scopes"
import { workspaceBusinessId } from "@/lib/meta/workspace-assets"

export const runtime = "nodejs"

type Edge<T> = { data?: T[] }
type Asset = { id: string; name?: string; username?: string; account_id?: string; account_status?: number; role?: string; tasks?: string[]; permitted_tasks?: string[] }
type Permission = { permission: string; status: string }

async function edge(path: string, token: string, errors: string[]) {
  try {
    return (await metaGraph<Edge<Asset>>(path, token)).data || []
  } catch (error) {
    errors.push(`${path.split("?")[0]}: ${error instanceof Error ? error.message : "Meta request failed"}`)
    return []
  }
}

// Tenant-scoped, read-only inventory of the Meta assets visible to the connected user.
export async function GET() {
  try {
    const { organizationId } = await requireMember()
    const token = await getMetaAccessToken(organizationId)
    if (!token) return NextResponse.json({ error: "Connect Meta first." }, { status: 409 })
    const selectedBusinessId = await workspaceBusinessId(organizationId)
    if (!selectedBusinessId) return NextResponse.json({ error: "Choose this workspace’s Business Portfolio before viewing its Meta assets." }, { status: 409 })

    const errors: string[] = []
    const [business, permissionResult] = await Promise.all([
      metaGraph<Asset>(`${selectedBusinessId}?fields=id,name,verification_status`, token).then(value => [value]).catch(error => { errors.push(`business: ${error instanceof Error ? error.message : "Meta request failed"}`); return [] as Asset[] }),
      metaGraph<Edge<Permission>>("me/permissions?fields=permission,status&limit=200", token).catch(error => {
        errors.push(`me/permissions: ${error instanceof Error ? error.message : "Meta request failed"}`)
        return { data: [] }
      }),
    ])

    const portfolios = await Promise.all(business.map(async business => {
      const id = business.id
      const [people, systemUsers, ownedWabas, clientWabas, ownedPages, clientPages, adAccounts, clientAdAccounts, catalogs, pixels] = await Promise.all([
        edge(`${id}/business_users?fields=id,name,email,role&limit=100`, token, errors),
        edge(`${id}/system_users?fields=id,name,role&limit=100`, token, errors),
        edge(`${id}/owned_whatsapp_business_accounts?fields=id,name,account_review_status&limit=100`, token, errors),
        edge(`${id}/client_whatsapp_business_accounts?fields=id,name,account_review_status&limit=100`, token, errors),
        edge(`${id}/owned_pages?fields=id,name&limit=100`, token, errors),
        edge(`${id}/client_pages?fields=id,name&limit=100`, token, errors),
        edge(`${id}/owned_ad_accounts?fields=id,account_id,name,account_status&limit=100`, token, errors),
        edge(`${id}/client_ad_accounts?fields=id,account_id,name,account_status&limit=100`, token, errors),
        edge(`${id}/owned_product_catalogs?fields=id,name&limit=100`, token, errors),
        edge(`${id}/owned_pixels?fields=id,name&limit=100`, token, errors),
      ])
      return { id, name: business.name || id, people, systemUsers, ownedWabas, clientWabas, ownedPages, clientPages, adAccounts, clientAdAccounts, catalogs, pixels }
    }))

    const granted = new Set((permissionResult.data || []).filter(item => item.status === "granted").map(item => item.permission))
    const capabilityStatus = Object.fromEntries(Object.entries(META_SCOPE_GROUPS).map(([capability, scopes]) => [capability, {
      ready: scopes.every(permission => granted.has(permission.scope)),
      missing: scopes.filter(permission => !granted.has(permission.scope)).map(permission => permission.scope),
    }]))

    return NextResponse.json({ connected: true, portfolios, permissions: [...granted], capabilityStatus, errors, checkedAt: new Date().toISOString() })
  } catch (error) {
    const status = (error as { status?: number }).status || 500
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not inspect Meta assets." }, { status })
  }
}
