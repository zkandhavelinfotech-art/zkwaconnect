export type WhatsAppSendRoute = {
  organizationId: string
  channel: string
  contact: { organizationId: string; phone: string }
  phoneNumber: { phoneNumberId: string; waba: { organizationId: string } } | null
}

export type WhatsAppSendTargetIdentity = {
  metaPhoneNumberId: string
  to: string
}

function normalizedPhone(value: string) {
  return value.replace(/\D/g, "")
}

export function assertWhatsAppSendTarget(route: WhatsAppSendRoute, target: WhatsAppSendTargetIdentity) {
  if (route.channel !== "WHATSAPP" || !route.phoneNumber ||
      route.phoneNumber.waba.organizationId !== route.organizationId ||
      route.contact.organizationId !== route.organizationId ||
      route.phoneNumber.phoneNumberId !== target.metaPhoneNumberId ||
      normalizedPhone(route.contact.phone) !== normalizedPhone(target.to)) {
    throw Object.assign(new Error("The selected WhatsApp number and recipient do not belong to this workspace conversation."), { status: 403 })
  }
}
