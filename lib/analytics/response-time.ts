export type ResponseMessage = { conversationId: string; direction: string; senderUserId: string | null; createdAt: Date }

/** Measure one first human response per unanswered customer turn, not one sample per inbound bubble. */
export function calculateFirstHumanResponses(messages: ResponseMessage[]) {
  const conversations = new Map<string, ResponseMessage[]>()
  for (const message of messages) {
    const rows = conversations.get(message.conversationId) || []
    rows.push(message)
    conversations.set(message.conversationId, rows)
  }
  const allSeconds: number[] = []
  const byAgent = new Map<string, number[]>()
  for (const turns of conversations.values()) {
    turns.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    let firstUnansweredInbound: Date | null = null
    for (const message of turns) {
      if (message.direction === "INBOUND") {
        if (firstUnansweredInbound === null) firstUnansweredInbound = message.createdAt
        continue
      }
      if (message.direction !== "OUTBOUND" || !message.senderUserId || firstUnansweredInbound === null) continue
      const seconds = Math.max(0, (message.createdAt.getTime() - firstUnansweredInbound.getTime()) / 1000)
      allSeconds.push(seconds)
      const samples = byAgent.get(message.senderUserId) || []
      samples.push(seconds)
      byAgent.set(message.senderUserId, samples)
      firstUnansweredInbound = null
    }
  }
  return { allSeconds, byAgent }
}
