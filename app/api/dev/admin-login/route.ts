import { NextResponse } from "next/server"
import { prisma } from "@/lib/db/prisma"

// Local development convenience only. A password is intentionally never sent
// to the browser; production returns 404 and keeps the normal login flow.
export async function GET() {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ error: "Not found" }, { status: 404 })
  const configured = (process.env.PRIMARY_ADMIN_EMAIL || process.env.SEED_ADMIN_EMAIL || "").trim().toLowerCase()
  const admin = await prisma.user.findFirst({
    where: {
      ...(configured ? { email: configured } : {}),
      adminRole: "SUPER_ADMIN",
      status: "ACTIVE",
    },
    orderBy: { createdAt: "asc" },
    select: { email: true },
  })
  if (!admin) return NextResponse.json({ email: null })
  return NextResponse.json({ email: admin.email })
}
