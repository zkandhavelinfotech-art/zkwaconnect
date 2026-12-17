export type CampaignApproval = { adAccountId?: unknown; approvedAt?: unknown; approvedBy?: unknown; note?: unknown }

export function approvalMatchesAccount(approval: CampaignApproval | null | undefined, adAccountId: string): boolean {
  return approval?.adAccountId === adAccountId && typeof approval.approvedAt === "string" && Boolean(approval.approvedAt)
}
