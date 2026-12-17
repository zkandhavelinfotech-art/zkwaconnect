import assert from "node:assert/strict"
import test from "node:test"
import { isCancelledOrder, isRevenueOrder, lastTouchReferralBefore } from "./attribution"

test("closed-loop revenue includes paid and fulfilled orders only", () => {
  for (const status of ["PAID", "SHIPPED", "DELIVERED", "RECOVERED"]) assert.equal(isRevenueOrder(status), true)
  for (const status of ["NEW", "CHECKOUT", "CONFIRMED", "CANCELLED"]) assert.equal(isRevenueOrder(status), false)
})

test("cancelled orders are excluded from conversion and revenue totals", () => {
  assert.equal(isCancelledOrder("CANCELLED"), true)
  assert.equal(isCancelledOrder("PAID"), false)
})

test("last touch attribution uses the most recent ad referral before the order", () => {
  const referrals = [
    { sourceId: "later", createdAt: new Date("2026-12-20T12:00:00Z") },
    { sourceId: "last-before-order", createdAt: new Date("2026-12-18T12:00:00Z") },
    { sourceId: "older", createdAt: new Date("2026-12-17T12:00:00Z") },
  ]
  assert.equal(lastTouchReferralBefore(referrals, new Date("2026-12-19T12:00:00Z"))?.sourceId, "last-before-order")
})
