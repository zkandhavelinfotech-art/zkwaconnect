import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { errorStatus, requireMember } from "@/lib/auth/member"

export async function GET() {
  try {
    const { organizationId, role } = await requireMember()
    const profile = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, country: true, businessType: true, industry: true } })
    return NextResponse.json({ profile, canEdit: ["OWNER", "ADMIN", "MANAGER"].includes(role) })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load workspace business profile." }, { status: errorStatus(error) })
  }
}

const inputSchema = z.object({
  name: z.string().trim().min(2, "Enter the business or workspace name.").max(120),
  country: z.string().trim().regex(/^[A-Z]{2}$/, "Choose a two-letter country code."),
  businessType: z.string().trim().min(2, "Enter the type of business.").max(80),
  industry: z.string().trim().min(2, "Enter your industry.").max(100),
})

export async function PATCH(request: Request) {
  try {
    const { organizationId, userId } = await requireMember({ manager: true })
    const input = inputSchema.parse(await request.json())
    const profile = await prisma.organization.update({ where: { id: organizationId }, data: input,
      select: { name: true, country: true, businessType: true, industry: true } })
    await prisma.auditLog.create({ data: { organizationId, userId, actorType: "USER", action: "WORKSPACE_BUSINESS_PROFILE_UPDATED", resource: "Organization", resourceId: organizationId,
      metadata: { name: profile.name, country: profile.country, businessType: profile.businessType, industry: profile.industry } } })
    return NextResponse.json({ ok: true, profile, message: "Workspace business profile saved." })
  } catch (error) {
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not save workspace business profile." }, { status: errorStatus(error) })
  }
}
