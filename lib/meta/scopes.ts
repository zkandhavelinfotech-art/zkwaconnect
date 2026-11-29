export type MetaCapability = "whatsapp" | "instagram" | "pages" | "ads" | "commerce"

// Request only the permissions needed for the feature the customer is enabling.
export const META_SCOPE_GROUPS = {
  whatsapp: [
  { scope:"whatsapp_business_management", purpose:"Read WABAs, phone numbers and templates; subscribe webhooks" },
  { scope:"whatsapp_business_messaging", purpose:"Send and receive WhatsApp messages" },
  { scope:"business_management", purpose:"List the customer's business portfolios" },
  ],
  instagram: [
    { scope:"instagram_basic", purpose:"Read the connected Instagram professional account" },
    { scope:"instagram_manage_messages", purpose:"Receive and reply to Instagram direct messages" },
    { scope:"pages_show_list", purpose:"Find Facebook Pages linked to Instagram professional accounts" },
    { scope:"pages_manage_metadata", purpose:"Subscribe the linked Page to Instagram message webhooks" },
    { scope:"pages_read_engagement", purpose:"Read the linked Page and Instagram account relationship" },
  ],
  pages: [
    { scope:"pages_show_list", purpose:"List Facebook Pages the customer can access" },
    { scope:"pages_read_engagement", purpose:"Read Page identity and engagement metadata" },
    { scope:"pages_manage_metadata", purpose:"Subscribe a Page to webhook events" },
  ],
  ads: [
  { scope:"ads_read", purpose:"Read Click-to-WhatsApp ad performance" },
  { scope:"ads_management", purpose:"Create ads from the Create New Ad wizard (created paused)" },
  { scope:"pages_manage_ads", purpose:"Run ads on behalf of the customer's Facebook Page" },
  { scope:"pages_show_list", purpose:"List Facebook Pages that own Lead Forms" },
  { scope:"pages_read_engagement", purpose:"Read Page Lead Forms" },
  ],
  commerce: [
  { scope:"catalog_management", purpose:"Connect a product catalog and add products for WhatsApp commerce" },
  ],
} as const

export function scopesForCapabilities(capabilities: MetaCapability[]) {
  const selected: MetaCapability[] = capabilities.length ? capabilities : ["whatsapp"]
  const unique = new Map<string, { scope: string; purpose: string }>()
  for (const capability of selected)
    for (const permission of META_SCOPE_GROUPS[capability]) unique.set(permission.scope, permission)
  return [...unique.values()]
}

// Full release-readiness inventory. Do not use this list as the default OAuth request.
export const META_SCOPES = scopesForCapabilities(["whatsapp", "instagram", "pages", "ads", "commerce"])

