import fs from "node:fs"
import fsPromises from "node:fs/promises"
import path from "node:path"

// Updates KEY=value lines in the active environment file, keeping comments and order, and applies the values to this
// running process. Keeps a single .env.backup of the previous file (it contains secrets, so only one copy).
export async function updateEnvFile(values: Record<string, string>) {
  const file = resolveEnvFilePath()
  const original = await fsPromises.readFile(file, "utf8").catch(() => "")
  const eol = original.includes("\r\n") ? "\r\n" : "\n"
  const pending = new Map(Object.entries(values))
  const lines = original ? original.split(/\r?\n/) : []

  const updated = lines.map(line => {
    const key = line.match(/^\s*([A-Z0-9_]+)\s*=/)?.[1]
    if (!key || !pending.has(key)) return line
    const value = pending.get(key)!
    pending.delete(key)
    return `${key}=${value}`
  })
  if (pending.size) {
    while (updated.length && updated[updated.length - 1] === "") updated.pop()
    updated.push("", "# Added from Admin → Meta app setup")
    for (const [key, value] of pending) updated.push(`${key}=${value}`)
  }

  if (original) await fsPromises.writeFile(path.join(process.cwd(), ".env.backup"), original, { mode: 0o600 })
  await fsPromises.writeFile(file, `${updated.join(eol).replace(/\s*$/, "")}${eol}`, { mode: 0o600 })
  for (const [key, value] of Object.entries(values)) process.env[key] = value
  return { file, backup: original ? ".env.backup" : null }
}

export function canWriteEnvFile() {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_ENV_WRITE === "true"
}

export type EnvEntry = {
  id: string
  key: string
  value: string
  enabled: boolean
  comment: string
  sensitive: boolean
  source: "env_file" | "runtime"
}

const ENV_KEY_PATTERN = /^[A-Z_][A-Z0-9_]*$/i
const SENSITIVE_KEY_PATTERN = /SECRET|PASSWORD|PASS|TOKEN|KEY|DATABASE_URL|CERT|PRIVATE|WEBHOOK/i
const PLACEHOLDER_PATTERN = /your-|replace-with|example|changeme|dev-secret|XXXX/i

const KNOWN_APP_ENV_PREFIXES = [
  "NODE_ENV",
  "PORT",
  "APP_URL",
  "NEXT_PUBLIC_",
  "COOKIE_DOMAIN",
  "DB_",
  "DATABASE_URL",
  "GOOGLE_",
  "META_",
  "INSTAGRAM_",
  "TURNSTILE_",
  "SMTP",
  "OWNER_EMAIL_VERIFICATION",
  "SUPPORT_",
  "TERMS_VERSION",
  "PRIVACY_VERSION",
  "SESSION_SECRET",
  "ENCRYPTION_KEY",
  "INITIAL_SETUP_TOKEN",
  "CRON_SECRET",
  "STORAGE_DIR",
  "S3_",
  "OWNER_NAME",
  "SUPER_ADMIN_",
  "UPI_",
  "COMPANY_",
  "GST",
  "HSN_CODE",
  "RAZORPAY_",
  "CASHFREE_",
  "TRUST_PROXY_HEADERS",
  "SAML_",
  "SCIM_",
  "DOMAIN_MONITOR_",
  "RETENTION_",
  "CAMPAIGN_WORKER",
]

function isKnownAppEnvKey(key: string): boolean {
  return KNOWN_APP_ENV_PREFIXES.some(prefix => key === prefix || key.startsWith(prefix))
}

