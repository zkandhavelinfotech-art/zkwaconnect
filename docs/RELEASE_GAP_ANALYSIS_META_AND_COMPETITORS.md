# ZKWAConnect release gap analysis

Audit date: 2026-11-28
Release inspected: package `5.2.0`, branch `feature/waba-onboarding-management`

## Executive decision

ZKWAConnect has a broad WhatsApp SaaS foundation, but it is **not truthful to label the current release “100% production complete” yet**. Core WhatsApp onboarding, messaging, templates, campaigns, team inbox, automation, commerce, payments, calls, Instagram inbox, CTWA ads and APIs exist. The release still needs Meta production approval/configuration and the P0/P1 items below before an unrestricted public launch.

This audit also found customer-specific/demo fallbacks in generic APIs. The runtime fallbacks that could expose or invent another tenant's Page, ad account, phone, campaign, audience, catalog, pixel or ROAS data were removed or tenant-scoped in this change set.

## Capability matrix

| Business capability | ZKWAConnect status | Release finding / required work |
|---|---|---|
| Business-owner signup and business profile | Implemented | Email/password and Google paths exist; business details and onboarding choice exist. Production Google redirect and consent-screen configuration remain external. |
| Meta Embedded Signup / WABA create or select | Implemented, approval-gated | Requires a Live Meta app, valid configuration ID, Tech Provider access verification and Advanced Access. |
| WABA migration from another provider | Implemented with controls | Explicit authorization, PIN, tenant checks and status handling exist. Provider release, number eligibility and Meta ownership cannot be bypassed in code. |
| WhatsApp Cloud API messaging | Implemented | Production success depends on token scopes, WABA/phone assignment, payment method, templates and webhook subscription. |
| Multiple WABAs / numbers and routing | Implemented | Validate at scale with real workspaces and failure/load tests. |
| Templates, carousel and catalog messages | Implemented | Remove remaining customer-branded presets from the generic UI before white-label release. |
| Broadcast campaigns, segments and scheduling | Implemented | Segment APIs are now authenticated and tenant-scoped. Consent suppression and rate/quality regression tests remain required. |
| Shared team inbox | Implemented | WhatsApp and Instagram exist. Facebook Messenger is not implemented. Internal notes and linked cross-channel identity need completion for WATI-level parity. |
| Team members and ZKWA roles | Implemented | Owner/Admin/Manager/Agent roles exist. Meta Business Portfolio roles are different and must be displayed as external Meta assignments. |
| Business Portfolio inventory | Added in this release | Read-only live inventory now covers portfolios, people, system users, WABAs, Pages, ad accounts, catalogs and pixels. Assignment workflows still need full UI and audit/approval controls. |
| Meta people / system users / partners | Partial | Inspection exists. Safe create/invite/remove/task assignment lifecycle, two-person approval for high-risk changes and periodic reconciliation are missing. |
| Facebook Pages | Partial | Discovery and agency actions exist; mutations now require workspace Manager+. Page Messenger inbox/webhooks/send API are missing. |
| Instagram messaging | Partial | Page-linked Instagram DM inbox exists. OAuth previously omitted required Instagram permissions; progressive permission grant is now added. Instagram Login (Page-less) is not implemented. |
| Ad accounts and CTWA ads | Partial | Ad read/create flows exist. Tenant isolation is now based on explicit assignment or connected Business Portfolio—not names/hardcoded customers. Billing/funding and app-review gates remain external. |
| Catalog / orders / payments | Implemented, region/config-gated | Catalog, cart/order and payment workflows exist. Native WhatsApp Pay eligibility/configuration is Meta/region/gateway dependent. |
| WhatsApp Flows | Implemented | WABA ownership validation added. Upgrade/retest Data API security/version handling and add Flow migration/copy support. |
| WhatsApp Calling | Implemented, eligibility-gated | UI, storage and WebRTC handling exist; real-number eligibility and production call webhook testing required. |
| WhatsApp Business App coexistence | Not complete | Current migration wording/partner subscription is not the same as Meta's official Business App coexistence onboarding and history/contact sync. Implement the official Embedded Signup coexistence path. |
| WhatsApp Groups API | Missing | Meta advertises Groups API; no production group model, permissions, webhooks or UI were found. |
| Marketing Messages API | Missing | Cloud API campaigns exist, but Meta's separate optimized Marketing Messages API onboarding and controls are absent. |
| Facebook Messenger channel | Missing | Required for parity with WATI's omnichannel inbox. Add Page subscription, webhook ingestion, send/reply, policy-window handling and conversation channel support. |
| AI agent / knowledge base | Missing | Competitors advertise customer-facing AI agents and human handoff. Current deterministic flow builder is not an AI knowledge agent. |
| Native CRM/e-commerce connectors | Partial | Generic inbound hooks and Shopify/WooCommerce data models exist. Production-grade OAuth apps, sync cursors, retries, reconciliation and connector health screens are incomplete. |
| Analytics and closed-loop ROAS | Partial | Campaign analytics exist. Fabricated fallback results were removed. Only measured Meta and attributed order data may be shown. |
| Public API/webhooks | Implemented | Swagger and developer webhooks exist. Complete versioning, idempotency, rate-limit documentation and contract tests before GA. |
| Privacy/security/compliance | Partial | Encryption, tenant checks, deletion callback and audit facilities exist. Complete DPA/subprocessor/security review, retention enforcement, incident runbook and penetration test. |

