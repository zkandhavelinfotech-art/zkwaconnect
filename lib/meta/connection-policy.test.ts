import assert from "node:assert/strict"
import test from "node:test"
import { embeddedSignupSelectionError, inferMetaAuthorizationPurpose, missingMetaScopes, tokenHasExpired, WHATSAPP_CONNECTION_SCOPES } from "@/lib/meta/connection-policy"

test("separates WhatsApp and Ads authorization purposes by granted scope", () => {
  assert.equal(inferMetaAuthorizationPurpose(["whatsapp_business_messaging"]), "WHATSAPP")
  assert.equal(inferMetaAuthorizationPurpose(["ads_read", "business_management"]), "META_ADS")
  assert.deepEqual(missingMetaScopes(["whatsapp_business_management"], WHATSAPP_CONNECTION_SCOPES), ["business_management", "whatsapp_business_messaging"])
})

test("rejects a phone or portfolio that Meta did not associate with the selected WABA", () => {
  const base = { wabaId: "11111", returnedWabaIds: ["11111"], phoneNumberId: "22222", returnedPhoneNumberIds: ["22222"], selectedBusinessId: "33333", ownerBusinessId: "33333" }
  assert.equal(embeddedSignupSelectionError(base), null)
  assert.match(embeddedSignupSelectionError({ ...base, returnedPhoneNumberIds: ["99999"] }) || "", /phone number does not belong/)
  assert.match(embeddedSignupSelectionError({ ...base, ownerBusinessId: "88888" }) || "", /Business Portfolio does not own/)
})

test("treats an expired token as unusable and no-expiry business tokens as valid", () => {
  const now = new Date("2026-12-22T00:00:00Z")
  assert.equal(tokenHasExpired(null, now), false)
  assert.equal(tokenHasExpired(new Date("2026-12-21T23:59:59Z"), now), true)
  assert.equal(tokenHasExpired(new Date("2026-12-22T00:00:01Z"), now), false)
})
