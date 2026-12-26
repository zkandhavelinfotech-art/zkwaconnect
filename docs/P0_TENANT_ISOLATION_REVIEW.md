# P0 tenant-isolation review

Review date: 2026-12-26

## Status

**In progress; not release evidence.** This was a source review of high-risk routes and query patterns. It did not execute adversarial requests against every API, database, tenant role, or provider account. Do not mark the P0 tenant-isolation gate complete from this review alone.

## Findings fixed in this change

1. Campaign mutations checked a campaign's organization before writing, but then wrote by campaign ID alone. Campaign edits, approval submission, launch, status changes, and deletes now include `organizationId` in their mutation predicates. Stale state returns `409`.
2. Meta account and access diagnostics accepted any platform-admin role for caller-supplied tenant IDs. Cross-workspace inspection is now limited to `SUPER_ADMIN`.
3. Meta profile, asset audit, and business-verification views treated every non-customer platform role as globally scoped. Only `SUPER_ADMIN` now gets the unfiltered Meta asset view; other viewers are restricted to the workspace's selected portfolio. Profile mutation also requires `SUPER_ADMIN`.
4. WhatsApp account and phone cleanup could reach a global ID lookup when the request had no active tenant membership, and accepted a requested workspace for any platform admin. Cleanup now requires a Manager+ tenant membership or an explicit workspace selected by `SUPER_ADMIN`; read and delete predicates retain that workspace scope.
5. The ZK-branded master workflow endpoint accepted a caller-selected tenant and any platform-admin role. It now requires `SUPER_ADMIN`, uses the selected workspace only, and refuses to deploy outside the ZK master workspace.
6. Session loading accepted still-valid session rows for users whose account had since been suspended or deactivated. Session resolution now rejects any user whose status is not `ACTIVE`, so route handlers cannot keep using a stale authenticated session after account suspension.
7. WhatsApp COD prepayment callbacks and store automation loaded orders by global ID after resolving a tenant-scoped trigger. Those order and contact reads now also include the owning organization in the query.
8. Page draft edits, publishing, attributed click updates, and deletion now keep the workspace predicate in the write/read query after ownership checks.
9. Direct phone registration no longer accepts a caller-supplied phone ID without confirming it is listed under the selected WABA. The global phone upsert that could move a number between WABAs was removed; existing records update only while they still belong to the selected WABA.
10. Delegated manual setup is now Super Admin only, requires the tenant's own active Meta connection, verifies that Meta returns the WABA and requested phone under that connection, rejects assets already assigned elsewhere, and performs local asset/onboarding writes in one transaction. It no longer globally upserts or silently moves an asset.
11. Phone registration, verification, status refresh, default-sender selection, Meta asset sync, and embedded signup writes now include the tenant/WABA ownership in their mutation predicates. Registration endpoints require a customer-selected non-repeating PIN; the diagnostic retry no longer submits the hard-coded `123456` PIN.
12. Local phone records are not marked connected by direct registration or delegated setup when Meta rejects registration. The endpoint returns an actionable failure instead of preserving a false connected state.
13. Contact bulk updates, lead edits/assignment, candidate upload-link metadata, and form Meta Flow updates now include the workspace in the final mutation predicate after their ownership reads.
14. Integration setup/update/delete and signed store webhook health writes now retain the integration's organization scope on mutations. Inbox media caching and conversation/message state writes now retain the owning workspace or conversation in the write predicate.
15. Team membership and invitation changes now retain their organization scope during the final write, including suspension, removal, and invite revocation.
16. API key regeneration and public UPI payment submission now use conditional tenant-scoped writes. Commerce payment-link writes also retain the order's organization.

## Areas reviewed

- Campaign reports and mutations: campaign ownership is checked before reading recipients; mutations now also scope the write by organization.
- Contacts, inbox conversations/messages, workflow retry, and lead document routes: identifier lookups reviewed for organization or parent-resource scoping.
- Meta OAuth callback and Embedded Signup: OAuth state carries the target organization; WABA and phone ownership are checked before saving tenant connections.
- Store integration webhooks and WhatsApp webhooks: integration signatures or Meta webhook signatures are checked before processing; persisted events are attributed to the integration/WABA organization.
- Partner campaigns/team/reports: client and account operations use partner client/account scopes.
- Super Admin onboarding asset controls: cross-tenant operations are behind explicit Super Admin checks.
- WhatsApp phone registration, ownership verification, delegated setup, asset reconciliation, connection status refresh, and default sender selection.
- Contact import and bulk actions, lead assignment and metadata, candidate-document link issuance, Meta Flow form publish, team membership changes, store integrations, and inbox conversation/message updates.

## Still required before release

- Review all API route handlers, including less-used exports, billing, public links, developer keys, ads, catalog, pages, flows, and admin tools, against a complete endpoint inventory.
- Run cross-tenant negative tests for each resource family using two ordinary tenants, an agency with two clients, a client role, and each platform-admin role. Verify reads, writes, deletes, exports, and webhook callbacks.
- Check races where Super Admin asset moves overlap with tenant writes and verify database constraints or transactions prevent mixed ownership.
- Preserve the test results with release artifacts. TypeScript compilation does not demonstrate tenant isolation.
