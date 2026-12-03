import { NextResponse } from "next/server"

// Meta must be configured with the one canonical, signature-verified endpoint:
// /api/webhooks/whatsapp. Keeping two processors caused duplicate delivery and
// inconsistent security behaviour during retries.
const retired = () => NextResponse.json({
  error: "Webhook endpoint moved to /api/webhooks/whatsapp. Update the Meta callback URL before retrying.",
}, { status: 410 })

export const GET = retired
export const POST = retired
