import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Public health check for hosting platforms and the deploy workflow: app is up and the database answers.
function cleanPublicConfig(value: string | undefined): string {
  const cleaned = (value || "").trim().replace(/^["']|["']$/g, "")
  if (!cleaned || /^your[-_]/i.test(cleaned)) return ""
  return cleaned
}

export async function GET() {
  const started = Date.now()
  try {
    await prisma.$queryRaw`SELECT 1`
    const googleReady = Boolean(cleanPublicConfig(process.env.GOOGLE_CLIENT_ID) && cleanPublicConfig(process.env.GOOGLE_CLIENT_SECRET) && cleanPublicConfig(process.env.GOOGLE_OAUTH_REDIRECT_URI))
    const metaReady = Boolean(cleanPublicConfig(process.env.META_APP_ID) && cleanPublicConfig(process.env.META_APP_SECRET) && cleanPublicConfig(process.env.META_AGENCY_BUSINESS_ID) && (cleanPublicConfig(process.env.NEXT_PUBLIC_META_CONFIG_ID) || cleanPublicConfig(process.env.META_CONFIG_ID)))
    const emailReady = Boolean(cleanPublicConfig(process.env.SMTP_HOST) && cleanPublicConfig(process.env.SMTP_FROM))
    const turnstileSiteKey = cleanPublicConfig(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) || cleanPublicConfig(process.env.TURNSTILE_SITE_KEY)
    const turnstileSecretReady = Boolean(cleanPublicConfig(process.env.TURNSTILE_SECRET_KEY))
    const turnstileReady = Boolean(turnstileSiteKey && turnstileSecretReady)
    return NextResponse.json(
      {
        ok: true,
        database: "up",
        readyForOnboarding: googleReady && metaReady && emailReady && turnstileReady,
        integrations: { google: googleReady, meta: metaReady, ownerEmailVerification: emailReady, registrationProtection: turnstileReady },
        turnstileSiteKey: turnstileSiteKey || null,
        version: process.env.npm_package_version || null,
        ms: Date.now() - started,
      },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch {
    return NextResponse.json({ ok: false, database: "down" }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
