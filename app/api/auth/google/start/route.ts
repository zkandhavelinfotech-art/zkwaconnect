import crypto from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { googleRedirectUri } from "@/lib/auth/google-oauth"
import { requestOrigin, requestUrl } from "@/lib/auth/request-origin"
import { LIMITS, ThrottleError, assertNotLocked, clientIp, recordFailure } from "@/lib/auth/throttle"
import { verifyTurnstile } from "@/lib/auth/turnstile"
import { formatZodFieldErrors } from "@/lib/auth/register-validation"

export const runtime = "nodejs"

const signupDraftSchema = z.object({
  jobTitle: z.string().trim().max(100).optional(),
  phone: z.string().trim().min(8, "Enter owner phone number (8–24 characters).").max(24),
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
  wabaIntent: z.enum(["CREATE_OR_SELECT", "MIGRATE", "ISSUE_HELP"]),
  hasMetaPortfolio: z.enum(["YES", "NO", "UNSURE"]),
  currentProvider: z.string().trim().max(120).optional(),
  migrationPhone: z.string().trim().max(24).optional(),
  existingWabaId: z.string().trim().max(30).optional(),
  issueType: z.string().trim().max(80).optional(),
  issueDetails: z.string().trim().max(1200).optional(),
  expectedVolume: z.enum(["UNDER_1K", "1K_10K", "10K_100K", "OVER_100K"]).optional(),
  message: z.string().trim().max(600).optional(),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: "Accept the Terms and Privacy Policy to continue." }) }),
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

function cookieOptions(request: NextRequest) {
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "")
    .split(",")[0].trim().toLowerCase().split(":")[0]
  const domain = process.env.NODE_ENV === "production" && (host === "zkwaconnect.in" || host.endsWith(".zkwaconnect.in"))
    ? ".zkwaconnect.in"
    : undefined
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, maxAge: 600, path: "/", ...(domain ? { domain } : {}) }
}

function authorization(request: NextRequest, returnTo: string, mode: "login" | "signup") {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) return null
  const redirectUri = googleRedirectUri(requestOrigin(request))
  const state = Buffer.from(JSON.stringify({ nonce: crypto.randomBytes(16).toString("hex"), returnTo, mode })).toString("base64url")
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth")
  url.searchParams.set("client_id", clientId)
  url.searchParams.set("redirect_uri", redirectUri)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", "openid email profile")
  url.searchParams.set("state", state)
  url.searchParams.set("access_type", "online")
  url.searchParams.set("prompt", "select_account")
  return { url, state }
}

// Existing-customer Google sign-in.
export async function GET(request: NextRequest) {
  const requested = request.nextUrl.searchParams.get("returnTo") || "/app/dashboard"
  const returnTo = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/app/dashboard"
  const auth = authorization(request, returnTo, "login")
  if (!auth) return NextResponse.redirect(requestUrl(request, "/login?error=Google+Sign-In+is+not+configured"))
  const response = NextResponse.redirect(auth.url)
  response.cookies.set("zk_google_oauth_state", auth.state, cookieOptions(request))
  return response
}

// Business-owner Google signup. The private registration draft stays in an
// HttpOnly cookie; only the random OAuth state is sent to Google.
export async function POST(request: NextRequest) {
  try {
    const draft = signupDraftSchema.parse(await request.json())
    const ip = await clientIp(), limit = LIMITS.signupIp(ip)
    await assertNotLocked(limit); await recordFailure(limit)
    await verifyTurnstile(draft.turnstileToken, ip)
    // Once Google has verified the owner and the callback creates the isolated
    // workspace, take the customer to the client WABA dashboard. The dashboard
    // exposes the WABA/onboarding status and next action without a second hop.
    const auth = authorization(request, "/app/dashboard", "signup")
    if (!auth) return NextResponse.json({ error: "Google Sign-In is not configured." }, { status: 409 })
    const response = NextResponse.json({ url: auth.url.toString() })
    const options = cookieOptions(request)
    response.cookies.set("zk_google_oauth_state", auth.state, options)
    response.cookies.set("zk_google_signup_draft", Buffer.from(JSON.stringify(draft)).toString("base64url"), options)
    return response
  } catch (error) {
    if (error instanceof z.ZodError) {
      const { fieldErrors, summary } = formatZodFieldErrors(error)
      return NextResponse.json({ error: summary, fieldErrors }, { status: 400 })
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start Google signup." }, { status: error instanceof ThrottleError ? 429 : 400 })
  }
}
