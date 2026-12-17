import assert from "node:assert/strict"
import test from "node:test"
import { exceedsMessageQuota } from "./quota"

test("message quota permits usage up to the configured monthly limit", () => {
  assert.equal(exceedsMessageQuota(100, 90, 5, 5), false)
  assert.equal(exceedsMessageQuota(100, 90, 5, 6), true)
})

test("unlimited plans and zero-count checks do not exceed quota", () => {
  assert.equal(exceedsMessageQuota(null, 1_000_000, 0, 1), false)
  assert.equal(exceedsMessageQuota(100, 100, 0, 0), false)
})
