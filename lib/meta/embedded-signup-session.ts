export type EmbeddedSignupSession = {
  event: string
  wabaIds: string[]
  phoneNumberId: string | null
  businessId: string | null
  isOnBizApp: boolean
  currentStep?: string
  error?: string
}

export function parseEmbeddedSignupSession(value: unknown): EmbeddedSignupSession | null {
  if (!value || typeof value !== "object") return null
  const data = value as Record<string, unknown>
  if (data.type !== "WA_EMBEDDED_SIGNUP" || typeof data.event !== "string") return null
  const payload = data.data && typeof data.data === "object" ? data.data as Record<string, unknown> : {}
  const messagingIds = Array.isArray(payload.messaging_account_ids)
    ? payload.messaging_account_ids.filter((id): id is string => typeof id === "string")
    : []
  const legacyWabaId = typeof payload.waba_id === "string" ? payload.waba_id : null
  return {
    event: data.event,
    wabaIds: messagingIds.length ? messagingIds : (legacyWabaId ? [legacyWabaId] : []),
    phoneNumberId: typeof payload.phone_number_id === "string" ? payload.phone_number_id : null,
    businessId: typeof payload.business_id === "string" ? payload.business_id : null,
    isOnBizApp: payload.is_on_biz_app === true,
    ...(typeof payload.current_step === "string" ? { currentStep: payload.current_step } : {}),
    ...(typeof payload.error_message === "string" ? { error: payload.error_message } : {}),
  }
}
