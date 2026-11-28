import { NextRequest, NextResponse } from "next/server"
import { recordQrScan } from "@/lib/whatsapp/qr"

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const userAgent = request.headers.get("user-agent")

  const targetUrl = await recordQrScan(id, userAgent)
  if (!targetUrl) {
    return new NextResponse("QR campaign link not found or retired.", { status: 404 })
  }

  // 302 Temporary Redirect to wa.me target link
  return NextResponse.redirect(targetUrl, 302)
}
