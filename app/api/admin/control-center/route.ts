import { NextResponse } from "next/server"
import { assertAdminSession } from "@/lib/auth/admin"
import { prisma } from "@/lib/db/prisma"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// One truthful, tenant-safe operational view for the product owner. It reports
// live database state; it deliberately does not invent delivery, revenue or
// Meta-approval signals that were not received from their systems.
export async function GET() {
  try {
    await assertAdminSession()
    const now = new Date()
    const sevenDays = new Date(now.getTime() + 7 * 86_400_000)
    const [
      pendingPayments, pastDue, expiringTrials, incompleteOnboarding, disconnectedWabas,
      failedWebhooks, retryingWebhooks, staleMetaConnections, openTickets, deletionRequests,
      partnersAwaitingApproval, customDomainsPending, activeApiKeys, expiringApiKeys,
    ] = await Promise.all([
      prisma.payment.count({ where: { status: "PENDING" } }),
      prisma.subscription.count({ where: { status: "PAST_DUE" } }),
      prisma.subscription.count({ where: { status: "TRIAL", trialEndsAt: { lte: sevenDays, gte: now } } }),
      prisma.onboarding.count({ where: { status: { not: "COMPLETED" } } }),
      prisma.waba.count({ where: { status: { not: "CONNECTED" } } }),
      prisma.webhookDelivery.count({ where: { status: "FAILED" } }),
      prisma.webhookDelivery.count({ where: { status: { in: ["PENDING", "SENDING"] }, nextAttemptAt: { lte: now } } }),
      prisma.metaConnection.count({ where: { OR: [{ status: { not: "CONNECTED" } }, { tokenExpiresAt: { lte: sevenDays } }] } }),
      prisma.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS"] } } }),
      prisma.dataDeletionRequest.count({ where: { status: { in: ["RECEIVED", "IN_PROGRESS"] } } }),
      prisma.partner.count({ where: { status: "PENDING" } }),
      prisma.partner.count({ where: { customDomain: { not: null }, domainVerifiedAt: null } }),
      prisma.apiKey.count({ where: { revokedAt: null } }),
      prisma.apiKey.count({ where: { revokedAt: null, expiresAt: { lte: sevenDays, gte: now } } }),
    ])
    const items = [
      { id: "payments", severity: pendingPayments ? "urgent" : "good", label: "Payment review", count: pendingPayments, detail: pendingPayments ? "Customer payments require finance approval." : "No payments awaiting manual review.", href: "/admin/dashboard?tab=payments" },
      { id: "billing", severity: pastDue ? "urgent" : "good", label: "Billing recovery", count: pastDue, detail: pastDue ? "Subscriptions are past due; start dunning or contact the owner." : "No past-due subscriptions.", href: "/admin/dashboard?tab=profit" },
      { id: "onboarding", severity: incompleteOnboarding ? "attention" : "good", label: "Customer onboarding", count: incompleteOnboarding, detail: incompleteOnboarding ? "Workspaces have not completed WABA/phone activation." : "All tracked onboarding records are complete.", href: "/admin/onboarding" },
      { id: "meta", severity: staleMetaConnections || disconnectedWabas ? "attention" : "good", label: "Meta asset health", count: staleMetaConnections + disconnectedWabas, detail: staleMetaConnections ? "Reconnect or renew expiring Meta access before sending is impacted." : disconnectedWabas ? "Some WABAs are not connected." : "No stale Meta connections detected.", href: "/admin/dashboard?tab=meta" },
      { id: "webhooks", severity: failedWebhooks ? "urgent" : retryingWebhooks ? "attention" : "good", label: "Outbound webhooks", count: failedWebhooks + retryingWebhooks, detail: failedWebhooks ? "Failed deliveries require endpoint/customer review." : retryingWebhooks ? "Deliveries are queued for retry." : "No failed or overdue webhook deliveries.", href: "/app/developers" },
      { id: "support", severity: openTickets ? "attention" : "good", label: "Support & privacy", count: openTickets + deletionRequests, detail: deletionRequests ? `${deletionRequests} data-deletion request(s) require controlled handling.` : openTickets ? "Onboarding tickets need an owner." : "No open onboarding/privacy queue.", href: "/admin/onboarding" },
      { id: "partners", severity: partnersAwaitingApproval || customDomainsPending ? "attention" : "good", label: "Partners & domains", count: partnersAwaitingApproval + customDomainsPending, detail: partnersAwaitingApproval ? "Partner applications require approval." : customDomainsPending ? "Custom domains await DNS verification." : "No partner or domain actions pending.", href: "/admin/partners" },
      { id: "api", severity: expiringApiKeys ? "attention" : "good", label: "Developer access", count: expiringApiKeys, detail: expiringApiKeys ? "API keys expire within seven days; notify the tenant." : `${activeApiKeys} active API key(s), none expiring within seven days.`, href: "/app/developers" },
    ]
    return NextResponse.json({ checkedAt: now.toISOString(), items, totals: { urgent: items.filter(item => item.severity === "urgent").reduce((sum, item) => sum + item.count, 0), attention: items.filter(item => item.severity === "attention").reduce((sum, item) => sum + item.count, 0), openTickets, deletionRequests, expiringTrials } })
  } catch (error) {
    console.error("[admin control center]", error)
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load control-center data." }, { status: (error as { status?: number })?.status || 500 })
  }
}
