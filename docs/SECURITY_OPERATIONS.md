# Security operations runbook

## Incident response

1. Triage: record the time, reporter, affected tenant IDs, systems, suspected data types and current containment action.
2. Contain: revoke affected API keys/sessions, pause outbound jobs if needed, preserve audit/webhook logs and do not delete evidence.
3. Escalate: notify the incident owner and legal/privacy contact. Assess contractual and regulatory notification timelines before contacting customers.
4. Eradicate and recover: patch the root cause, rotate credentials, validate tenant isolation, restore only verified backups, then monitor.
5. Close: write a timeline, impact assessment, corrective actions, customer communications and a post-incident review. Retain evidence according to the approved policy.

## Vulnerability management

- Run dependency, SAST and secret scans on every pull request and before release.
- Patch critical internet-facing issues on an emergency basis; set written SLAs for all other severities.
- Maintain an asset inventory for production domains, servers, databases, queues and third-party processors.
- Commission an independent authenticated penetration test before enterprise launch and after material auth/payment architecture changes. Track remediation to closure.

## Production controls to verify

- Enforce HTTPS, secure cookies, unique `SESSION_SECRET` and `ENCRYPTION_KEY`.
- Store OAuth/payment/Meta credentials only in a secret manager or host-protected environment variables.
- Configure centralized application logs, availability alerts and a monitored alert destination.
- Test backup restoration, incident contacts, legal-hold behavior and data-export access at least annually.
