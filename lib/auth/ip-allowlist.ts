// IPv4 allowlist enforcement is deliberately opt-in.  A proxy header is only
// trusted when the operator explicitly enables TRUST_PROXY_HEADERS.
export type IpAllowlist = { enabled: boolean; entries: string[] }

export function clientIp(headers: Headers) {
  if (process.env.TRUST_PROXY_HEADERS !== "true") return null
  return (headers.get("x-forwarded-for") || headers.get("x-real-ip") || "").split(",")[0].trim()
}

function asNumber(value: string) {
  const pieces = value.split(".").map(Number)
  return pieces.length === 4 && pieces.every(piece => Number.isInteger(piece) && piece >= 0 && piece <= 255)
    ? pieces.reduce((total, piece) => (total << 8) + piece, 0) >>> 0 : null
}

export function validAllowlistEntry(value: string) {
  const [address, rawBits] = value.trim().split("/")
  const bits = rawBits === undefined ? 32 : Number(rawBits)
  return asNumber(address) !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32
}

export function allowsIp(entries: string[], ip: string | null) {
  const target = ip ? asNumber(ip) : null
  if (target === null) return false
  return entries.some(entry => {
    const [address, rawBits] = entry.trim().split("/")
    const base = asNumber(address), bits = rawBits === undefined ? 32 : Number(rawBits)
    if (base === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
    return (target & mask) === (base & mask)
  })
}
