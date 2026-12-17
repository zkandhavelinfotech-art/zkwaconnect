import assert from "node:assert/strict"
import test from "node:test"
import { apiPermission, atLeast } from "./permissions"

test("campaign and ads access requires manager-level membership", () => {
  assert.equal(apiPermission("MANAGER", "POST", "/api/meta/ads/create"), null)
  assert.match(apiPermission("AGENT", "POST", "/api/meta/ads/create") || "", /can't change/)
  assert.match(apiPermission("VIEWER", "GET", "/api/campaigns" ) || "", /can't view/)
})

test("role ordering keeps viewers below agents and owners above administrators", () => {
  assert.equal(atLeast("VIEWER", "AGENT"), false)
  assert.equal(atLeast("OWNER", "ADMIN"), true)
})

test("billing writes remain restricted to admins and owners", () => {
  assert.equal(apiPermission("ADMIN", "PUT", "/api/billing/profile"), null)
  assert.match(apiPermission("MANAGER", "PUT", "/api/billing/profile") || "", /can't change/)
})
