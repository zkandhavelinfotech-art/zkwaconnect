import { NextResponse } from "next/server"
import { z } from "zod"
import { getSession } from "@/lib/auth/session"
import { loadEnvEntries, saveEnvEntries, serializeEnvEntries } from "@/lib/admin/env-file"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const NO_STORE = { headers: { "Cache-Control": "no-store" } }

async function requireSuperAdmin() {
  const session = await getSession()
  if (session?.user.adminRole !== "SUPER_ADMIN") {
    throw Object.assign(new Error("Super admin access required."), { status: 403 })
  }
  return session.user
}

const entrySchema = z.object({
  key: z.string().trim().regex(/^[A-Z_][A-Z0-9_]*$/i, "Variable names must contain letters, numbers, and underscores."),
  value: z.string().max(4096),
  enabled: z.boolean(),
  comment: z.string().max(500).optional(),
})

const saveSchema = z.object({
  entries: z.array(entrySchema).min(1).max(300),
})

export async function GET() {
  try {
    await requireSuperAdmin()
    const { filePath, fileExists, entries } = loadEnvEntries()
    return NextResponse.json({
      filePath,
      fileExists,
      entries,
      rawEnv: serializeEnvEntries(entries),
    }, NO_STORE)
  } catch (error) {
    const status = (error as { status?: number })?.status || 500
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read .env entries." }, { status, ...NO_STORE })
  }
}

export async function POST(request: Request) {
  try {
    await requireSuperAdmin()
    const input = saveSchema.parse(await request.json())
    const result = saveEnvEntries(input.entries)
    const reloaded = loadEnvEntries()
    return NextResponse.json({
      ok: true,
      message: `Saved ${result.count} variables to ${result.filePath}.`,
      filePath: reloaded.filePath,
      fileExists: reloaded.fileExists,
      entries: reloaded.entries,
      rawEnv: serializeEnvEntries(reloaded.entries),
    }, NO_STORE)
  } catch (error) {
    const status = (error as { status?: number })?.status || 400
    return NextResponse.json({
      error: error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Could not save .env.",
    }, { status, ...NO_STORE })
  }
}
