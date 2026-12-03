import { NextResponse } from "next/server"
import { runRetentionSweep } from "@/lib/enterprise/retention"

export const runtime = "nodejs"
export const maxDuration = 60

// Schedule daily. Without RETENTION_DELETION_ENABLED=true this reports only
// what would be removed, so a production deploy cannot unexpectedly erase data.
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const dryRun = process.env.RETENTION_DELETION_ENABLED !== "true"
  return NextResponse.json(await runRetentionSweep(dryRun))
}
