import { NextResponse } from "next/server"
import { z } from "zod"
import { currentSessionTokenHash, getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/db/prisma"

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
  const currentHash = await currentSessionTokenHash()
  const sessions = await prisma.session.findMany({ where: { userId: session.user.id, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, tokenHash: true, createdAt: true, lastSeenAt: true, expiresAt: true } })
  return NextResponse.json({ sessions: sessions.map(item => ({ id: item.id, current: item.tokenHash === currentHash, createdAt: item.createdAt, lastSeenAt: item.lastSeenAt, expiresAt: item.expiresAt })) })
}

const input = z.object({ id: z.string().min(1).optional(), allOther: z.boolean().optional() }).refine(value => value.id || value.allOther, "Choose a session to revoke.")

export async function DELETE(request: Request) {
  try {
    const session = await getSession()
    if (!session) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 })
    const body = input.parse(await request.json())
    const currentHash = await currentSessionTokenHash()
    const where = body.allOther ? { userId: session.user.id, tokenHash: { not: currentHash || "" } } : { id: body.id, userId: session.user.id }
    const result = await prisma.session.deleteMany({ where })
    return NextResponse.json({ ok: true, revoked: result.count, message: body.allOther ? "Other devices have been signed out." : "Session revoked." })
  } catch (error) { return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message : "Could not revoke that session." }, { status: 400 }) }
}
