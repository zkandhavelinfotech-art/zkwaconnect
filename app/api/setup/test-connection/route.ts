import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { NextResponse } from "next/server"
import { z } from "zod"
import { mysqlConnectionFailure, parseMysqlConnectionString, serverDatabaseSettings, testMysqlConnection } from "@/lib/db/mysql-connection"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const attempts = new Map<string, number[]>()
const globalAttempts: number[] = []
const WINDOW_MS = 15 * 60 * 1000
const fieldInput = z.object({
  host: z.string().trim().min(1).max(253).refine(value => /^[a-zA-Z0-9.:-]+$/.test(value) || /^\[[a-fA-F0-9:]+\]$/.test(value)),
  port: z.number().int().min(1).max(65535),
  database: z.string().trim().min(1).max(191).refine(value => !/[\0/\\]/.test(value)),
  user: z.string().trim().min(1).max(191).refine(value => !/[\0/]/.test(value)),
  password: z.string().max(512).optional(),
})

function permittedPublicAddress(address: string) {
  if (isIP(address) === 4) {
    const octets = address.split(".").map(Number)
    const [a, b] = octets
    const c = octets[2]
    return !(a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 2 || b === 168)) || (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0 && c === 113) || (a === 100 && b >= 64 && b <= 127) || (a >= 224))
  }
  const value = address.toLowerCase()
  return value.startsWith("2") || value.startsWith("3")
}

async function safeConnectHost(host: string) {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, "")
  const configured = serverDatabaseSettings().host.toLowerCase().replace(/^\[|\]$/g, "")
  // Allow the DB host already configured by the server (including GoDaddy's localhost).
  if (normalized === configured) return host
  if (["localhost", "127.0.0.1", "::1"].includes(normalized)) throw new Error("Local database hosts can only be tested when they match the server's configured database host.")
  if (isIP(normalized)) {
    if (!permittedPublicAddress(normalized)) throw new Error("For safety, the test only allows the server's configured database host or a public database host.")
    return normalized
  }
  const records = await lookup(normalized, { all: true, verbatim: true })
  if (!records.length || records.some(record => !permittedPublicAddress(record.address))) throw new Error("This hostname resolves to a private or reserved network address and cannot be tested here.")
  // Pin the connection to the resolved address to avoid DNS rebinding between validation and connect.
  return records[0].address
}

function isRateLimited(request: Request) {
  const now = Date.now()
  while (globalAttempts.length && globalAttempts[0] <= now - 60_000) globalAttempts.shift()
  if (globalAttempts.length >= 20) return true
  globalAttempts.push(now)
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  const client = request.headers.get("x-real-ip") || forwarded || "unknown"
  const recent = (attempts.get(client) || []).filter(timestamp => timestamp > now - WINDOW_MS)
  if (recent.length >= 5) return true
  recent.push(now)
  attempts.set(client, recent)
  return false
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") || 0)
  if (contentLength > 4096) return NextResponse.json({ error: "Connection details are too long." }, { status: 413, headers: { "Cache-Control": "no-store" } })
  if (isRateLimited(request)) return NextResponse.json({ error: "Too many connection tests. Wait a few minutes, then try again." }, { status: 429, headers: { "Cache-Control": "no-store" } })
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: "Enter valid MySQL connection details." }, { status: 400 }) }
  const databaseUrl = typeof raw === "object" && raw !== null && "databaseUrl" in raw && typeof raw.databaseUrl === "string" ? raw.databaseUrl.trim() : ""
  if (databaseUrl.length > 2048) return NextResponse.json({ error: "Connection string is too long." }, { status: 413, headers: { "Cache-Control": "no-store" } })
  let input: ReturnType<typeof parseMysqlConnectionString>
  try {
    if (databaseUrl) input = parseMysqlConnectionString(databaseUrl)
    else {
      const parsed = fieldInput.safeParse(raw)
      if (!parsed.success) return NextResponse.json({ ok: false, error: "Check the host, port, database, and username fields." }, { status: 400, headers: { "Cache-Control": "no-store" } })
      const settings = serverDatabaseSettings()
      input = { ...parsed.data, password: parsed.data.password || settings.password }
      if (!input.password) return NextResponse.json({ ok: false, error: "Enter the MySQL password or configure DB_PASSWORD on the server." }, { status: 400, headers: { "Cache-Control": "no-store" } })
    }
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Enter valid MySQL connection details." }, { status: 400, headers: { "Cache-Control": "no-store" } })
  }
  try {
    if (input.port !== 3306) throw new Error("For this setup check, use MySQL port 3306.")
    input.host = await safeConnectHost(input.host)
    await testMysqlConnection(input)
    return NextResponse.json({ ok: true, message: "MySQL connection succeeded. If these are corrected values, update GoDaddy's protected DATABASE_URL and restart Node.js before installing." }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    if (error instanceof Error && /connection string|private or reserved|configured database host|port 3306/.test(error.message)) return NextResponse.json({ ok: false, error: error.message }, { status: 400, headers: { "Cache-Control": "no-store" } })
    const failure = mysqlConnectionFailure(error)
    return NextResponse.json({ ok: false, databaseStatus: failure.status, error: failure.message }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
