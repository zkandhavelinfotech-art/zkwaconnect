import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"
import { createDeletionRequest, parseSignedRequest } from "@/lib/data-deletion"

// Meta App Dashboard → Settings → Basic → "Data deletion request URL": https://<your domain>/api/meta/data-deletion
// Meta POSTs a signed_request when someone removes the app; we record it and return a status link + confirmation code.
export async function POST(request: Request) {
  const secret = process.env.META_APP_SECRET
  if (!secret) return NextResponse.json({ error: "Not configured" }, { status: 503 })
  try {
    const form = await request.formData()
    const signed = String(form.get("signed_request") || "")
    const data = parseSignedRequest(signed, secret)
    const record = await createDeletionRequest({ source: "META_CALLBACK", facebookUserId: data.user_id, note: "Meta requested account data deletion after app removal." })
    // Remove the platform-held credential tied to this Meta identity immediately.
    // Workspace-owned chats, contacts and campaigns are retained because the Meta callback
    // identifies an integration user, not necessarily the workspace data owner.
    const removed = await prisma.metaConnection.updateMany({
      where: { metaUserId: data.user_id },
      data: { accessTokenEncrypted: null, metaUserId: null, businessManagerId: null, tokenExpiresAt: null, status: "DISCONNECTED" },
    })
    await prisma.dataDeletionRequest.update({ where: { id: record.id }, data: {
      status: "COMPLETED", completedAt: new Date(),
      note: removed.count ? "Meta access token and identity link removed. Workspace-owned conversations, contacts and campaign records were retained." : "No stored Meta credential matched this identity. Workspace-owned data was not deleted.",
    } })
    const site = (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "")
    return NextResponse.json({ url: `${site}/data-deletion?code=${record.code}`, confirmation_code: record.code })
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  }
}
