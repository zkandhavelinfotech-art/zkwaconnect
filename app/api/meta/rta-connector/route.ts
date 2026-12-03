import { NextResponse } from "next/server"

// Retired. This path previously contained fixed client Portfolio, WABA, phone,
// Page, and agency IDs. A shared SaaS must operate only on assets selected
// from the authenticated workspace, never a named customer's assets.
export async function GET() {
  return NextResponse.json({ error: "This legacy customer-specific endpoint has been retired." }, { status: 410 })
}

export async function POST() {
  return NextResponse.json({ error: "This legacy customer-specific endpoint has been retired." }, { status: 410 })
}
