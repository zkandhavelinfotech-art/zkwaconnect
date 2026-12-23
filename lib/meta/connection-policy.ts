export const WHATSAPP_CONNECTION_SCOPES = [
  "business_management",
  "whatsapp_business_management",
  "whatsapp_business_messaging",
] as const

export function inferMetaAuthorizationPurpose(scopes: readonly string[]) {
  if (scopes.includes("whatsapp_business_messaging") || scopes.includes("whatsapp_business_management")) return "WHATSAPP"
  if (scopes.includes("ads_read") || scopes.includes("ads_management")) return "META_ADS"
  if (scopes.some(scope => scope.startsWith("instagram_") || scope.startsWith("pages_"))) return "META_SOCIAL"
  return "META"
}

export function missingMetaScopes(grantedScopes: readonly string[], requiredScopes: readonly string[]) {
  const granted = new Set(grantedScopes)
  return requiredScopes.filter(scope => !granted.has(scope))
}

export function embeddedSignupSelectionError(input: {
  wabaId: string
  returnedWabaIds: readonly string[]
  phoneNumberId: string
  returnedPhoneNumberIds: readonly string[]
  selectedBusinessId?: string | null
  ownerBusinessId?: string | null
}) {
  if (!input.returnedWabaIds.includes(input.wabaId)) return "Meta did not return the selected WhatsApp account in the signup result."
  if (!input.returnedPhoneNumberIds.includes(input.phoneNumberId)) return "The selected phone number does not belong to the WhatsApp account returned by Meta."
  if (input.selectedBusinessId && input.ownerBusinessId && input.selectedBusinessId !== input.ownerBusinessId)
    return "The selected Business Portfolio does not own the WhatsApp account returned by Meta."
  return null
}

export function tokenHasExpired(expiresAt: Date | null | undefined, now = new Date()) {
  return Boolean(expiresAt && expiresAt.getTime() <= now.getTime())
}
