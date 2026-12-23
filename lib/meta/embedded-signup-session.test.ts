import test from "node:test"
import assert from "node:assert/strict"
import { parseEmbeddedSignupSession } from "./embedded-signup-session"

test("reads v5 messaging account and coexistence fields", () => {
  assert.deepEqual(parseEmbeddedSignupSession({
    type: "WA_EMBEDDED_SIGNUP", event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
    data: { phone_number_id: "123456", messaging_account_ids: ["987654"], business_id: "333333", is_on_biz_app: true },
  }), {
    event: "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING", wabaIds: ["987654"], phoneNumberId: "123456",
    businessId: "333333", isOnBizApp: true,
  })
})

test("keeps compatibility with legacy waba_id session payloads", () => {
  assert.deepEqual(parseEmbeddedSignupSession({ type: "WA_EMBEDDED_SIGNUP", event: "FINISH", data: { waba_id: "123456" } }), {
    event: "FINISH", wabaIds: ["123456"], phoneNumberId: null, businessId: null, isOnBizApp: false,
  })
})

test("ignores unrelated postMessage payloads", () => {
  assert.equal(parseEmbeddedSignupSession({ type: "OTHER", event: "FINISH" }), null)
  assert.equal(parseEmbeddedSignupSession("not an object"), null)
})
