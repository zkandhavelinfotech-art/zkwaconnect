export async function verifyTurnstile(token: string | undefined, ip?: string) {
  const rawSecret = (process.env.TURNSTILE_SECRET_KEY || "").trim().replace(/^["']|["']$/g, "")
  const secret = rawSecret && !/^your[-_]/i.test(rawSecret) ? rawSecret : ""
  if (!secret) {
    if (process.env.NODE_ENV === "production") throw new Error("Registration protection is not configured.")
    return
  }
  if (!token) throw new Error("Complete the anti-bot verification.")
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret, response: token, ...(ip && ip !== "unknown" ? { remoteip: ip } : {}) }),
  })
  const result = await response.json() as { success?: boolean }
  if (!result.success) throw new Error("Anti-bot verification failed. Refresh the page and try again.")
}