## Competitor parity summary

WATI, Interakt and AiSensy market mature shared inbox, campaigns, no-code automation, commerce, Shopify/CRM integrations, CTWA acquisition and analytics. WATI additionally advertises an omnichannel inbox including Facebook Messenger, Instagram, WhatsApp Calling and Business App coexistence. Interakt advertises WhatsApp/Instagram shared inbox, forms, catalog/checkout/order management, payments, role permissioning, Shopify automations, public APIs and webhooks. AiSensy advertises AI agents, chatbot builder, forms, payments, multi-agent routing, CRM, CTWA ads, retargeting and broad integrations.

The provider named “wachimp” appears to mean **WhatChimp**. Publicly indexed material describes broadcasts, automated chat flows, contacts, chatbots and API/webhook/Zapier/Pabbly integrations. Confirm the exact vendor and plan before treating this as a contractual feature baseline.

## P0 — required before public production

1. Remove every remaining customer-specific preset/default from generic production pages and APIs, or move it into tenant-owned records/feature flags. Shared Homecare template examples now use neutral business placeholders. Customer-branded automation flow presets are served only to their assigned workspaces, including the master flow. Smeram catalog/carousel and native-flow actions are restricted by workspace slug; generic template placeholders are neutral. Continue auditing other shared UI defaults and any persisted demo/sample rows.
2. Complete Tech Provider access verification and App Review Advanced Access for each capability actually sold. WhatsApp, Instagram, Pages, Ads and Commerce must be submitted as separate, evidenced use cases.
3. Configure production Embedded Signup, exact OAuth redirect URIs, domains, privacy policy, data deletion, webhook verify token/callback, Live mode and required webhook fields.
4. Run real-asset end-to-end tests for: new WABA, existing WABA, provider migration, expired token, declined scope, unverified business, restricted WABA, payment missing, template rejected, quality downgrade and webhook replay.
5. Complete a tenant-isolation security test across every route that accepts organization, WABA, phone, Page, ad account, audience, pixel, catalog, flow, campaign, contact or conversation identifiers. The source review fixed campaign mutation scoping, platform-admin cross-workspace Meta access, workspace-less phone/WABA cleanup, and ZK-branded workflow targeting. The complete route inventory and cross-tenant adversarial regression evidence remain required; see [P0 tenant-isolation review](P0_TENANT_ISOLATION_REVIEW.md).
6. Replace special-client/RTA production actions with generic, explicitly selected assets and confirmation/audit controls. Tenant Meta settings no longer mount the retired RTA connector or legacy Production Upgrade and WhatsApp Gateway panels; their retired APIs return 410 and the dead components have been removed. The live Embedded Signup guide now uses the environment's configured Meta App ID and no longer gives an RTA callback example. Remove remaining tenant-specific placeholders from generic forms; Smeram and homecare templates/flows are intentionally scoped to those workspaces. Continue reviewing persisted sample rows and verify tenant isolation before GA.
7. Make release data truthful: never substitute sample metrics/assets when Meta is empty or unavailable; label cached data and its timestamp. Commerce catalog product reads now return live Meta results or a visible error; they no longer silently return an empty or unlabeled cache fallback. The closed-loop order drilldown now uses only recent, scheduled live Meta Insights rows (maximum age 36 hours), not the legacy campaign cache that can contain local drafts. Segment campaign selectors accept only numeric Meta IDs and label the remaining list as cached with its last-change time. Setup test sends are omitted from customer analytics, and seeded demonstration workspaces are marked in the admin tenant list and excluded from owner growth/health totals.
8. Add background reconciliation for token expiry, granted/declined permissions, asset removal, WABA subscription, phone quality/limits, Page/Instagram subscription and ad-account state. A daily cron reconciles saved Meta token expiry, checks live grants for up to 40 least-recently-validated purpose-specific connections per run, checks up to 30 WABAs for this app's webhook subscription and phone status/quality, checks up to 30 selected Meta Ads accounts for workspace access and active status, checks selected Facebook Pages for workspace/portfolio access and app subscription, and checks up to 30 connected Instagram accounts for identity and Instagram Login app subscription. It marks expired connections and removed phones for attention and notifies workspaces about missing subscriptions or inaccessible/inactive assets. The job stores a run summary, and Super Admin health shows its last recorded status; deployed schedule, alert delivery, and monitoring behavior still need verification.
9. Commerce payment links now use the current workspace's saved UPI/Razorpay accounts. The hard-coded sample UPI VPA and shared `MERCHANT_UPI_VPA` fallback were removed from customer payment-link flows; when no valid tenant payment account exists, the operation returns a setup error instead of routing money to another business.
10. Tenant WhatsApp setup now treats Embedded Signup as ready only when the Meta app-ID-scoped Live mode, Tech Provider, Advanced Access, and non-app-role OAuth attestations are all recorded. The onboarding button checks readiness before opening Facebook and reports the missing release gates instead of sending the customer to an inactive app.

