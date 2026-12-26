# WhatsApp Cloud API tenant module delivery plan

## Architecture decision

Build on the existing `Organization` tenant, `Membership` roles, Meta connection, WABA, phone, template, contact, conversation, message, campaign, webhook, and billing models. Keep industry logic outside the messaging core. Other product modules call a tenant-scoped messaging service with an event type, recipient, consent purpose, payload, schedule, and idempotency key.

All tenant-facing queries must derive the organization from an active membership or a verified webhook asset. Never accept a tenant ID from the browser as authorization. Provider credentials stay encrypted and server-side. PostgreSQL and MySQL schemas and migrations must stay in parity.

## Priorities and exit checks

### 1. Tenant safety and shared messaging foundation - code complete; verification in progress

- Validate that every send uses a WhatsApp conversation, its tenant-owned contact, and its matching tenant-owned phone number.
- Preserve the 24-hour customer-service window; require an approved template outside the window.
- Record WhatsApp marketing opt-in and opt-out events as evidence while preserving current contact flags for compatibility.
- Deduplicate signed Meta webhook deliveries before applying message status, template, number, and account side effects.
- Route general sends through the shared durable message worker; retry only explicit transient Meta rejections and stop ambiguous deliveries for review.
- Reconcile billable Meta delivery receipts into category-level tenant usage with idempotency.
- Exit: unit tests for cross-tenant send rejection, duplicate webhook identity, and both DB schemas; migration install and upgrade checks on disposable PostgreSQL and MySQL.

### 2. Embedded Signup and connection lifecycle

- Use the current Embedded Signup session format and support WhatsApp Business App coexistence results.
- Exchange the code on the server, verify the selected portfolio/account/number association, register the phone, and subscribe the messaging account to webhooks.
- Store connection purpose, app/config IDs, granted scopes, expiry, and last validation without exposing tokens. WhatsApp, Ads, Social, and Commerce credentials use separate purpose rows; capability OAuth no longer replaces an unrelated connection.
- Reject a connection before persistence when Meta permission lookup fails or required WhatsApp grants are missing. Never manufacture a successful scope check as a fallback.
- Exit: Meta staging tests for existing and new number onboarding, migration/coexistence, failure recovery, and a non-app-role customer account.

### 3. Templates, outbound queue, and usage metering - code complete; provider verification pending

- Synchronize template identity, language, category, approval, quality, and rejection reason from Meta.
- Route text, template, media, and supported interactive sends through a durable queue with idempotency, rate limits, retries, and an uncertain-result state.
- Record usage by tenant, message category, and provider receipt. Keep current Meta rate, ZKWAConnect fee, and wallet debit distinct.
- Exit: provider sandbox/staging tests for every message type, queue concurrency, retry behavior, category billing, and quota enforcement.

### 4. Webhooks, inbox, consent, and campaigns

- Verify raw-body signatures, resolve each callback to a tenant-owned asset, and process inbound messages and status changes idempotently.
- Add assignment history, response timing, service-window enforcement, consent filters, segmentation, and scheduled campaigns.
- Exit: duplicate/replay tests, opt-out suppression, 24-hour boundary tests, and role-scoped inbox/campaign checks.

### 5. Module events, admin health, and production rollout

- Let commerce, payments, reminders, OTP, and future industry modules send through the same event interface.
- Show authorization, asset access, webhook status, token health, last successful sync, quality, errors, and delivery state in Super Admin and tenant views.
- Run backup/restore rehearsal, database upgrade checks, tenant-isolation checks, and staging browser journeys before production rollout.
- Exit: evidence from staging accounts and both database providers; Meta review/Tech Provider approvals and production credentials verified by the account owner.

## Current implementation notes
- Priority 5 code update: connection health now checks Meta authorization by purpose, validates WhatsApp access with the exact WABA credential for each connected WABA, and reports partial account access instead of trusting a workspace-wide token. Added `sendWhatsAppModuleTemplateEvent` for tenant-scoped, idempotent store order/shipping/cancellation/reminder sends; marketing templates require recorded opt-in. Live provider validation remains pending.

- General text, template, media, and interactive sends now create tenant-scoped `MessageJob` records and run through the shared worker. Explicit transient Meta rejections are retried with backoff; provider timeouts and 5xx responses stop in an uncertain state to avoid duplicate sends. Campaign recipients continue to use their broadcast-specific queue.
- Meta billable delivery receipts now create idempotent `MessagingUsageEvent` rows by tenant, provider message ID, and category. The billing screen shows category counts and rate-card estimates separately from wallet transactions. Meta delivery receipts do not contain its final invoice amount, so displayed costs remain estimates.
- Template records are scoped by tenant, WABA, name, and language. Meta sync follows all pages with a safety ceiling; inbox and campaign template selection is constrained to the chosen WABA. Local PostgreSQL migration `202612220004_waba_scoped_templates` is applied and `migrate status` plus schema diff are clean.
- PostgreSQL is the local development database; MySQL is the live production database. The checked-in provider schemas and migration IDs are kept in parity, and the release check enforces matching migration IDs. Live MySQL could not be reached from this workstation (connection timeout to the configured host), so no production backup or migration was attempted.
- Local PostgreSQL migration history is up to date through `202612230001_align_automation_execution_column_types`. On 2026-12-26 the `zkwaconnect_dev` database was backed up, restored to an isolated database, and rehearsed before adopting the current migration history. The orphan legacy `20260830114439_zkwaconnect_v405` record was removed from the local `_prisma_migrations` table, the pending automation column migration was applied, and the final schema diff is empty. `migrate status` and DB regression smoke checks pass. MySQL migrations are present in the paired history but have not been applied to the unreachable live database.
- Local PostgreSQL includes the queue, consent, usage, Meta-grant, and OAuth-purpose migrations. The checked-in 15-migration history now matches local PostgreSQL; this is local development evidence only, not a live MySQL migration result.
- OAuth capability separation and required WhatsApp grant checks pass typecheck and unit tests. Meta staging sign-in and asset verification are still required to establish provider behavior.
- Tenant records were inspected without sending messages or changing provider state. The supplied development password did not match the local Super Admin account; no password was changed. Several named customers have separate active/cancelled and trial workspace records, so those should be reviewed before tenant consolidation.
- Embedded Signup and Graph API version changes still need real Meta staging verification. Code validation cannot prove that the Meta app is active, Tech Provider access is approved, or Advanced Access is granted.
- The browser bridge was unavailable and the local app was not listening on port 3002, so role and viewport browser checks were not run.
