import fs from "node:fs"
import { createConnection } from "mariadb"

export type MySqlConnectionInput = {
  host: string
  port: number
  database: string
  user: string
  password?: string
}

export function parseMysqlConnectionString(raw: string): MySqlConnectionInput {
  let value = raw.trim().replace(/^DATABASE_URL\s*=\s*/i, "").replace(/^["']|["']$/g, "").replace(/[,\\]+$/, "").trim()
  if (!/^(mysql|mariadb):\/\//i.test(value)) throw new Error("Paste a mysql:// or mariadb:// connection string (the DATABASE_URL= prefix is optional).")
  try {
    const url = new URL(value)
    // Query/hash characters are almost always an unescaped reserved character
    // in a copied password for this installer. Reparse the raw authority below.
    if (url.search || url.hash) throw new Error("Connection string includes query or fragment characters.")
    const database = decode(url.pathname.replace(/^\//, ""))
    const user = decode(url.username)
    if (!url.hostname || !database || !user) throw new Error("The connection string must include username, host, and database.")
    return { host: url.hostname.replace(/^\[|\]$/g, ""), port: Number(url.port || 3306), database, user, password: decode(url.password) }
  } catch (urlError) {
    // Accept raw reserved characters in passwords when copied from a .env line.
    // Split at the final @ so an @ inside the password remains part of the password.
    const valueWithoutScheme = value.replace(/^(mysql|mariadb):\/\//i, "")
    const slash = valueWithoutScheme.indexOf("/")
    const at = valueWithoutScheme.lastIndexOf("@", slash < 0 ? undefined : slash)
    if (slash < 0 || at < 0) throw urlError
    const auth = valueWithoutScheme.slice(0, at)
    const hostPort = valueWithoutScheme.slice(at + 1, slash)
    const path = valueWithoutScheme.slice(slash + 1).split(/[?#]/, 1)[0]
    const separator = auth.indexOf(":")
    const hostMatch = hostPort.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/)
    if (separator < 1 || !hostMatch || !path) throw urlError
    const tryDecode = (part: string) => { try { return decodeURIComponent(part) } catch { return part } }
    return { user: tryDecode(auth.slice(0, separator)), password: tryDecode(auth.slice(separator + 1)), host: hostMatch[1].replace(/^\[|\]$/g, ""), port: Number(hostMatch[2] || 3306), database: tryDecode(path) }
  }
}

function decode(value: string) {
  try { return decodeURIComponent(value) } catch { return value }
}

function parseDatabaseUrl() {
  const raw = (process.env.DATABASE_URL || "").trim()
  try {
    const url = new URL(raw)
    if (!["mysql:", "mariadb:"].includes(url.protocol)) return null
    return {
      host: url.hostname,
      port: Number(url.port || 3306),
      database: decode(url.pathname.replace(/^\//, "")),
      user: decode(url.username),
      password: decode(url.password),
    }
  } catch { return null }
}

export function serverDatabaseSettings() {
  const url = parseDatabaseUrl()
  const envPassword = process.env.DB_PASSWORD || ""
  return {
    host: (process.env.DB_HOST || url?.host || "").trim(),
    port: Number(process.env.DB_PORT || url?.port || 3306),
    database: (process.env.DB_NAME || url?.database || "").trim(),
    user: (process.env.DB_USER || url?.user || "").trim(),
    // Never return a password in setup responses. Prefer the separately
    // configured DB_PASSWORD for candidate tests, then fall back to DATABASE_URL.
    password: envPassword || url?.password || "",
    passwordConfigured: Boolean(envPassword || url?.password),
  }
}

/** Build Prisma's canonical URL from separate GoDaddy DB_* fields when provided. */
export function mysqlDatabaseUrlFromEnvironment() {
  const settings = serverDatabaseSettings()
  if (settings.host && settings.database && settings.user && settings.password) {
    const url = new URL("mysql://localhost")
    url.hostname = settings.host
    url.port = String(settings.port || 3306)
    url.username = settings.user
    url.password = settings.password
    url.pathname = `/${settings.database}`
    return url.toString()
  }
  const raw = (process.env.DATABASE_URL || "").trim()
  try {
    const parsed = parseMysqlConnectionString(raw)
    const url = new URL("mysql://localhost")
    url.hostname = parsed.host
    url.port = String(parsed.port || 3306)
    url.username = parsed.user
    url.password = parsed.password || ""
    url.pathname = `/${parsed.database}`
    return url.toString()
  } catch {
    return raw
  }
}

export function mysqlConnectionFailure(error: unknown) {
  const codes: string[] = []
  const messages: string[] = []
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth++) {
    if (typeof current !== "object") break
    const item = current as { code?: unknown; errno?: unknown; message?: unknown; cause?: unknown; meta?: { code?: unknown } }
    for (const code of [item.code, item.errno, item.meta?.code]) if (code != null) codes.push(String(code).toUpperCase())
    if (typeof item.message === "string") messages.push(item.message.toLowerCase())
    current = item.cause
  }
  const code = codes.join(" ")
  const message = messages.join(" ")
  const rawError = messages[0] || ""
  const codeLabel = codes[0] ? ` [${codes[0]}]` : ""
  if (/P1000|ER_ACCESS_DENIED_ERROR|ER_DBACCESS_DENIED_ERROR|1044|1045/.test(code) || /access denied|authentication failed/.test(message)) {
    return { status: "AUTH_REJECTED", message: `MySQL responded but rejected the database user or its permissions${codeLabel}. Verify the username/password and grant that user access to this database.` }
  }
  if (/P1003|ER_BAD_DB_ERROR|1049/.test(code) || /unknown database|database .* does not exist/.test(message)) {
    return { status: "DATABASE_NOT_FOUND", message: `MySQL is reachable, but the configured database name was not found${codeLabel}. Check the database name shown in GoDaddy.` }
  }
  if (/ER_GET_RSA_PUBLIC_KEY|SELF_SIGNED_CERT|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_VERIFY|CERT_/.test(code) || /rsa public key|self-signed|certificate|ssl|tls/.test(message)) {
    return { status: "TLS_OR_AUTH_PLUGIN_ERROR", message: `MySQL TLS/auth handshake failed${codeLabel}: ${rawError || "enable SSL or allowPublicKeyRetrieval."}` }
  }
  if (/P1001|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ECONNRESET|ER_GET_CONNECTION_TIMEOUT/.test(code) || /can't reach database server|connect.*refused|timed out|timeout|getaddrinfo|pool timeout/.test(message)) {
    return { status: "HOST_UNREACHABLE", message: `The app could not reach MySQL at the configured host and port${codeLabel}. Verify the database host/port, Remote MySQL / VPC access in GoDaddy, and restart Node.js after updating env vars.` }
  }
  return { status: "CONNECTION_FAILED", message: `MySQL connection failed${codeLabel}. Check DATABASE_URL in GoDaddy's protected environment, then verify the database/user exist and the user is assigned to the database.` }
}

function linuxMysqlSocket(host: string): string | undefined {
  if (process.platform !== "linux" || (host !== "127.0.0.1" && host !== "localhost")) return undefined
  for (const candidate of ["/var/lib/mysql/mysql.sock", "/var/run/mysqld/mysqld.sock", "/tmp/mysql.sock"]) {
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch { /* ignore */ }
  }
  return undefined
}

export async function testMysqlConnection(input: MySqlConnectionInput) {
  const host = input.host === "localhost" ? "127.0.0.1" : input.host
  const socketPath = linuxMysqlSocket(host)
  const baseConfig: Record<string, unknown> = {
    ...(socketPath ? { socketPath } : { host, port: input.port }),
    database: input.database,
    user: input.user,
    password: input.password || undefined,
    allowPublicKeyRetrieval: true,
    connectTimeout: 6000,
    ...(process.env.DB_SSL === "true" ? { ssl: { rejectUnauthorized: false } } : {}),
  }

  let connection
  try {
    connection = await createConnection(baseConfig)
  } catch (error) {
    const text = error instanceof Error ? error.message.toLowerCase() : ""
    const shouldRetrySsl =
      !baseConfig.ssl &&
      /(ssl|tls|self-signed|certificate|secure connection|rsa public key)/.test(text)
    if (!shouldRetrySsl) throw error
    connection = await createConnection({
      ...baseConfig,
      ssl: { rejectUnauthorized: false },
    })
  }
  try {
    await connection.query("SELECT 1 AS connection_test")
  } finally {
    await connection.end()
  }
}
