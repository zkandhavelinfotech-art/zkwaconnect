import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { emailConfigured, ownerEmailVerificationRequired, smtpEnabled } from "@/lib/email"
import { metaLoginConfig } from "@/lib/meta/config"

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
    const googleReady = Boolean(cleanPublicConfig(process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) && cleanPublicConfig(process.env.GOOGLE_CLIENT_SECRET) && cleanPublicConfig(process.env.GOOGLE_OAUTH_REDIRECT_URI))
    const metaConfig = await metaLoginConfig()
    const metaReady = Boolean(metaConfig.ready && metaConfig.embeddedSignupReady && cleanPublicConfig(process.env.META_AGENCY_BUSINESS_ID))
    const emailReady = emailConfigured()
    const verificationRequired = ownerEmailVerificationRequired()
    const turnstileSiteKey = cleanPublicConfig(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) || cleanPublicConfig(process.env.TURNSTILE_SITE_KEY)
    const turnstileSecretReady = Boolean(cleanPublicConfig(process.env.TURNSTILE_SECRET_KEY))
    const turnstileReady = Boolean(turnstileSiteKey && turnstileSecretReady)
    return NextResponse.json(
      {
        ok: true,
        database: "up",
        readyForOnboarding: googleReady && metaReady && turnstileReady && (emailReady || !verificationRequired),
        integrations: {
          google: googleReady,
          meta: metaReady,
          metaCustomerOAuthTested: metaConfig.customerOAuthTested,
          metaEmbeddedSignupConfigured: metaConfig.embeddedSignupReady,
          smtp: smtpEnabled() && emailReady,
          ownerEmailVerification: emailReady,
          registrationProtection: turnstileReady,
        },
        ownerEmailVerificationRequired: verificationRequired,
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
