import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { createSession, setActiveWorkspace } from "@/lib/auth/session"
import { requestOrigin } from "@/lib/auth/request-origin"

const sha = (value: string) => crypto.createHash("sha256").update(value).digest("hex")

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") || ""
  const origin = (process.env.APP_URL || requestOrigin(request)).replace(/\/+$/, "")
  if (token.length < 20) return NextResponse.redirect(new URL("/verify-email?error=invalid", origin))
  const user = await prisma.user.findFirst({ where: { emailVerificationTokenHash: sha(token) },
    include: { memberships: { where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" }, take: 1 } } })
  if (!user || !user.emailVerificationExpiresAt || user.emailVerificationExpiresAt < new Date())
    return NextResponse.redirect(new URL("/verify-email?error=expired", origin))
  await prisma.user.update({ where: { id: user.id }, data: {
    status: "ACTIVE", emailVerifiedAt: new Date(), emailVerificationTokenHash: null, emailVerificationExpiresAt: null,
  } })
  await createSession(user.id)
  if (user.memberships[0]) await setActiveWorkspace(user.memberships[0].organizationId)
  return NextResponse.redirect(new URL("/onboarding", origin))
}
