import crypto from "node:crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { emailConfigured, sendEmail } from "@/lib/email"
import { LIMITS, ThrottleError, assertNotLocked, clientIp, recordFailure } from "@/lib/auth/throttle"

const sha = (value: string) => crypto.createHash("sha256").update(value).digest("hex")

export async function POST(request: Request) {
  try {
    const { email } = z.object({ email: z.string().trim().email() }).parse(await request.json())
    if (!emailConfigured()) return NextResponse.json({ error: "Verification email is temporarily unavailable." }, { status: 503 })
    const ip = await clientIp(), account = LIMITS.signupEmail(email), fromIp = LIMITS.signupIp(ip)
    await assertNotLocked(account, fromIp); await recordFailure(account, fromIp)
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } })
    if (user?.status === "INACTIVE") {
      const token = crypto.randomBytes(32).toString("base64url")
      await prisma.user.update({ where: { id: user.id }, data: { emailVerificationTokenHash: sha(token), emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } })
      const origin = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "")
      await sendEmail({ to: user.email, subject: "Verify your ZKWAConnect owner account", heading: `Hi ${user.name.split(" ")[0]},`,
        paragraphs: ["Use this new link to verify your business-owner email.", "It expires in 24 hours."],
        button: { text: "Verify owner email", url: `${origin}/api/auth/verify-email?token=${encodeURIComponent(token)}` } })
    }
    return NextResponse.json({ ok: true, message: "If an unverified account exists, a new link has been sent." })
  } catch (error) {
    if (error instanceof ThrottleError) return NextResponse.json({ error: error.message }, { status: 429 })
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not resend verification." }, { status: 400 })
  }
}
