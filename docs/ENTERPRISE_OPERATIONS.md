# Enterprise operations and commercial readiness

This release adds source-controlled controls that are safe to enable without pretending an external service has been integrated.

## Available in the product

- Installable PWA, offline fallback, device-specific Web Push consent, test notification and opt-out.
- Owner-only enterprise settings at `/app/settings/enterprise`: retention policy, legal hold, audited workspace export, IPv4 allowlists and identity readiness.
- Per-user browser-session review and revocation at `/app/profile`; password change already revokes other sessions.
- Versioned OpenAPI `1.1.0`, API-key scopes/rate limits, request HMAC, signed/retried outbound webhooks and 24-hour API idempotency records.
- White-label partner domain ownership checks. DNS is checked before a domain is marked verified; the hosting provider must still provision TLS.
- Existing wallet ledger, invoices, plans and partner ledgers remain the financial system of record.

## Required operator configuration

- Set `TRUST_PROXY_HEADERS=true` only behind a proxy that strips client-supplied `X-Forwarded-For` headers and writes the actual client IP. Otherwise the UI refuses to enable IP allowlists.
- Google login needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and registered exact callback URLs. This is OAuth, not enterprise SSO. Follow [Google OAuth setup](./GOOGLE_OAUTH_SETUP.md); the downloaded client JSON is never committed.
- SAML SSO and SCIM require an identity-provider implementation, metadata/certificate validation, JIT/provisioning rules and `SAML_ENTRYPOINT`, `SAML_CERT`, `SCIM_BEARER_TOKEN`; the dashboard labels them readiness gates until that integration exists.
- Certificate monitoring needs a real monitor/alert destination configured through `DOMAIN_MONITOR_WEBHOOK_URL`; DNS ownership alone cannot prove a certificate is renewed.
- Automated retention deletion is intentionally off. A reviewed background worker must honor legal holds, export holds, tenant scope and audit logging before deletion is enabled.

The repository now includes a legal-hold-aware retention cron endpoint. It runs as a **dry run** unless `RETENTION_DELETION_ENABLED=true` is set; configure `CRON_SECRET` and schedule `GET /api/cron/retention` daily with `Authorization: Bearer <CRON_SECRET>`. It currently deletes only expired conversation messages and old audit logs, never invoices, payments, contacts or accounts.

## Commercial and legal processes that require external owners

These cannot truthfully be claimed as complete merely by application code:

- A signed DPA, current subprocessor register, privacy review and regional transfer terms require legal approval and publication.
- Incident response needs an on-call roster, communications contacts, tabletop exercises and evidence of periodic penetration testing from a qualified assessor.
- Dunning, tax invoices, proration, reseller payout and revenue reconciliation require a configured payment processor, tax rules, accounting ledger and finance approval.
- Mobile offline push delivery depends on browser/OS permission and a live VAPID configuration; it cannot bypass iOS/Android notification controls.

## API idempotency contract

For any `POST`, `PATCH`, `PUT` or `DELETE` under `/api/v1`, send a unique `Idempotency-Key` (8–255 characters). The server stores the completed JSON response for 24 hours scoped to that tenant and key. A matching retry returns that response with `Idempotency-Replayed: true`; a different request using the same key returns `409`. Failed server errors release the key for a safe retry.
