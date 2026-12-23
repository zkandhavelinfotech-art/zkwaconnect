import test from "node:test"
import assert from "node:assert/strict"
import { assertWhatsAppSendTarget } from "./send-target"

const route = {
  organizationId: "org-a",
  channel: "WHATSAPP",
  contact: { organizationId: "org-a", phone: "+919876543210" },
  phoneNumber: { phoneNumberId: "meta-phone-a", waba: { organizationId: "org-a" } },
}

test("accepts a send route when tenant, WhatsApp number and recipient match", () => {
  assert.doesNotThrow(() => assertWhatsAppSendTarget(route, { metaPhoneNumberId: "meta-phone-a", to: "919876543210" }))
})

test("rejects a number from another workspace", () => {
  assert.throws(() => assertWhatsAppSendTarget(route, { metaPhoneNumberId: "meta-phone-b", to: "919876543210" }), /do not belong/)
})

test("rejects a recipient different from the conversation contact", () => {
  assert.throws(() => assertWhatsAppSendTarget(route, { metaPhoneNumberId: "meta-phone-a", to: "919000000000" }), /do not belong/)
})

test("rejects a non-WhatsApp or detached conversation", () => {
  assert.throws(() => assertWhatsAppSendTarget({ ...route, channel: "INSTAGRAM" }, { metaPhoneNumberId: "meta-phone-a", to: "919876543210" }))
  assert.throws(() => assertWhatsAppSendTarget({ ...route, phoneNumber: null }, { metaPhoneNumberId: "meta-phone-a", to: "919876543210" }))
})
