// Pure scope builders shared by agency API routes and security regression tests.
export function partnerClientScope(partner: { clientScope?: unknown }, partnerId: string, requestedId?: string | null) {
  const assigned = Array.isArray(partner.clientScope) ? partner.clientScope.filter((value): value is string => typeof value === "string") : null
  if (requestedId && assigned && !assigned.includes(requestedId)) throw Object.assign(new Error("You do not have access to this client."), { status: 403 })
  return { partnerId, ...(requestedId ? { id: requestedId } : {}), ...(assigned ? { id: { in: requestedId ? [requestedId] : assigned } } : {}) }
}

export function partnerAccountAllowed(partner: { accountScope?: unknown }, organizationId: string, platform: string, accountId: string) {
  if (!Array.isArray(partner.accountScope)) return true
  const scopes = partner.accountScope.filter((value): value is { organizationId: string; platform: string; accountId: string } => Boolean(value && typeof value === "object" && "organizationId" in value && "platform" in value && "accountId" in value))
  return scopes.some(scope => scope.organizationId === organizationId && scope.platform.toUpperCase() === platform.toUpperCase() && scope.accountId === accountId)
}

export function accountScopesFitClientScope(accountScope: unknown, clientIds: string[] | null): boolean {
  if (!Array.isArray(accountScope) || !clientIds) return true
  return accountScope.every(value => Boolean(value && typeof value === "object" && "organizationId" in value && clientIds.includes(String(value.organizationId))))
}
