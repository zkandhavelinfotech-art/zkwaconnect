export type CampaignApprovalAction = "pause" | "resume" | "update" | "delete"
export type CampaignApproval = {
  id: string; partnerId: string; clientId: string; platform: "META" | "GOOGLE"; accountId: string; campaignId: string
  action: CampaignApprovalAction; changes: Record<string, unknown>; requestedBy: string; requestedAt: string
  status: "PENDING" | "APPROVED" | "REJECTED" | "CONSUMED"; decidedBy?: string; decidedAt?: string; consumedAt?: string
}

export function approvalMatchesAction(approval: CampaignApproval | null | undefined, input: {
  partnerId: string; clientId: string; platform: string; accountId: string; campaignId: string; action: string; changes: Record<string, unknown>
}) {
  if (!approval || approval.status !== "APPROVED") return false
  if (approval.partnerId !== input.partnerId || approval.clientId !== input.clientId || approval.platform !== input.platform
    || approval.accountId !== input.accountId || approval.campaignId !== input.campaignId || approval.action !== input.action) return false
  return JSON.stringify(approval.changes) === JSON.stringify(input.changes)
}

export function scopedApprovalQueue(items: CampaignApproval[], partnerId: string, clientIds: string[] | null) {
  const freshAfter = Date.now() - 24 * 60 * 60_000
  return items.filter(item => item.partnerId === partnerId && (!clientIds || clientIds.includes(item.clientId))
    && (item.status === "CONSUMED" || Date.parse(item.requestedAt) >= freshAfter))
}
