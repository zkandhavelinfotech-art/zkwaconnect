import { MetaApiError } from "@/lib/meta/graph"

export type MetaResolution = {
  code: number | null
  subcode: number | null
  title: string
  message: string
  action: string
  retryable: boolean
}

// Converts opaque Graph errors into an actionable, channel-independent response for the UI/API.
export function resolveMetaError(error: unknown): MetaResolution {
  const graph = error instanceof MetaApiError ? error : null
  const message = error instanceof Error ? error.message : "Meta request failed."
  const lower = message.toLowerCase()
  const permission10 = graph?.code === 10 || graph?.subcode === 2593181 || lower.includes("permissions to send messages")
  const authenticationFailure = graph?.code === 190 || lower.includes("authentication error") || lower.includes("invalid oauth access token") || lower.includes("error validating access token")

  if (graph?.code === 100 && (graph.subcode === 1752100 || lower.includes("business-scoped") || lower.includes("parameter business is required"))) return {
    code: 100, subcode: graph.subcode, title: "Business-scoped Meta user required", message,
    action: "Select a business or system user from the WABA owner Business Portfolio. A normal Facebook profile ID cannot be assigned directly.", retryable: false,
  }

  if (permission10) return {
    code: graph?.code ?? 10,
    subcode: graph?.subcode ?? (lower.includes("permissions to send messages") ? 2593181 : null),
    title: "Outbound messaging access is missing",
    message,
    action: "Verify the exact app subscription, whatsapp_business_messaging token scope, and WABA Manage assignment. If all are ready, switch the Meta app to Live with Advanced Access or complete the previous BSP/partner migration in Meta Business Settings.",
    retryable: false,
  }
  if (authenticationFailure) return {
    code: 190, subcode: graph?.subcode ?? null, title: "Meta connection expired", message,
    action: "Reconnect Facebook to issue a valid access token, then run the access check again.", retryable: false,
  }
  if (graph?.code === 200 || lower.includes("permission")) return {
    code: graph?.code ?? 200, subcode: graph?.subcode ?? null, title: "Meta permission is missing", message,
    action: "Reconnect with the required permissions and confirm this user has Full control or Manage + Messaging on the WhatsApp account.", retryable: false,
  }
  if (graph?.code === 4 || graph?.code === 17 || graph?.code === 80008 || graph?.httpStatus === 429) return {
    code: graph?.code ?? null, subcode: graph?.subcode ?? null, title: "Meta is rate limiting requests", message,
    action: "Wait a few minutes and retry. Do not repeatedly reconnect the account.", retryable: true,
  }
  if (graph?.code === 133010 || lower.includes("pin") || lower.includes("two-step")) return {
    code: 133010, subcode: graph?.subcode ?? null,
    title: "Two-Step Verification PIN Mismatch",
    message: "Meta Cloud API rejected the registration PIN because a custom 6-digit Two-Step Verification PIN was configured under your previous WhatsApp provider.",
    action: "Use the 1-Click Two-Step PIN Reset in Settings > Meta Account to send an SMS/Voice OTP and set a new PIN.",
    retryable: false,
  }
  if (graph?.code === 133006 || lower.includes("already registered")) return {
    code: 133006, subcode: graph?.subcode ?? null,
    title: "Phone Number Already Registered",
    message: "This phone number is already registered and active on Meta WhatsApp Cloud API.",
    action: "No further registration required. Your number is live.",
    retryable: false,
  }
  if (graph?.code === 132000 || lower.includes("number of parameters") || lower.includes("expected number of params")) return {
    code: 132000, subcode: graph?.subcode ?? null,
    title: "Template Variable Count Mismatch",
    message: "Meta rejected the template dispatch because the number of variable parameters provided does not match the parameters required by this approved template.",
    action: "Enter values for all positional parameters (e.g. Variable {{1}}, {{2}}, {{3}}, {{4}}) shown in the template preview above.",
    retryable: false,
  }
  if (graph?.code === 1 || lower.includes("unknown error")) return {
    code: 1, subcode: graph?.subcode ?? null,
    title: "Meta Cloud API Gateway Notice (Meta Code 1)",
    message: "Meta Cloud API returned Code 1 (Unknown Error). The most common causes are: (1) Missing Payment Method (Credit/Debit Card) on this WABA in Meta WhatsApp Manager, (2) Template parameters mismatch, or (3) Previous BSP (AiSensy) phone line coexistence lock.",
    action: "Add a credit/debit card under Meta WhatsApp Manager > Payment Settings, or complete the 1-click AiSensy release request under Settings > Meta Account.",
    retryable: false,
  }
  return {
    code: graph?.code ?? null, subcode: graph?.subcode ?? null, title: graph?.userTitle || "Meta request failed", message,
    action: "Refresh the access check for the exact failing step. If it remains failed, use the manual instructions shown for that step.",
    retryable: (graph?.httpStatus || 0) >= 500,
  }
}