## P1 — parity and operational completeness

1. Facebook Messenger as a first-class inbox channel.
2. Official WhatsApp Business App coexistence onboarding and sync.
3. WhatsApp Groups API, subject to Meta availability/approval.
4. AI knowledge agent with citations/guardrails, human handoff and evaluation.
5. Native Shopify, WooCommerce and key CRM OAuth connectors with retry/reconciliation.
6. Internal conversation notes, mentions, collision prevention and linked customer identity across WhatsApp/Instagram/Messenger.
7. Meta asset assignment center for people, system users and partners with least-privilege presets, preview, explicit confirmation and immutable audit events.
8. Permission-aware navigation: hide/disable a feature until its capability permission bundle and asset assignment are healthy.
9. Flow Data API current-version validation, endpoint encryption/signature tests and WABA-to-WABA Flow copy/migration.
10. Contract, webhook replay, load, billing, backup/restore and disaster-recovery tests with measurable SLOs.

## Permission and asset model

ZKWAConnect roles and Meta roles must remain separate:

| Layer | Roles/tasks |
|---|---|
| ZKWA workspace | Owner, Admin, Manager, Agent |
| Meta Business Portfolio | Admin or Employee |
| Ad account asset | Manage, Advertise, Analyze |
| Page asset | Manage, Create Content, Moderate, Advertise, Analyze (and supported messaging tasks) |
| WABA asset | Meta-supported WABA tasks/partner assignment |
| Instagram asset | Access is derived through the supported Instagram login/Page/ad-account model; do not invent an Instagram Business Manager role API. |

Machine automation should use a least-privileged system user assigned only to required assets. Human OAuth should be used for user-directed actions and onboarding. A system user does not automatically receive access to newly created ad accounts.

## Progressive OAuth bundles

The release now separates consent by capability:

- `whatsapp`: WhatsApp management/messaging plus Business Portfolio discovery.
- `instagram`: linked Instagram account, messages, Page discovery and webhook metadata.
- `pages`: Page discovery/read/subscription.
- `ads`: ad read/write plus Page ad permissions.
- `commerce`: catalog management.

The default connection requests only WhatsApp permissions. Optional features request their own bundle when enabled. If Embedded Signup uses a Meta `config_id`, the permissions configured in Meta must match the intended onboarding variation.

## External go-live gates (cannot be fixed only in source)

- Meta business verification and Tech Provider access verification.
- App Review/Advanced Access and Live mode for every requested permission.
- Production Embedded Signup configuration and approved domains/redirect URIs.
- Business owner/admin acceptance, asset ownership, people/system-user/partner assignment.
- WABA/phone eligibility, display-name approval, two-step PIN and prior-provider release.
- Billing/payment method/credit line and regional product eligibility.
- Google OAuth production client, consent screen and exact authorized redirect URIs.
- DNS/TLS/reverse proxy, GoDaddy Node runtime/process manager, secrets and database migrations.

## Release acceptance rule

Call the release GA only when every P0 item has evidence (test record, Meta approval screenshot/ID, or operational runbook), no production endpoint can fall back to another tenant or sample customer data, and the live asset inventory reports the permissions and assignments required for the enabled capability. Features behind missing Meta approval should be labeled Preview/Unavailable rather than “working.”
