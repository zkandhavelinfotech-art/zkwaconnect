"use client"
import { useEffect, useState } from "react"
import { OnboardingShell, Notice, primaryButton } from "@/components/onboarding/OnboardingShell"
import { MetaConnectStep, useSetupStatus } from "@/components/onboarding/steps/MetaConnectStep"
import { WabaStep } from "@/components/onboarding/steps/WabaStep"
import { PhoneStep } from "@/components/onboarding/steps/PhoneStep"
import ZeroDowntimeMigrationWizard from "@/components/whatsapp/ZeroDowntimeMigrationWizard"

type StepId = "meta" | "waba" | "phone" | "done"

// Register → Connect Meta → WhatsApp account → Phone number → Live, all on one page.
export default function SetupWizardPage() {
  const { status, loading, error, reload } = useSetupStatus()
  const [open, setOpen] = useState<StepId | null>(null)

  const done = {
    meta: Boolean(status?.metaConnected),
    waba: Boolean(status?.metaConnected && status.wabaCreated),
    phone: Boolean(status?.metaConnected && status.wabaCreated && status.phoneVerified),
  }
  const current: StepId = !done.meta ? "meta" : !done.waba ? "waba" : !done.phone ? "phone" : "done"
  const active = open ?? current
  const intent = status?.onboardingRequest.wabaIntent || "CREATE_OR_SELECT"
  const launchChecks = status?.goLive
  const webhookRecent = Boolean(launchChecks?.lastWebhookEvent && Date.now() - new Date(launchChecks.lastWebhookEvent.receivedAt).getTime() < 24 * 60 * 60 * 1000)
  const testDelivered = launchChecks?.testMessage?.status === "DELIVERED" || launchChecks?.testMessage?.status === "READ"
  const launchReady = Boolean(current === "done" && launchChecks?.approvedTemplateCount && launchChecks.webhookSubscribed && webhookRecent && testDelivered)
  useEffect(() => { setOpen(null) }, [current])

  async function advance() { await reload(); setOpen(null); window.scrollTo({ top: 0, behavior: "smooth" }) }

  const steps: { id: StepId; title: string; summary: string | null; locked: boolean }[] = [
    { id: "meta", title: "Connect Meta Business Manager", locked: false,
      summary: done.meta ? `Connected as ${status?.meta?.name || "your Facebook account"}` : null },
    { id: "waba", title: intent === "MIGRATE" ? "Migrate WhatsApp Business Account" : "Choose WhatsApp Business Account", locked: !done.meta,
      summary: done.waba && status?.waba ? `${status.waba.name} · WABA ${status.waba.wabaId}` : null },
    { id: "phone", title: "Register phone number", locked: !done.waba,
      summary: done.phone && status?.phone ? `${status.phone.phoneNumber} · active` : null },
  ]

  return (
    <OnboardingShell step={{ meta: 0, waba: 1, phone: 2, done: 3 }[current]}
      title={current === "done" ? (launchReady ? "Your WhatsApp Business API is live" : "Finish your WhatsApp launch checks") : "Set up your WhatsApp Business API"}
      description="Every step on one page. Connect your Meta Business Manager, pick the WhatsApp account and register your number — you can change any step later."
      badges={["Official Meta login", "Embedded Signup or existing accounts", "About 5 minutes"]}>
      {error && <Notice>{error}</Notice>}
      {loading || !status ? <p style={{ fontSize: 13, color: "#64748b" }}>Loading your setup…</p> : <div style={{ display: "grid", gap: 12 }}>
        <StepRow number={1} title="Register your business" state="done"
          summary={<>Signed in as <strong>{status.account.name}</strong> ({status.account.email}) · Workspace <strong>{status.account.workspace}</strong>
            {" · "}<a href="/api/auth/logout?next=/login" style={{ color: "#075E54", fontWeight: 700 }}>Not you?</a></>} />

        {intent === "MIGRATE" && <Notice tone="warning"><strong>Migration request:</strong> Move {status.onboardingRequest.migrationPhone || "your WhatsApp number"} from {status.onboardingRequest.currentProvider || "the current provider"} to ZKWAConnect. Connect the Meta owner account first, then run the migration checks below.</Notice>}
        {!done.phone && <Notice tone="warning"><strong>Number ownership check:</strong> Never delete the WhatsApp account just because a number is already registered. Existing WABA/provider numbers use migration or partner access; WhatsApp Business App numbers may use Coexistence; only a new/released number proceeds to Cloud API registration.</Notice>}
        {intent === "ISSUE_HELP" && <Notice tone="warning"><strong>Support request received:</strong> {status.onboardingRequest.issueType || "WABA issue"}. A high-priority ticket was created for the ZKWAConnect team. Initial review target: one business day. You may still connect Meta below so support can diagnose the account faster.</Notice>}

        {done.meta && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "9px 14px", fontSize: 12 }}>
            <span style={{ color: "#166534" }}>
              🟢 <strong>Meta Connected:</strong> Cloud API gateway routing and diagnostics are available.
            </span>
            <a href="/app/settings/gateway" target="_blank" rel="noreferrer" style={{ color: "#075e54", fontWeight: 800, textDecoration: "none" }}>
              Open WhatsApp Gateway Settings ↗
            </a>
          </div>
        )}

        {steps.map((step, index) => {
          const isDone = done[step.id as keyof typeof done]
          const isOpen = active === step.id && !step.locked
          return <StepRow key={step.id} number={index + 2} title={step.title}
            state={isDone ? "done" : step.locked ? "locked" : "current"}
            summary={step.summary} expanded={isOpen}
            onToggle={step.locked ? undefined : () => setOpen(isOpen ? (isDone ? current : null) : step.id)}>
            {isOpen && step.id === "meta" && <MetaConnectStep status={status} reload={reload} returnTo="/onboarding" showAccount={false}
              onDone={() => advance()} />}
            {isOpen && step.id === "waba" && (intent === "MIGRATE"
              ? <ZeroDowntimeMigrationWizard
                  initialClientName={status.onboardingRequest.businessName}
                  initialPhone={status.onboardingRequest.migrationPhone || status.onboardingRequest.businessPhone || ""}
                  initialProvider={status.onboardingRequest.currentProvider || ""}
                  initialWabaId={status.onboardingRequest.existingWabaId || ""}
                  initialCountryCode={({ IN: "91", AE: "971", US: "1", GB: "44", SG: "65" } as Record<string, string>)[status.onboardingRequest.businessCountry] || ""}
                  onMigrationSuccess={() => advance()} />
              : <WabaStep onDone={() => advance()} />)}
            {isOpen && step.id === "phone" && <PhoneStep onDone={() => advance()} />}
          </StepRow>
        })}

        <StepRow number={5} title="Go live" state={current === "done" ? "current" : "locked"} expanded={current === "done"}
          summary={current === "done" ? (launchReady ? "Launch checks passed: template, webhook and delivered test message" : "Number connected · complete the evidence checks below") : "Unlocks when your number is registered"}>
          {current === "done" && <div>
            {launchReady
              ? <Notice tone="success">Meta accepted your connection, an approved template is available, the WABA is subscribed to this app, and your test message received a delivery receipt.</Notice>
              : <Notice tone="warning">Your Meta account, WhatsApp Business Account and phone number are connected. Finish the checks below before treating the workspace as live. A connected number alone does not prove webhook delivery.</Notice>}
            <div style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, marginBottom: 16, display: "grid", gap: 11 }}>
              <LaunchCheck ok={Boolean(launchChecks?.approvedTemplateCount)} title="Sync an approved message template"
                detail={launchChecks?.approvedTemplateCount ? `${launchChecks.approvedTemplateCount} approved template${launchChecks.approvedTemplateCount === 1 ? "" : "s"} found.` : "No approved templates found for the connected WABA."} href="/app/templates" action="Open templates" />
              <LaunchCheck ok={Boolean(launchChecks?.webhookSubscribed)} title="Subscribe this Meta app to the WABA"
                detail={launchChecks?.webhookSubscribed ? `Meta lists ${launchChecks.webhookAppName || "this app"} as subscribed.` : "Meta does not currently list this app as subscribed to the WABA."} href="/app/meta-account" action="Review connection" />
              <LaunchCheck ok={webhookRecent} title="Confirm inbound webhook delivery"
                detail={launchChecks?.lastWebhookEvent ? `${launchChecks.lastWebhookEvent.eventType} · received ${new Date(launchChecks.lastWebhookEvent.receivedAt).toLocaleString()}${webhookRecent ? "" : " · older than 24 hours"}` : "No inbound message webhook has been processed for this WABA. Reply to your test message and confirm it appears in the inbox."} href="/app/inbox" action="Open inbox" />
              <LaunchCheck ok={testDelivered} title="Send a test and confirm delivery"
                detail={launchChecks?.testMessage ? `Latest setup test: ${launchChecks.testMessage.status}${launchChecks.testMessage.deliveredAt ? ` · delivered ${new Date(launchChecks.testMessage.deliveredAt).toLocaleString()}` : " · waiting for a delivery receipt"}` : "No recorded setup test message."} href="/app/settings?whatsappTest=1" action="Send test message" />
              {!testDelivered && <p style={{ margin: 0, fontSize: 11, color: "#64748b" }}>Send only to a number you control or a recipient who has agreed to receive your test. A Meta API acceptance is not a delivery receipt.</p>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))", gap: 10, marginBottom: 16 }}>
              {[["/app/meta-account", "🔗", "Review your Meta account", "IDs, token status and permissions"],
                ["/app/templates", "📋", "Pick a message template", "Choose from the library and submit to Meta"],
                ["/app/automation", "⚡", "Build a chatbot", "Menus, questions and handoff"],
                ["/app/contacts", "👥", "Import contacts", "Upload a CSV and tag your audience"]].map(([href, icon, title, body]) =>
                <a key={href} href={href} style={{ display: "flex", gap: 10, textDecoration: "none", color: "#0f172a", padding: 12, border: "1px solid #e2e8f0", borderRadius: 10 }}>
                  <span style={{ fontSize: 20 }}>{icon}</span>
                  <span><span style={{ display: "block", fontSize: 13, fontWeight: 700 }}>{title}</span><span style={{ display: "block", fontSize: 12, color: "#64748b" }}>{body}</span></span>
                </a>)}
            </div>
            <a href="/app/dashboard" style={primaryButton}>Open dashboard →</a>
          </div>}
        </StepRow>
      </div>}
    </OnboardingShell>
  )
}

