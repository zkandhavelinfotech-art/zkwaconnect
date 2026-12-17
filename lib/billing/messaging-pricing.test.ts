import assert from "node:assert/strict"
import test from "node:test"
import { priceOf, walletRateCardReady } from "./messaging-pricing"
import type { MessagingSettings } from "./messaging"

const settings = {
  metaRates: { MARKETING: 1.23, UTILITY: 0.12, AUTHENTICATION: 0.18 },
  platformFee: { MARKETING: 0.2, UTILITY: 0.03, AUTHENTICATION: 0.04 },
  resellerMarkupPercent: 25,
  rateCardReviewedAt: "2026-12-17",
  rateCardSource: "Meta India rate card",
} as MessagingSettings

test("direct mode shows the configured Meta estimate and no wallet debit", () => {
  assert.deepEqual(priceOf(settings, "DIRECT", "MARKETING"), { payToMeta: 1.23, wallet: 0 })
})

test("platform-fee mode separates estimated Meta spend from the wallet fee", () => {
  assert.deepEqual(priceOf(settings, "PLATFORM_FEE", "UTILITY"), { payToMeta: 0.12, wallet: 0.03 })
})

test("reseller mode calculates its client price from the current rate card and markup", () => {
  assert.deepEqual(priceOf(settings, "RESELLER", "MARKETING"), { payToMeta: 0, wallet: 1.5375 })
  assert.deepEqual(priceOf(settings, "RESELLER", "AUTHENTICATION"), { payToMeta: 0, wallet: 0.225 })
})

test("wallet pricing requires a dated, sourced, nonzero rate card", () => {
  assert.equal(walletRateCardReady(settings, "RESELLER", "MARKETING"), true)
  assert.equal(walletRateCardReady({ ...settings, rateCardSource: "" }, "RESELLER", "MARKETING"), false)
  assert.equal(walletRateCardReady({ ...settings, rateCardReviewedAt: "" }, "PLATFORM_FEE", "MARKETING"), false)
  assert.equal(walletRateCardReady({ ...settings, metaRates: { ...settings.metaRates, MARKETING: 0 } }, "RESELLER", "MARKETING"), false)
  assert.equal(walletRateCardReady(settings, "DIRECT", "MARKETING"), true)
})
