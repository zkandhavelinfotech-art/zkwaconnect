import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"
import { FLOW_PRESETS } from "@/lib/flows/presets"

export async function GET() {
  const session = await getSession()
  const organizationId = session?.user.memberships[0]?.organizationId
  if (!organizationId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { slug: true } })
  if (!organization) return NextResponse.json({ error: "Workspace not found" }, { status: 404 })

  const presets = FLOW_PRESETS.filter(preset => !preset.workspaceSlugs || preset.workspaceSlugs.includes(organization.slug))
  return NextResponse.json({ presets })
}
