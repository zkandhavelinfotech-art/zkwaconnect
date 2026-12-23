import test from "node:test"
import assert from "node:assert/strict"
import { webhookDedupeKey } from "./webhook-dedupe"

test("dedupes an exact provider retry", () => {
  const event = { organizationId: "org-a", wabaId: "waba-a", eventType: "whatsapp.status.delivered", externalEventId: "wamid-1", payload: { status: "delivered", timestamp: "1" } }
  assert.equal(webhookDedupeKey(event), webhookDedupeKey(event))
})

test("keeps tenant, event and payload changes distinct", () => {
  const event = { organizationId: "org-a", wabaId: "waba-a", eventType: "whatsapp.status.delivered", externalEventId: "wamid-1", payload: { status: "delivered" } }
  assert.notEqual(webhookDedupeKey(event), webhookDedupeKey({ ...event, organizationId: "org-b" }))
  assert.notEqual(webhookDedupeKey(event), webhookDedupeKey({ ...event, eventType: "whatsapp.status.read" }))
  assert.notEqual(webhookDedupeKey(event), webhookDedupeKey({ ...event, payload: { status: "read" } }))
})