function LaunchCheck({ ok, title, detail, href, action }: { ok: boolean; title: string; detail: string; href: string; action: string }) {
  return <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
    <span aria-label={ok ? "Complete" : "Incomplete"} style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", flexShrink: 0, color: ok ? "#166534" : "#92400e", background: ok ? "#dcfce7" : "#fef3c7", fontWeight: 900 }}>{ok ? "✓" : "!"}</span>
    <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12, fontWeight: 750, color: "#0f172a" }}>{title}</div><div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{detail}</div></div>
    {!ok && <a href={href} style={{ fontSize: 11, color: "#075E54", fontWeight: 750, whiteSpace: "nowrap" }}>{action} →</a>}
  </div>
}

function StepRow({ number, title, state, summary, expanded = false, onToggle, children }: {
  number: number; title: string; state: "done" | "current" | "locked"; summary?: React.ReactNode
  expanded?: boolean; onToggle?: () => void; children?: React.ReactNode
}) {
  const colors = state === "done" ? { bg: "#25D366", fg: "#fff" } : state === "current" ? { bg: "#075E54", fg: "#fff" } : { bg: "#e2e8f0", fg: "#94a3b8" }
  return <div style={{ border: `1.5px solid ${expanded ? "#075E54" : "#e2e8f0"}`, borderRadius: 12, background: "#fff", opacity: state === "locked" ? .7 : 1 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px" }}>
      <span style={{ width: 30, height: 30, borderRadius: "50%", background: colors.bg, color: colors.fg, display: "grid", placeItems: "center",
        fontWeight: 800, fontSize: 13, flexShrink: 0 }}>{state === "done" ? "✓" : state === "locked" ? "🔒" : number}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "Sora,sans-serif", fontSize: 14, fontWeight: 700, color: state === "locked" ? "#94a3b8" : "#0f172a" }}>{title}</div>
        {summary && <div style={{ fontSize: 12, color: state === "done" ? "#15803d" : "#64748b", marginTop: 2, overflowWrap: "anywhere" }}>{summary}</div>}
      </div>
      {onToggle && state === "done" && <button type="button" onClick={onToggle} style={{ border: "1px solid #e2e8f0", background: "#fff", borderRadius: 8,
        padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer", color: "#075E54" }}>{expanded ? "Close" : "Change"}</button>}
    </div>
    {expanded && children && <div style={{ padding: "4px 18px 20px", borderTop: "1px solid #f1f5f9" }}><div style={{ paddingTop: 14 }}>{children}</div></div>}
  </div>
}
