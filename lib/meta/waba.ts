import { metaGraph } from "@/lib/meta/graph"

type SubscribedApps = { data?: { whatsapp_business_api_data?: { id?: string; name?: string } }[] }

// Meta only delivers a WABA's message webhooks to apps subscribed to that WABA.
export async function isWabaSubscribed(wabaId: string, accessToken: string) {
  const result = await metaGraph<SubscribedApps>(`${wabaId}/subscribed_apps`, accessToken)
  const appId = process.env.META_APP_ID
  const apps = (result.data || []).map(item => item.whatsapp_business_api_data).filter(Boolean)
  // Another BSP being subscribed does not mean this deployment receives webhooks.
  const hasApp = Boolean(appId && apps.some(app => app?.id === appId))
  return { subscribed: hasApp, apps: apps.map(app => ({ id: app?.id || "", name: app?.name || "" })) }
}

export async function subscribeWaba(wabaId: string, accessToken: string) {
  await metaGraph<{ success?: boolean }>(`${wabaId}/subscribed_apps`, accessToken, { method: "POST" })
}

// Unsubscribes legacy/competing BSP apps (e.g. AiSensy/Wati) from intercepting webhooks
export async function unsubscribeWabaApp(wabaId: string, appId: string, accessToken: string) {
  try {
    await metaGraph<{ success?: boolean }>(`${wabaId}/subscribed_apps`, accessToken, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id: appId }),
    })
    return true
  } catch (err) {
    console.warn(`[UNSUBSCRIBE_WABA_APP_WARN] Failed to unsubscribe app ${appId}:`, err)
    return false
  }
}

// Removes only app IDs explicitly configured by the operator. Never treat every
// other subscribed app as a competitor: coexistence and partner subscriptions are valid.
export async function evictLegacyBspApps(wabaId: string, accessToken: string): Promise<{ evicted: string[]; errors: string[] }> {
  const current = await isWabaSubscribed(wabaId, accessToken).catch(() => ({ subscribed: false, apps: [] }))
  const zkAppId = process.env.META_APP_ID
  const approvedIds = new Set((process.env.META_LEGACY_BSP_APP_IDS || "").split(",").map(value => value.trim()).filter(Boolean))
  const evicted: string[] = []
  const errors: string[] = []

  for (const app of current.apps) {
    if (!app.id) continue
    if (app.id !== zkAppId && approvedIds.has(app.id)) {
      const ok = await unsubscribeWabaApp(wabaId, app.id, accessToken)
      if (ok) evicted.push(app.id)
      else errors.push(app.id)
    }
  }

  return { evicted, errors }
}

// Assigns partner agency with credit line / management tasks
export async function assignWabaPartner(
  wabaId: string,
  partnerBusinessId: string,
  accessToken: string,
  tasks: string[] = ["MANAGE"]
): Promise<{ success: boolean; error?: string }> {
  try {
    await metaGraph<{ success?: boolean }>(
      `${wabaId}/assigned_partners?business=${encodeURIComponent(partnerBusinessId)}&tasks=${encodeURIComponent(JSON.stringify(tasks))}`,
      accessToken,
      { method: "POST" }
    )
    return { success: true }
  } catch (err: any) {
    console.warn(`[ASSIGN_WABA_PARTNER_WARN] Failed to assign partner ${partnerBusinessId} to WABA ${wabaId}:`, err?.message || err)
    return { success: false, error: err?.message || "Failed to assign partner" }
  }
}
