import assert from "node:assert/strict"
import test from "node:test"
import { approvalMatchesAccount } from "./ads-approvals"

test("campaign approval is valid only for the ad account that was approved", () => {
  const approval = { adAccountId: "act_123", approvedAt: "2026-12-17T10:00:00.000Z" }
  assert.equal(approvalMatchesAccount(approval, "act_123"), true)
  assert.equal(approvalMatchesAccount(approval, "act_456"), false)
  assert.equal(approvalMatchesAccount({ approvedAt: approval.approvedAt }, "act_123"), false)
})
