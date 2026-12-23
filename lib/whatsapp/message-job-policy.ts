import { classifyFailure, RETRY_DELAYS_MS } from "@/lib/campaigns/errors"

export function messageJobFailure(error: unknown, attempt: number, maxAttempts = RETRY_DELAYS_MS.length + 1) {
  const failure = classifyFailure(error)
  const retryable = failure.kind === "retry" && attempt < maxAttempts
  const delayMs = retryable ? RETRY_DELAYS_MS[Math.min(Math.max(attempt - 1, 0), RETRY_DELAYS_MS.length - 1)] : null
  return { failure, retryable, delayMs }
}
