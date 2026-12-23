import assert from "node:assert/strict"
import test from "node:test"
import { MetaApiError } from "@/lib/meta/graph"
import { messageJobFailure } from "@/lib/whatsapp/message-job-policy"

test("only explicit transient Meta rejections are scheduled for retry", () => {
  const result = messageJobFailure(new MetaApiError("Rate limited", 130429, 429), 1)
  assert.equal(result.retryable, true)
  assert.equal(result.delayMs, 30_000)
})

test("ambiguous provider responses are not retried", () => {
  const result = messageJobFailure(new MetaApiError("Temporary provider failure", null, 503), 1)
  assert.equal(result.retryable, false)
  assert.equal(result.delayMs, null)
  assert.equal(result.failure.kind, "uncertain")
})

test("permanent Meta rejections stop after one attempt", () => {
  const result = messageJobFailure(new MetaApiError("Invalid request", 100, 400), 1)
  assert.equal(result.retryable, false)
  assert.equal(result.failure.kind, "permanent")
})

test("retryable errors stop when the persisted job attempt limit is reached", () => {
  const result = messageJobFailure(new MetaApiError("Rate limited", 130429, 429), 5, 5)
  assert.equal(result.retryable, false)
})
