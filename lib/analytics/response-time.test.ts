import test from "node:test"
import assert from "node:assert/strict"
import { calculateFirstHumanResponses } from "@/lib/analytics/response-time"

const at = (seconds: number) => new Date(seconds * 1000)
const message = (conversationId: string, direction: string, seconds: number, senderUserId: string | null = null) => ({ conversationId, direction, createdAt: at(seconds), senderUserId })

test("consecutive inbound messages and automated replies form one human-response sample", () => {
  const result = calculateFirstHumanResponses([
    message("c1", "INBOUND", 0),
    message("c1", "INBOUND", 12),
    message("c1", "OUTBOUND", 20), // Automated reply; not an agent response.
    message("c1", "INBOUND", 30),
    message("c1", "OUTBOUND", 90, "agent-a"),
  ])
  assert.deepEqual(result.allSeconds, [90])
  assert.deepEqual(result.byAgent.get("agent-a"), [90])
})

test("a later customer turn is measured from its own first inbound message", () => {
  const result = calculateFirstHumanResponses([
    message("c1", "INBOUND", 0),
    message("c1", "OUTBOUND", 45, "agent-a"),
    message("c1", "INBOUND", 100),
    message("c1", "INBOUND", 110),
    message("c1", "OUTBOUND", 160, "agent-b"),
  ])
  assert.deepEqual(result.allSeconds, [45, 60])
  assert.deepEqual(result.byAgent.get("agent-b"), [60])
})

test("unanswered customer turns do not produce a fabricated response time", () => {
  const result = calculateFirstHumanResponses([message("c1", "INBOUND", 0), message("c1", "OUTBOUND", 30)])
  assert.deepEqual(result.allSeconds, [])
  assert.equal(result.byAgent.size, 0)
})
