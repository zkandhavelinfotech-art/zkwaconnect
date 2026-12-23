# P0 tenant isolation review

Date: 2026-12-23

## Review scope

Static review of API routes that accept workspace or resource identifiers for contacts, conversations, WABAs, phone numbers, Meta ad accounts/campaigns, segments, and commerce orders. The review traced authenticated workspace resolution, tenant predicates on database reads/writes, and live Meta asset ownership checks. Super Admin and verified webhook paths were considered separately because they intentionally cross tenant boundaries.

## Fixes made

- Meta audience sync now resolves saved segments with `segmentWhere(organizationId, segmentId)` and applies the saved segment’s actual filters. It no longer performs an unscoped segment lookup and then uploads every contact in the current workspace.
- WABA cleanup now requires an explicit active workspace scope even when a user session exists. The prior conditional omitted `organizationId` from the WABA lookup when no workspace was resolved, allowing a signed-in user without an active membership to address an arbitrary WABA ID.
- Inbox ad-referral lookup now includes the active `organizationId` predicate.
- Commerce payment-link and order-notification paths now require the linked conversation to belong to the same organization as the scoped order before using its contact or phone number.

## Controls confirmed in the reviewed paths

- Contacts, saved segments, broadcasts, quick replies, workflows, and local campaign records are queried with the active `organizationId`.
- Broadcast IDs are resolved with both broadcast ID and organization ID before recipient/report access.
- Inbox conversation IDs are resolved with both conversation ID and organization ID. Phone numbers and templates used for sends are checked against that workspace.
- Meta ad accounts are filtered through the workspace’s explicit account assignment or owned Business Portfolio. Campaign, ad-set, Page, and lead-form IDs are checked against that account or Page before supported operations.
- Custom Audience uploads resolve contacts inside the active workspace; selected contact IDs are tenant-filtered, saved segments are tenant-resolved, and a Lookalike seed must belong to the selected assigned ad account.
- WABA/phone onboarding validates that the phone belongs to the selected WABA and rejects an asset already linked to another workspace.
- Public and webhook routes use scoped tokens or provider identity to resolve tenant ownership; they do not accept a caller-selected organization as authority.

## Remaining verification

This is a source review, not a penetration test. Cross-tenant negative cases still need automated regression coverage and runtime checks using two disposable workspaces, including owner, agency, and client roles. In particular, verify direct API attempts using another workspace’s conversation, contact, WABA, phone, broadcast, ad account, campaign, and saved segment IDs. Confirm signed webhook tenant resolution and super-admin override auditing in a deployed-like environment.
