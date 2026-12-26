# Gap closure and production verification

This document tracks the implementation work that can be completed in the repository separately from verification that requires live customer accounts or production infrastructure.

## Implemented in this codebase

- Agency campaign mutations (pause, resume, update and remove) now require an explicit approval request tied to the agency, client, platform, account, campaign, action and exact requested changes. Requests expire after 24 hours; approval is single-use; approval decisions and execution requests are audited. Only members with `campaigns.approve` can approve. The agency owner/admin and campaign-manager role defaults include this permission; custom role grants remain configurable.
- Agency campaign and report reads remain bounded by the member's client and advertising-account scopes. Regression tests cover client, account, action, payload and agency boundaries for the approval decision logic. The shared scope helpers also have direct tests.
- Agency-linked WhatsApp broadcast launches now require a second workspace owner/admin approval. Requests expire after 24 hours, are atomically claimed and audited, and only then can recipients be queued. Draft creation/editing remains separate because it does not send messages.
- Google Search campaigns can now be created paused with a daily budget, dates, ad group, broad-match keywords and responsive search ad. The agency console can list and manage Search ad groups and responsive ads while the campaign is paused; new assets are paused by default. Google policy review remains in Google Ads.
- Google Ads remains Search-focused. Performance Max, Display, Video, Shopping, Demand Gen, full asset-group flows, audience/bidding settings and every Meta placement/creative format are not equivalent and remain unsupported here.
- Google Ads credentials no longer require or send the sunset developer-token header. See the Google Ads API project's current access-level documentation and [Google Ads setup](GOOGLE_OAUTH_SETUP.md).
- WhatsApp onboarding includes the test-message step at `/app/settings?whatsappTest=1`; a live accepted message/delivery receipt is still an environment verification task.
- Provider-specific migration histories and local adoption instructions are in [Prisma migration workflow](../prisma/migrations/README.md). Existing databases must be compared and reconciled before the baseline is marked applied.
- The checked-in PostgreSQL and MySQL Prisma schemas have matching logical models, fields, relations, indexes and explicit native lengths. Local PostgreSQL `zkwaconnect_dev` was backed up and restored to an isolated database before migration-history adoption. The orphan legacy history row `20260830114439_zkwaconnect_v405` was removed from the local database's Prisma history after the restored-copy rehearsal; migration `202612230001_align_automation_execution_column_types` was then applied. `prisma migrate status` reports all 15 repository migrations applied, the database-to-schema diff is empty, and the DB regression smoke checks pass. MySQL remains unavailable from this workstation, so the live database was not contacted.

## Release verification still required

These items cannot be certified from source code alone and must be completed on a staging or production environment with the relevant operator access:

1. **MySQL database:** the local MySQL server is not listening at `127.0.0.1:3306`, and no local MySQL/MariaDB service or installation was detected. `.env.live` points to a remote host and was not used. PostgreSQL/MySQL schemas and all 14 provider migration IDs pass repository parity checks; apply and verify MySQL migrations against a disposable local or staging MySQL instance when available.
2. **Live channels and billing:** execute the WhatsApp test-message path, Meta and Google Ads authorization/account selection, SMTP delivery, and payment confirmation with approved test accounts. Record observed provider status and webhook receipts.
3. **Load and concurrency:** run campaign worker and webhook replay/concurrency checks on both disposable PostgreSQL and MySQL, then run representative traffic tests against staging with provider calls mocked or sandboxed. PostgreSQL session loading, webhook idempotency, concurrent campaign claims and mocked sending passed the local DB smoke workflow.
4. **Backups and recovery:** PostgreSQL backup/restore into an isolated local database was verified. The backup is encrypted and its authenticated decryption and archive catalog were verified. A timed restore from the encrypted archive, recovery-time recording, backup-key escrow outside this Windows profile, and retention/alerting for the chosen host remain outstanding. Never test restoration over a live tenant database.
5. **Monitoring:** configure centralized logs and alerts for `/api/health`, failed webhooks, queue age, campaign delivery failures, OAuth refresh failures and payment reconciliation. Validate alert delivery to an owned destination.

## Known remaining product gaps

- Google Ads is not at Meta feature parity: core Search campaign, ad group, keyword and responsive ad operations are now available. Other Google campaign types and the complete Meta object model still need dedicated support.
- WhatsApp broadcast launch approval applies to broadcasts created in client-linked workspaces. One-to-one inbox sends and automations retain their existing permission rules. Agency-console campaign pause/resume/edit/remove actions require client approval. Google ad-group/ad edits are only allowed while the parent campaign is paused; per-asset approval records are still missing.
- Approval records are stored as individual platform-setting rows for compatibility with both current Prisma providers. If volume or policy complexity grows, move them to a dedicated approval model with retention and indexes.
- Live OAuth, API review, webhook delivery, regional tax handling, payment settlement and restore drills remain NOT VERIFIED until executed in the actual deployment.
- Local read-only Meta checks decrypted four connected organization tokens, but all Graph API calls failed before an HTTP response (`TypeError`); this does not establish whether those credentials are currently accepted. The local database contains five connected WABAs but no Google Ads connections. SMTP delivery and payment confirmation were not attempted because they require an owned test recipient and a payment sandbox/transaction.
