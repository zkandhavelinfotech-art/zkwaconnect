import assert from "node:assert/strict"
import test from "node:test"
import { INBOUND_RECEIPT_LEASE_MS, isRetryableInboundReceipt } from "./idempotency"

test("a completed inbound message is never claimed again", () => {
  assert.equal(isRetryableInboundReceipt("PROCESSED", new Date(), new Date(0)), false)
})

test("a currently leased inbound message is not processed concurrently", () => {
  const now = Date.now()
  assert.equal(isRetryableInboundReceipt("PROCESSING:claim-1", null, new Date(now - INBOUND_RECEIPT_LEASE_MS + 1), now), false)
})

test("a failed or stale processing claim can be retried", () => {
  const now = Date.now()
  assert.equal(isRetryableInboundReceipt("FAILED", null, new Date(now), now), true)
  assert.equal(isRetryableInboundReceipt("PROCESSING:claim-1", null, new Date(now - INBOUND_RECEIPT_LEASE_MS - 1), now), true)
})

test("retrying a stale claim refreshes the lease timestamp", () => {
  const now = Date.now()
  const retriedAt = new Date(now)
  assert.equal(isRetryableInboundReceipt("PROCESSING:claim-2", null, retriedAt, now), false)
})
