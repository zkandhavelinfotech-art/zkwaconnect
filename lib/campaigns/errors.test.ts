import test from "node:test"
import assert from "node:assert/strict"
import { MetaApiError } from "@/lib/meta/graph"
import { classifyFailure } from "@/lib/campaigns/errors"

test("definitive WhatsApp rate-limit rejections are retryable", () => {
  assert.equal(classifyFailure(new MetaApiError("Rate limited", 130429, 429)).kind, "retry")
})

test("a lost transport response is marked uncertain to prevent duplicate sends", () => {
  const result = classifyFailure(new TypeError("fetch failed"))
  assert.equal(result.kind, "uncertain")
  assert.match(result.message, /fetch failed/)
})

test("provider 5xx responses are treated as uncertain delivery", () => {
  assert.equal(classifyFailure(new MetaApiError("Temporary provider failure", null, 503)).kind, "uncertain")
})
