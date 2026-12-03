import { createConnection } from "mariadb"

export type MySqlConnectionInput = {
  host: string
  port: number
  database: string
  user: string
  password?: string
}

export function parseMysqlConnectionString(raw: string): MySqlConnectionInput {
  const url = new URL(raw.trim())
  if (!["mysql:", "mariadb:"].includes(url.protocol)) throw new Error("Use a mysql:// or mariadb:// connection string.")
  const database = decode(url.pathname.replace(/^\//, ""))
  const user = decode(url.username)
  if (!url.hostname || !database || !user) throw new Error("The connection string must include username, host, and database.")
  return { host: url.hostname.replace(/^\[|\]$/g, ""), port: Number(url.port || 3306), database, user, password: decode(url.password) }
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
  const envPassword = (process.env.DB_PASSWORD || "").trim()
  return {
    host: (process.env.DB_HOST || url?.host || "").trim(),
    port: Number(process.env.DB_PORT || url?.port || 3306),
    database: (process.env.DB_NAME || url?.database || "").trim(),
    user: (process.env.DB_USER || url?.user || "").trim(),
    // Never return a password in setup status responses. The runtime URL's
    // decoded value takes precedence so tests match the app's Prisma config.
    password: url?.password || decode(envPassword),
    passwordConfigured: Boolean(url?.password || envPassword),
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
  if (/P1000|ER_ACCESS_DENIED_ERROR|ER_DBACCESS_DENIED_ERROR|1044|1045/.test(code) || /access denied|authentication failed/.test(message)) {
    return { status: "AUTH_REJECTED", message: "MySQL responded but rejected the database user or its permissions. Verify the username/password and grant that user access to this database." }
  }
  if (/P1003|ER_BAD_DB_ERROR|1049/.test(code) || /unknown database|database .* does not exist/.test(message)) {
    return { status: "DATABASE_NOT_FOUND", message: "MySQL is reachable, but the configured database name was not found. Check the database name shown in GoDaddy cPanel." }
  }
  if (/P1001|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ECONNRESET/.test(code) || /can't reach database server|connect.*refused|timed out|getaddrinfo/.test(message)) {
    return { status: "HOST_UNREACHABLE", message: "The app could not reach MySQL at the configured host and port. For GoDaddy cPanel, confirm the database hostname and port in cPanel and restart Node.js after changing them." }
  }
  return { status: "CONNECTION_FAILED", message: "MySQL connection failed. Check DATABASE_URL in GoDaddy's protected environment, then verify the database/user exist and the user is assigned to the database." }
}

export async function testMysqlConnection(input: MySqlConnectionInput) {
  const connection = await createConnection({
    host: input.host,
    port: input.port,
    database: input.database,
    user: input.user,
    password: input.password || undefined,
    connectTimeout: 8000,
  })
  try {
    await connection.query("SELECT 1 AS connection_test")
  } finally {
    await connection.end()
  }
}
