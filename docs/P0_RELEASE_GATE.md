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
