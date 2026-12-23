# P0 public-production release gate

Do not announce ZKWAConnect as generally available until every item below has
an owner and attached evidence.

## Source-controlled checks

- `npm run typecheck`
- `npm run test:release-safety`
- `npm run db:validate:schemas`
- Production build succeeds from a clean checkout.
- No customer-specific asset IDs, shared credentials, unsigned webhook path, or
  sample metrics exist in a shared API route.

## Operations checks

- Rotate any password that was ever displayed, committed, or used as a local
  default. Each Super Admin has authenticator-based 2FA enabled.
- Take and verify a restore of PostgreSQL or MySQL before applying a schema
  change. Use reviewed, forward-only migrations for production; do not use
  `db push --accept-data-loss` on a live database.
- Configure one canonical Meta callback only:
  `https://<app-domain>/api/webhooks/whatsapp`.
- Run replay/idempotency, cross-tenant authorization, onboarding, payment,
  campaign, and webhook-failure tests against real test assets.
- Configure durable background job processing, dead-letter handling, external
  uptime monitoring, error alerting, backup retention, and a recovery runbook.

## Meta evidence required

- Verified Business Portfolio and Tech Provider status.
- Live Meta app, approved domains and exact OAuth redirect URIs.
- Advanced Access/App Review evidence for every capability offered for sale.
- Per-tenant confirmation of WABA ownership, asset tasks, phone eligibility,
  template approval, payment method, and webhook subscription.

Items in the operations and Meta sections require production-account action;
they cannot be truthfully completed by a source-code change alone.

## Current evidence and blockers (2026-12-23)

| Gate | Status | Evidence / remaining action |
|---|---|---|
| TypeScript | **Pass** | `npm run typecheck` passed after the current local development database-adapter fix. |
| Release-safety scan | **Pass** | `npm run test:release-safety` passed. |
| Schema validation/parity | **Pass** | `npm run db:validate:schemas` passed for PostgreSQL and MySQL. |
| Unit regressions | **Pass** | `npm run test:unit`: 49 passed, 0 failed. These tests cover selected policy helpers, not every HTTP route. |
| Production build | **Pass** | Clean Next.js production build completed with `DOTENV_CONFIG_PATH=.env.local` so Prisma generated for local MySQL. |
| Database migration and restore rehearsal | **Pass locally** | Disposable PostgreSQL 18.6 and MySQL 5.7.24 clean install, previous-baseline upgrade, and restore evidence are recorded in the provider verification files and [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md). Production-compatible staging remains unverified. |
| Tenant isolation | **Partial** | Static review and 49 unit regressions pass. Direct negative HTTP requests across all listed resource IDs and owner/agency/client roles have not been completed in a deployed-like environment. |
| Meta customer access | **Blocked externally** | App activation, Tech Provider status, Advanced Access/App Review, domains, redirect URIs, and real Embedded Signup configuration require Meta-console evidence. |
| End-to-end WhatsApp onboarding | **Blocked externally** | Real new/existing WABA journeys, approved-template sync, delivered test, inbound webhook, and recovery need an approved active Meta app and staging assets. |
| Deployment operations | **Unverified** | Deployed cron execution, alert delivery, automatic backup retention, off-host encryption/key recovery, and staging restore are still unchecked. See the production release checklist in [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md). |
| Operator security | **Action required** | Rotate credentials previously exposed during development and verify authenticator-based 2FA for every Super Admin. This requires authorized operator access. |

**Release decision:** source-controlled checks and local database rehearsals pass. P0 is **not complete for public production launch** until the blocked and unverified rows above have evidence. P1 implementation may continue in parallel, but this gate must remain open before customer-wide launch.
