import assert from "node:assert/strict"
import test from "node:test"
import { accountScopesFitClientScope, partnerAccountAllowed, partnerClientScope } from "./scopes"

test("agency client queries remain constrained to the assigned client set", () => {
  assert.deepEqual(partnerClientScope({ clientScope: ["client-a", "client-b"] }, "agency-1"), {
    partnerId: "agency-1", id: { in: ["client-a", "client-b"] },
  })
})

test("an agency member cannot request a client outside their assigned scope", () => {
  assert.throws(() => partnerClientScope({ clientScope: ["client-a"] }, "agency-1", "client-b"), error => (error as Error & { status: number }).status === 403)
})

test("client account scopes match organization, platform, and account ID", () => {
  const scope = { accountScope: [{ organizationId: "client-a", platform: "google_ads", accountId: "1234567890" }] }
  assert.equal(partnerAccountAllowed(scope, "client-a", "GOOGLE_ADS", "1234567890"), true)
  assert.equal(partnerAccountAllowed(scope, "client-b", "GOOGLE_ADS", "1234567890"), false)
  assert.equal(partnerAccountAllowed(scope, "client-a", "META", "1234567890"), false)
})

test("advertising account grants cannot exceed the member's assigned clients", () => {
  assert.equal(accountScopesFitClientScope([{ organizationId: "client-a", platform: "META", accountId: "act_1" }], ["client-a"]), true)
  assert.equal(accountScopesFitClientScope([{ organizationId: "client-b", platform: "META", accountId: "act_2" }], ["client-a"]), false)
  assert.equal(accountScopesFitClientScope(null, ["client-a"]), true)
})
