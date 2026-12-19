import crypto from "node:crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/db/prisma"
import { LIMITS, ThrottleError, assertNotLocked, clientIp, recordFailure } from "@/lib/auth/throttle"
import { hashPassword } from "@/lib/auth/password"
import { createSession, setActiveWorkspace } from "@/lib/auth/session"
import { createWorkspace } from "@/lib/workspaces"
import { emailConfigured, ownerEmailVerificationRequired, sendEmail } from "@/lib/email"
import { verifyTurnstile } from "@/lib/auth/turnstile"
import { formatZodFieldErrors } from "@/lib/auth/register-validation"

const TERMS_VERSION = process.env.TERMS_VERSION || "2026-11-28"
const PRIVACY_VERSION = process.env.PRIVACY_VERSION || "2026-11-28"
const sha = (value: string) => crypto.createHash("sha256").update(value).digest("hex")

const requestSchema = z.object({
  name: z.string().trim().min(2, "Enter owner name (at least 2 characters).").max(100),
  jobTitle: z.string().trim().max(100).optional(),
  businessName: z.string().trim().min(2, "Enter brand / trading name (at least 2 characters).").max(120),
  legalName: z.string().trim().min(2, "Enter legal business name (at least 2 characters).").max(160),
  businessType: z.string().trim().min(2, "Select a business type.").max(80),
  industry: z.string().trim().min(2, "Enter your industry (at least 2 characters).").max(100),
  businessWebsite: z.union([z.string().trim().url("Enter a valid website URL (e.g. https://example.com)."), z.literal("")]).optional(),
  country: z.string().trim().length(2, "Select a country.").default("IN"),
  state: z.string().trim().min(2, "Enter your state / region (at least 2 characters).").max(100),
  billingAddress: z.string().trim().min(5, "Enter your registered business address (at least 5 characters).").max(240),
  billingCity: z.string().trim().min(2, "Enter your city (at least 2 characters).").max(100),
  billingPostalCode: z.string().trim().min(3, "Enter your postal / PIN code (3–20 characters).").max(20),
  gstin: z.string().trim().max(15, "GSTIN / tax ID must be 15 characters or fewer.").optional(),
  email: z.string().trim().email("Enter a valid work email address.").max(160),
  phone: z.string().trim().min(8, "Enter owner phone number (8–24 characters).").max(24),
  password: z.string().min(8, "Password must be at least 8 characters.").max(200),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: "Accept the Terms and Privacy Policy to continue." }) }),
  expectedVolume: z.enum(["UNDER_1K", "1K_10K", "10K_100K", "OVER_100K"]).optional(),
  message: z.string().trim().max(600).optional(),
  wabaIntent: z.enum(["CREATE_OR_SELECT", "MIGRATE", "ISSUE_HELP"]),
  hasMetaPortfolio: z.enum(["YES", "NO", "UNSURE"]),
  currentProvider: z.string().trim().max(120).optional(),
  migrationPhone: z.string().trim().max(24).optional(),
  existingWabaId: z.string().trim().max(30).optional(),
  issueType: z.string().trim().max(80).optional(),
  issueDetails: z.string().trim().max(2000).optional(),
  companyFax: z.string().max(0).optional(),
  turnstileToken: z.string().max(2048).optional(),
}).superRefine((input, ctx) => {
  if (input.wabaIntent === "MIGRATE") {
    if (!input.currentProvider) ctx.addIssue({ code: "custom", path: ["currentProvider"], message: "Select the current WhatsApp provider." })
    if (!input.migrationPhone) ctx.addIssue({ code: "custom", path: ["migrationPhone"], message: "Enter the number to migrate." })
  }
  if (input.wabaIntent === "ISSUE_HELP") {
    if (!input.issueType) ctx.addIssue({ code: "custom", path: ["issueType"], message: "Select the WABA issue." })
    if (!input.issueDetails || input.issueDetails.length < 10) ctx.addIssue({ code: "custom", path: ["issueDetails"], message: "Describe the WABA issue in at least 10 characters." })
  }
})

