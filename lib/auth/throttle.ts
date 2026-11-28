import { headers } from "next/headers"
import { prisma } from "@/lib/db/prisma"

// Brute-force protection for sign-in, password reset and 2FA. Failures are counted per key in the database
// (so it works across server instances); too many within the window locks the key for a while.

export class ThrottleError extends Error {
  readonly status = 429
  constructor(readonly retryAfterSeconds: number) {
    super(`Too many attempts. Try again in ${retryAfterSeconds >= 120 ? `${Math.ceil(retryAfterSeconds / 60)} minutes` : `${retryAfterSeconds} seconds`}.`)
    this.name = "ThrottleError"
  }
}

export type Limit = { key: string; max: number; windowMinutes: number; lockMinutes: number }

export const LIMITS = {
  loginAccount: (email: string): Limit => ({ key: `login:${email.toLowerCase()}`, max: 5, windowMinutes: 15, lockMinutes: 15 }),
  loginIp: (ip: string): Limit => ({ key: `login-ip:${ip}`, max: 30, windowMinutes: 15, lockMinutes: 30 }),
  resetAccount: (email: string): Limit => ({ key: `reset:${email.toLowerCase()}`, max: 3, windowMinutes: 60, lockMinutes: 60 }),
  resetIp: (ip: string): Limit => ({ key: `reset-ip:${ip}`, max: 10, windowMinutes: 60, lockMinutes: 60 }),
  twoFactor: (userId: string): Limit => ({ key: `2fa:${userId}`, max: 5, windowMinutes: 15, lockMinutes: 15 }),
  signupEmail: (email: string): Limit => ({ key: `signup:${email.toLowerCase()}`, max: 3, windowMinutes: 60, lockMinutes: 60 }),
  signupIp: (ip: string): Limit => ({ key: `signup-ip:${ip}`, max: 10, windowMinutes: 60, lockMinutes: 60 }),
}

export async function clientIp() {
  const list = await headers()
  return (list.get("x-forwarded-for")?.split(",")[0] || list.get("x-real-ip") || "unknown").trim().slice(0, 64)
}

// Throws while any of the keys is locked.
export async function assertNotLocked(...limits: Limit[]) {
  const rows = await prisma.authThrottle.findMany({ where: { key: { in: limits.map(limit => limit.key) }, lockedUntil: { gt: new Date() } } })
  if (rows.length) throw new ThrottleError(Math.ceil((Math.max(...rows.map(row => row.lockedUntil!.getTime())) - Date.now()) / 1000))
}

// Counts one failure (or one request, for rate limits); locks the key once it reaches the limit within the window.
export async function recordFailure(...limits: Limit[]) {
  for (const limit of limits) {
    const now = new Date()
    const row = await prisma.authThrottle.findUnique({ where: { key: limit.key } })
    const expired = !row || row.windowStart < new Date(now.getTime() - limit.windowMinutes * 60_000)
    const failures = expired ? 1 : row.failures + 1
    const lockedUntil = failures >= limit.max ? new Date(now.getTime() + limit.lockMinutes * 60_000) : (expired ? null : row?.lockedUntil || null)
    await prisma.authThrottle.upsert({
      where: { key: limit.key },
      create: { key: limit.key, failures, windowStart: now, lockedUntil },
      update: { failures, windowStart: expired ? now : row!.windowStart, lockedUntil },
    })
  }
}

export async function clearThrottle(...limits: Limit[]) {
  await prisma.authThrottle.deleteMany({ where: { key: { in: limits.map(limit => limit.key) } } })
}
