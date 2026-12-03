import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { NextResponse } from "next/server"
import { mysqlConnectionFailure, parseMysqlConnectionString, testMysqlConnection } from "@/lib/db/mysql-connection"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const attempts = new Map<string, number[]>()
const globalAttempts: number[] = []
const WINDOW_MS = 15 * 60 * 1000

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
  let configured = ""
  try { configured = parseMysqlConnectionString(process.env.DATABASE_URL || "").host.toLowerCase().replace(/^\[|\]$/g, "") } catch { /* no valid server URL to trust */ }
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
  if (contentLength > 4096) return NextResponse.json({ error: "Connection string is too long." }, { status: 413, headers: { "Cache-Control": "no-store" } })
  if (isRateLimited(request)) return NextResponse.json({ error: "Too many connection tests. Wait a few minutes, then try again." }, { status: 429, headers: { "Cache-Control": "no-store" } })
  let raw: unknown
  try { raw = await request.json() } catch { return NextResponse.json({ error: "Enter a valid MySQL connection string." }, { status: 400 }) }
  const databaseUrl = typeof raw === "object" && raw !== null && "databaseUrl" in raw && typeof raw.databaseUrl === "string" ? raw.databaseUrl.trim() : ""
  if (databaseUrl.length > 2048) return NextResponse.json({ error: "Connection string is too long." }, { status: 413, headers: { "Cache-Control": "no-store" } })
  let input
  try {
    input = parseMysqlConnectionString(databaseUrl || process.env.DATABASE_URL || "")
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Enter a valid MySQL connection string." }, { status: 400, headers: { "Cache-Control": "no-store" } })
  }
  try {
    if (input.port !== 3306) throw new Error("For this setup check, use MySQL port 3306.")
    input.host = await safeConnectHost(input.host)
    await testMysqlConnection(input)
    return NextResponse.json({ ok: true, message: databaseUrl ? "Candidate MySQL connection succeeded. Update GoDaddy's protected DATABASE_URL and restart Node.js before installing." : "The MySQL connection configured on this server succeeded." }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    if (error instanceof Error && /connection string|private or reserved|configured database host|port 3306/.test(error.message)) return NextResponse.json({ ok: false, error: error.message }, { status: 400, headers: { "Cache-Control": "no-store" } })
    const failure = mysqlConnectionFailure(error)
    return NextResponse.json({ ok: false, databaseStatus: failure.status, error: failure.message }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }
}
