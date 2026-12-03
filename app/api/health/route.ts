import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Public health check for hosting platforms and the deploy workflow: app is up and the database answers.
export async function GET() {
  const started = Date.now()
  try {
    await prisma.$queryRaw`SELECT 1`
    const googleReady = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_OAUTH_REDIRECT_URI)
    const metaReady = Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_AGENCY_BUSINESS_ID && process.env.NEXT_PUBLIC_META_CONFIG_ID)
    const emailReady = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM)
    const turnstileReady = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY)
    return NextResponse.json({ ok: true, database: "up", readyForOnboarding: googleReady && metaReady && emailReady && turnstileReady,
      integrations: { google: googleReady, meta: metaReady, ownerEmailVerification: emailReady, registrationProtection: turnstileReady },
      version: process.env.npm_package_version || null, ms: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ ok: false, database: "down" }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
