import assert from "node:assert/strict"
import test from "node:test"
import { approvalMatchesAction, scopedApprovalQueue, type CampaignApproval } from "./campaign-approvals"

const approval: CampaignApproval = { id: "approval-1", partnerId: "agency-1", clientId: "client-a", platform: "META", accountId: "act-10", campaignId: "campaign-4",
  action: "update", changes: { name: "Approved name", dailyBudget: 25 }, requestedBy: "manager-1", requestedAt: new Date().toISOString(), status: "APPROVED" }

test("approval is bound to the exact client, platform, account, campaign, action and changes", () => {
  const base = { partnerId: "agency-1", clientId: "client-a", platform: "META", accountId: "act-10", campaignId: "campaign-4", action: "update", changes: { name: "Approved name", dailyBudget: 25 } }
  assert.equal(approvalMatchesAction(approval, base), true)
  assert.equal(approvalMatchesAction(approval, { ...base, clientId: "client-b" }), false)
  assert.equal(approvalMatchesAction(approval, { ...base, accountId: "act-11" }), false)
  assert.equal(approvalMatchesAction(approval, { ...base, changes: { name: "Different name", dailyBudget: 25 } }), false)
  assert.equal(approvalMatchesAction({ ...approval, status: "PENDING" }, base), false)
})

test("agency approval queues include only that agency and assigned clients", () => {
  const other = { ...approval, id: "approval-2", partnerId: "agency-2" }
  const unassigned = { ...approval, id: "approval-3", clientId: "client-b" }
  assert.deepEqual(scopedApprovalQueue([approval, other, unassigned], "agency-1", ["client-a"]).map(item => item.id), ["approval-1"])
})