// Public self-service signup: user + isolated trial workspace + onboarding session.
export async function POST(request: Request) {
  try {
    const input = requestSchema.parse(await request.json())
    if (input.companyFax) return NextResponse.json({ ok: true })
    const email = input.email.toLowerCase()
    const acquisition: Record<string, string> = {}
    try {
      const referer = request.headers.get("referer")
      if (referer) {
        const url = new URL(referer)
        for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
          const value = url.searchParams.get(key)?.trim().slice(0, 120)
          if (value) acquisition[key] = value
        }
        acquisition.landingPath = url.pathname.slice(0, 200)
      }
    } catch { /* Ignore malformed referrers; registration must remain available. */ }
    const ip = await clientIp()
    await verifyTurnstile(input.turnstileToken, ip)
    const signupEmail = LIMITS.signupEmail(email), signupIp = LIMITS.signupIp(ip)
    await assertNotLocked(signupEmail, signupIp)
    await recordFailure(signupEmail, signupIp)
    const requireEmailVerification = ownerEmailVerificationRequired()
    if (process.env.NODE_ENV === "production" && requireEmailVerification && !emailConfigured())
      return NextResponse.json({ error: "Owner email verification is temporarily unavailable. Please contact support." }, { status: 503 })
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } })
    if (existing) return NextResponse.json({ error: "An account with this email already exists. Sign in instead." }, { status: 409 })

    const verificationToken = crypto.randomBytes(32).toString("base64url")
    const passwordHash = await hashPassword(input.password)
    const verificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const { user, workspace } = await prisma.$transaction(async tx => {
      const user = await tx.user.create({ data: {
        name: input.name, jobTitle: input.jobTitle || null, email, phone: input.phone, passwordHash,
        status: requireEmailVerification ? "INACTIVE" : "ACTIVE",
        adminRole: "NONE",
        emailVerificationTokenHash: requireEmailVerification ? sha(verificationToken) : null,
        emailVerificationExpiresAt: requireEmailVerification ? verificationExpiresAt : null,
        termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION,
        privacyVersion: PRIVACY_VERSION,
      } })
      const workspace = await createWorkspace(user.id, {
        name: input.businessName, legalName: input.legalName, businessType: input.businessType, industry: input.industry,
        website: input.businessWebsite || undefined, email, phone: input.phone, country: input.country, state: input.state,
        billingAddress: input.billingAddress, billingCity: input.billingCity, billingPostalCode: input.billingPostalCode,
        gstin: input.gstin || undefined, wabaIntent: input.wabaIntent, currentProvider: input.currentProvider,
        migrationPhone: input.migrationPhone, existingWabaId: input.existingWabaId, issueType: input.issueType,
        issueDetails: input.issueDetails, hasMetaPortfolio: input.hasMetaPortfolio === "YES" ? true : input.hasMetaPortfolio === "NO" ? false : undefined,
      }, tx)

      if (input.wabaIntent === "ISSUE_HELP") {
        await tx.supportTicket.create({ data: {
        organizationId: workspace.id,
        createdBy: user.id,
        subject: `[WABA Onboarding Registration Help] ${input.issueType}`,
        description: `${input.issueDetails}\n\nOwner: ${input.name} (${email}, ${input.phone})\nExisting WABA: ${input.existingWabaId || "Not provided"}`,
        priority: "HIGH",
        status: "OPEN",
        } })
        await tx.onboarding.update({ where: { organizationId: workspace.id }, data: { status: "MANUAL_REVIEW" } })
      }

      await tx.auditLog.create({ data: {
        userId: user.id, organizationId: workspace.id, actorType: "USER", action: "SELF_SERVICE_SIGNUP", resource: "Organization",
        resourceId: workspace.id, ipAddress: ip, userAgent: request.headers.get("user-agent")?.slice(0, 500) || null,
        metadata: { name: input.name, jobTitle: input.jobTitle || "", businessName: input.businessName, legalName: input.legalName,
          businessType: input.businessType, industry: input.industry, email, phone: input.phone, wabaIntent: input.wabaIntent,
          currentProvider: input.currentProvider || "", migrationPhone: input.migrationPhone || "", issueType: input.issueType || "",
          expectedVolume: input.expectedVolume || "UNDER_1K", message: input.message || "", termsAcceptedAt: new Date().toISOString(),
          termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, acquisition },
      } })
      return { user, workspace }
    })

    const origin = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "")
    const verificationUrl = `${origin}/api/auth/verify-email?token=${encodeURIComponent(verificationToken)}`
    if (requireEmailVerification && emailConfigured()) try {
      await sendEmail({ to: email, subject: "Verify your ZKWAConnect owner account", heading: `Hi ${input.name.split(" ")[0]},`,
        paragraphs: ["Verify this email address to activate your business-owner login.", "The verification link expires in 24 hours."],
        button: { text: "Verify owner email", url: verificationUrl }, footer: "If you did not register this business, ignore this message." })
    } catch (mailError) { console.error("[signup] owner verification email failed", mailError) }
    if (input.wabaIntent === "ISSUE_HELP" && process.env.SUPPORT_EMAIL && emailConfigured()) {
      await sendEmail({ to: process.env.SUPPORT_EMAIL, subject: `New WABA onboarding ticket: ${input.issueType}`,
        heading: "A business owner requested WABA assistance", paragraphs: [
          `Business: ${input.businessName}`, `Owner: ${input.name} (${email}, ${input.phone})`,
          `Issue: ${input.issueType}`, input.issueDetails || "No additional details.",
        ], button: { text: "Open onboarding tickets", url: `${origin}/admin/onboarding` } }).catch(error => console.error("[signup] support notification failed", error))
    }
    if (!requireEmailVerification) {
      await createSession(user.id)
      await setActiveWorkspace(workspace.id)
      return NextResponse.json({ ok: true, redirect: "/onboarding", message: "Workspace created. Continuing to WABA setup." }, { status: 201 })
    }
    return NextResponse.json({ ok: true, redirect: `/verify-email?email=${encodeURIComponent(email)}`,
      ...(process.env.NODE_ENV !== "production" ? { devVerificationUrl: verificationUrl } : {}),
      message: "Workspace created. Verify the owner email to continue." }, { status: 201 })
  } catch (error) {
    if (error instanceof ThrottleError) return NextResponse.json({ error: error.message }, { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } })
    if (error instanceof z.ZodError) {
      const { fieldErrors, summary } = formatZodFieldErrors(error)
      return NextResponse.json({ error: summary, fieldErrors }, { status: 400 })
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not submit your request. Please try again." }, { status: 400 })
  }
}