function unquoteEnvValue(raw: string): string {
  const trimmed = raw.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function formatEnvValue(value: string): string {
  if (!value) return ""
  if (/[\s#"'$`]/.test(value)) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
  }
  return value
}

export function resolveEnvFilePath(): string {
  // Use the explicit profile selector; keep NODE_ENV as a fallback when a
  // hosting provider invokes server.js directly.
  const isProduction = process.env.APP_ENV === "production" || (!process.env.APP_ENV && process.env.NODE_ENV === "production")
  const candidates = isProduction
    ? [".env.live", ".env.production.local", ".env.production", ".env.local", ".env"]
    : [".env.development.local", ".env.local", ".env"]
  for (const name of candidates) {
    const candidate = path.join(process.cwd(), name)
    if (fs.existsSync(candidate)) return candidate
  }
  return path.join(process.cwd(), ".env")
}

export function isRealValue(value: string | undefined): boolean {
  const cleaned = (value || "").trim().replace(/^["']|["']$/g, "")
  return Boolean(cleaned && !PLACEHOLDER_PATTERN.test(cleaned))
}

export function loadEnvEntries(): { filePath: string; fileExists: boolean; entries: EnvEntry[] } {
  const filePath = resolveEnvFilePath()
  const fileExists = fs.existsSync(filePath)
  const rawContent = fileExists ? fs.readFileSync(filePath, "utf8") : ""
  const lines = rawContent ? rawContent.split(/\r?\n/) : []

  const entries: EnvEntry[] = []
  const seenKeys = new Set<string>()
  let pendingComment = ""

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      pendingComment = ""
      continue
    }

    // Detect commented-out disabled KEY=VALUE line (e.g. "# SMTP_HOST=smtp.gmail.com")
    if (trimmed.startsWith("#")) {
      const withoutHash = trimmed.replace(/^#+\s*/, "")
      const eqIndex = withoutHash.indexOf("=")
      if (eqIndex > 0) {
        const candidateKey = withoutHash.slice(0, eqIndex).trim()
        const candidateVal = withoutHash.slice(eqIndex + 1)
        if (ENV_KEY_PATTERN.test(candidateKey) && isKnownAppEnvKey(candidateKey)) {
          seenKeys.add(candidateKey)
          entries.push({
            id: `file_${i}_${candidateKey}`,
            key: candidateKey,
            value: unquoteEnvValue(candidateVal),
            enabled: false,
            comment: pendingComment,
            sensitive: SENSITIVE_KEY_PATTERN.test(candidateKey),
            source: "env_file",
          })
          pendingComment = ""
          continue
        }
      }
      pendingComment = pendingComment ? `${pendingComment}\n${trimmed}` : trimmed
      continue
    }

    const eqIndex = trimmed.indexOf("=")
    if (eqIndex > 0) {
      const key = trimmed.slice(0, eqIndex).trim()
      const rawVal = trimmed.slice(eqIndex + 1)
      if (ENV_KEY_PATTERN.test(key)) {
        seenKeys.add(key)
        entries.push({
          id: `file_${i}_${key}`,
          key,
          value: unquoteEnvValue(rawVal),
          enabled: true,
          comment: pendingComment,
          sensitive: SENSITIVE_KEY_PATTERN.test(key),
          source: "env_file",
        })
        pendingComment = ""
        continue
      }
    }
    pendingComment = ""
  }

  // Merge active GoDaddy / platform runtime variables not present in .env file yet
  for (const key of Object.keys(process.env).sort()) {
    if (!seenKeys.has(key) && isKnownAppEnvKey(key)) {
      entries.push({
        id: `runtime_${key}`,
        key,
        value: process.env[key] || "",
        enabled: true,
        comment: "",
        sensitive: SENSITIVE_KEY_PATTERN.test(key),
        source: "runtime",
      })
    }
  }

  return { filePath, fileExists, entries }
}

export function serializeEnvEntries(entries: Array<{ key: string; value: string; enabled: boolean; comment?: string }>): string {
  const lines: string[] = ["# ZKWAConnect Production Environment"]
  const written = new Set<string>()
  for (const item of entries) {
    const cleanKey = item.key.trim()
    if (!ENV_KEY_PATTERN.test(cleanKey) || written.has(cleanKey)) continue
    written.add(cleanKey)
    if (item.comment) {
      for (const commentLine of item.comment.split(/\r?\n/)) {
        if (commentLine.trim()) lines.push(commentLine.startsWith("#") ? commentLine : `# ${commentLine}`)
      }
    }
    const serialized = `${cleanKey}=${formatEnvValue(item.value)}`
    lines.push(item.enabled ? serialized : `# ${serialized}`)
  }
  return `${lines.join("\n")}\n`
}

export function saveEnvEntries(entries: Array<{ key: string; value: string; enabled: boolean; comment?: string }>): { filePath: string; count: number } {
  const filePath = resolveEnvFilePath()
  if (fs.existsSync(filePath)) {
    const previous = fs.readFileSync(filePath, "utf8")
    fs.writeFileSync(path.join(path.dirname(filePath), ".env.backup"), previous, { mode: 0o600 })
  }
  const content = serializeEnvEntries(entries)
  fs.writeFileSync(filePath, content, { mode: 0o600 })

  // Update current Node process env immediately so checks reflect edits without waiting
  for (const item of entries) {
    const cleanKey = item.key.trim()
    if (!ENV_KEY_PATTERN.test(cleanKey)) continue
    if (item.enabled) {
      process.env[cleanKey] = item.value
    } else {
      delete process.env[cleanKey]
    }
  }
  return { filePath, count: entries.length }
}
