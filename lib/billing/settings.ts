import { prisma } from "@/lib/db/prisma"

const SETTING = "billing_options"
export type BillingSettings = { autopay: boolean; trialDays: number; showFreePlan: boolean; showTwilioGatewayAddon: boolean }

export async function getBillingSettings(): Promise<BillingSettings> {
  const row = await prisma.platformSetting.findUnique({ where: { key: SETTING } })
  const value = row?.value as Partial<BillingSettings> | undefined
  const trialDays = Number(value?.trialDays)
  return { autopay: Boolean(value?.autopay), trialDays: Number.isInteger(trialDays) ? Math.min(365, Math.max(1, trialDays)) : 7,
    // The free plan remains active as an internal fallback after trial expiry. Its public sales card is opt-in.
    showFreePlan: value?.showFreePlan === true,
    // Twilio connectivity is an optional paid add-on; keep it off the public sales page unless enabled.
    showTwilioGatewayAddon: value?.showTwilioGatewayAddon === true }
}

export async function updateBillingSettings(value: Partial<BillingSettings>) {
  const merged = { ...(await getBillingSettings()), ...value }
  await prisma.platformSetting.upsert({ where: { key: SETTING }, update: { value: merged }, create: { key: SETTING, value: merged } })
  return merged
}
