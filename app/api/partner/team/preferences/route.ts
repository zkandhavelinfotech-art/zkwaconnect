import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { fail, sessionUser } from "@/lib/partners/http"
import { requirePartner } from "@/lib/partners/partners"

const categories = ["campaign_paused", "campaign_disapproved", "budget_threshold", "performance", "account_connection", "token_expiry", "unusual_spend", "whatsapp_delivery", "whatsapp_template", "whatsapp_phone_quality", "whatsapp_webhook"] as const
export async function PATCH(request: Request) {
  try {
    const user = await sessionUser(); const partner = await requirePartner(user.id)
    const prefs = z.object({ email: z.boolean().optional(), ...Object.fromEntries(categories.map(key => [key, z.boolean().optional()])) }).parse(await request.json())
    await prisma.partnerMember.update({ where: { id: partner.memberId }, data: { alertPreferences: prefs } })
    await prisma.auditLog.create({ data: { userId: user.id, organizationId: partner.organizationId, actorType: "USER", action: "PARTNER_ALERT_PREFERENCES_UPDATED", resource: "PartnerMember", resourceId: partner.memberId } })
    return NextResponse.json({ ok: true, message: "Your alert preferences were saved." })
  } catch (error) { return fail(error) }
}
