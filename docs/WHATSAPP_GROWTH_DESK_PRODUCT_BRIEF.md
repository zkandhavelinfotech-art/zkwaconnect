# ZKWAConnect: WhatsApp Growth Desk for Indian SMBs

## Product idea

ZKWAConnect is a WhatsApp-first growth and sales workspace for Indian small and midsize businesses and the agencies that serve them. It helps a business connect an existing WhatsApp Business number to the official WhatsApp Business Platform, capture leads from Meta Click-to-WhatsApp ads, continue the conversation in a shared inbox, and track follow-up through a qualified lead or sale.

The product should make the path from **ad or inquiry → WhatsApp conversation → assigned teammate → qualified lead → business outcome** clear and measurable. It should not promise that every Meta business asset can be created automatically, that every ad result can be attributed, or that ROAS is available when conversion value data is missing.

## Who it serves

- **Indian SMB owners and operators** who want WhatsApp sales and support without stitching together separate tools.
- **Marketing and sales teams** that need a shared inbox, templates, lead assignment, lightweight automation, and performance reporting.
- **Agencies and resellers** that operate several client workspaces, advertising accounts, teams, and reports.
- **Clients of agencies** who need a separate, read-only view of their own campaigns and results.

## The customer problem

1. WhatsApp onboarding requires several provider-side steps: Meta login, Business Portfolio and WABA access, number verification, business verification where required, template approval, and webhook setup.
2. Customers often cannot tell which step failed or whether a connection is actually live.
3. Ad platforms, chat inboxes, and sales records are disconnected, so teams cannot reliably trace an ad to the conversation and outcome.
4. SMBs need clear message charges, plan limits, and low-balance warnings before an activity is interrupted.
5. Agencies need repeatable client onboarding and strict separation between each client’s data, assets, staff, approvals, and reports.

## Product promise

**Connect WhatsApp, handle every lead with a team, and see which campaigns start conversations and qualified leads.**

The promise is strongest when the product reports verified evidence. A green “connected” state should be based on provider access and successful checks, and a “delivered” state should come from a WhatsApp delivery receipt.

## Core customer journey

### 1. Register a workspace

- Collect only the business and owner details needed for account creation and billing.
- Show the trial or selected plan, any limits, and the next setup steps before signup is complete.
- Preserve registration UTMs when available so acquisition channels can be measured.
- Support save-and-resume for longer onboarding and explain how customer data is used.

### 2. Connect Meta and WhatsApp

- Explain the requested permissions before opening Meta login.
- Request WhatsApp access first. Request Ads, Pages, or Instagram permissions only when the customer turns on those features.
- Let the user select the correct Business Portfolio, WABA, and phone number, with their access clearly shown.
- If the customer has no suitable portfolio or WABA, provide accurate Meta instructions and a guided setup path. Do not claim that ZKWAConnect can provision or assign assets unless the current Meta product and the logged-in user actually permit it.
- Distinguish ZKWAConnect roles from Meta Business Portfolio roles and asset permissions.
- Display setup state, authorization, asset access, token health, webhook status, and the last successful sync separately.

### 3. Reach a verified first message

The workspace should show a step-by-step checklist:

1. Meta authorization confirmed.
2. Correct portfolio and WABA selected.
3. Number registered and verified.
4. Approved templates synchronized.
5. Webhook subscribed and recent inbound event observed.
6. Test message accepted by WhatsApp and delivery receipt received.

Each failed item should show what failed, what evidence was checked, and a recovery action. Do not label setup “live” just because WABA and phone records exist.

### 4. Operate leads in the shared inbox

- Search and select workspace contacts, start a conversation, and show consent/opt-in context.
- Assign the conversation to a teammate and show waiting time, first-response time, and current owner.
- Add private notes, use saved replies, apply lead stages/tags, and hand off from automation to a person.
- Show a WhatsApp ad referral on the conversation when Meta sends one, including available ad ID, headline, and CTWA click identifier.
- Make the 24-hour service window and approved-template requirements understandable before sending.

### 5. Automate routine follow-up

- Provide reusable workflow recipes for lead response, appointment requests, order-status questions, and handoff.
- Include execution history, step-level errors, safe retry rules, and a clear warning before a retry that might repeat an external action.
- Keep recipes honest about integrations: a workflow cannot confirm a real calendar booking, order update, or payment unless that connected system supplied the result.

### 6. Measure campaign outcomes

- Start with Meta campaign visibility and Click-to-WhatsApp ad referrals.
- Report distinct ad-attributed conversations and contacts; report qualified leads only when a business has explicitly marked them qualified.
- Connect later outcomes, such as orders, only when a reliable contact/referral match exists.
- Show ad-account currency and reporting range. Do not add different currencies into a false single-currency total.
- Show conversions and ROAS only where the ad platform or connected source provides conversion/value evidence. Label attribution method and missing data.

## Product modules

### WhatsApp workspace

- Shared inbox for WhatsApp conversations.
- Contact list, consent status, tags, simple lead stages, and contact history.
- Approved template sync and template selection.
- Quick replies and message composer with supported media and interactive message types.
- Assignment, response-time visibility, internal notes, and team collaboration.
- Broadcasts with audience filters, estimated recipient counts, approvals where configured, and clear message-cost estimates.
- Workflow builder with handoff, history, and safe recovery.

### Meta Ads workspace

- Meta OAuth, Business Portfolio and authorized ad-account selection.
- Campaign, ad set, ad, delivery, and performance visibility subject to granted Meta permissions.
- Supported create, edit, pause, resume, duplicate, or archive actions only when the platform supports the action and the current authorization allows it.
- Campaign and creative details linked to WhatsApp referral outcomes where Meta supplies a referral.
- Audience and targeting options limited to Meta’s current policy and API capabilities.

### Agency workspace

- Multiple client workspaces under an agency account.
- Assign Meta and other supported ad accounts to the correct client.
- Client-specific teams, roles, account scopes, approvals, budgets, reports, and audit history.
- Client login that can only see that client’s authorized workspace and assets.
- Agency team roles such as Owner, Admin, Campaign Manager, Marketing Executive, and Client Read-only, with least-privilege defaults.
- Switching clients must change the server-side organization scope; hiding another client in the UI is not sufficient isolation.

### Reports and analytics

- Campaign, client, platform, and time-range reports.
- Daily, weekly, and monthly trends.
- Spend, impressions, reach where available, clicks, CTR, CPC, conversions, and cost per conversion.
- WhatsApp funnel: attributed conversation, contact, qualified lead, and recorded outcome.
- Exportable PDF and spreadsheet reports; optional scheduled delivery.
- Clear currency, timezone, date range, attribution method, source freshness, and unavailable-metric indicators.

### Free tools and acquisition

Offer practical free tools that help a prospect before signup, such as:

- WhatsApp click-to-chat link and QR generator.
- Broadcast cost estimator that separates Meta charges, ZKWAConnect fees, free allowances, and expected wallet debit.
- WhatsApp template checklist and campaign planning worksheet.
- Click-to-WhatsApp lead funnel calculator with assumptions displayed.
- SMB message and follow-up templates for appointment reminders, order updates, lead response, and service requests.

Free tools should capture only the information required for their function. Any signup prompt should explain what additional value the account provides.

## Billing and pricing principles

- Keep the public pricing page paid-plan focused if that is the chosen sales strategy. Super Admin should control whether a free plan appears publicly without deleting or breaking the underlying internal plan.
- Keep WhatsApp per-message/platform fees separate from the ZKWAConnect subscription price.
- Show limits and included value plainly: users, numbers, chatbots/workflows, campaign capabilities, and advertising connections.
- Make the intended entry prices explicit in the plan catalogue: **Basic ₹999/month** (one user, two chatbots, basic campaigns) and **Starter ₹1,499/month** (Meta campaign capability, subject to the current product entitlement). Keep other business and enterprise tiers configurable by Super Admin.
- Treat prices as a launch hypothesis. Test willingness to pay and activation, support load, and gross margin before locking annual discounts or agency wholesale rates.
- Enterprise tiers can be split by service level, scale, account limits, support, and white-label needs; do not create plan names that have no corresponding entitlements.
- Do not display a hidden/backend-only plan publicly. Changing a plan’s public visibility must not change existing customer subscriptions.

## Phase 4: Agency launch

### Required launch capabilities

- Client workspaces with enforced server-side organization scoping.
- Scoped agency roles and ad-account access.
- Client-specific campaign approvals, reports, audit events, and login view.
- Clear “no access” behavior for any client or account outside the user’s assignment.
- Agency onboarding for existing client workspaces without creating duplicate organizations.

### Pilot plan

Use the agency and customer workspaces already identified by the product owner (including RTA, Smeram, Muruga Homecare, Sai Mangala Homecare, and ZKandavel Infotech) as candidates for a controlled pilot. Confirm each organization’s actual agency/client relationship before assigning assets. Do not infer that similarly named workspaces share a partner account.

Pilot checks:

1. Sign in as agency owner, agency admin, campaign manager, marketing executive, and client read-only user.
2. Verify the list of clients, connected ad accounts, reports, approval requests, exports, and audit events for each role.
3. Attempt direct API access to a different client ID and an unassigned advertising account; expect a denial and no data leakage.
4. Confirm that switching client workspaces updates the active server-side organization.
5. Record evidence, defects, and support time before broadening the pilot.

### Phase 4 success criteria

- No cross-client reads or writes in role/API checks.
- Agency members see only assigned clients and accounts.
- Client users see their own reports and activity only.
- Campaign changes requiring approval cannot bypass the configured approval process.
- Audit records identify the actor, client, account, action, and result where available.

## Phase 5: Grow with evidence

Acquire customers through useful free tools, partner referrals, onboarding webinars, SMB communities, and targeted campaigns. Evaluate channels using workspace-level cohorts rather than raw signup totals.

### Required growth measures

| Metric | Definition | Evidence required |
| --- | --- | --- |
| Registration-to-connected-number conversion | Share of new workspaces that connect a WhatsApp number within a stated cohort window | Registration timestamp and verified connected-number event |
| Time to first delivered test message | Time from registration to the first setup-test message with a WhatsApp delivery receipt | Setup-test marker and delivery receipt timestamp |
| Time to first qualified lead | Time from registration to the first explicitly qualified contact | Timestamped qualification event; do not infer from an ad click |
| Trial-to-paid conversion | Share of trial workspaces that begin a paid subscription within the stated conversion window | Trial start and paid subscription/payment event |
| Month-one retention | Share of eligible new workspaces active during days 30–60 after signup | Timestamped workspace activity/login events and a mature cohort |
| Support requests per new workspace | Support requests opened per workspace in the signup cohort | Ticket creation and organization ID |
| Campaigns producing attributable conversations | Campaigns/ads with at least one matched CTWA conversation | Meta referral/ad ID and conversation mapping |

### Growth rules

- Show cohort dates, sample size, and event definitions next to every rate.
- Treat missing UTM data as unattributed; do not guess the source.
- Do not claim month-one retention until a full cohort has been observed for the required period.
- Do not call a lead “qualified” unless a user or an explicit business rule marks it qualified.
- Separate correlation from causation and platform-reported conversions from ZKWAConnect’s own conversation matches.
- Review support load and onboarding failures alongside acquisition volume; pause campaigns that create signups the team cannot onboard successfully.

## Launch plan

### Stage A — Prove setup reliability

- Test the registration-to-first-delivered-message journey with approved staging accounts.
- Validate Meta and Google OAuth credentials, callback URLs, app status, permissions, and token refresh in their provider consoles.
- Verify webhooks, template sync, delivery receipts, retry behavior, and duplicate event handling.
- Publish accurate connection-health states and customer recovery guidance.

### Stage B — Prove the daily workflow

- Run SMB workflows from incoming lead to human assignment, response, qualification, and recorded result.
- Validate contact consent, template rules, message-cost estimates, and low-balance/plan-limit states.
- Confirm campaign referral data appears on the correct conversation and report.

### Stage C — Pilot agencies

- Invite a small set of agencies and their existing client workspaces.
- Run the role and cross-client isolation checks listed above.
- Track setup completion, first response, report correctness, support requests, and approval turnaround.
- Fix isolation or data-integrity issues before adding more client accounts.

### Stage D — Acquire customers and iterate

- Launch the free tools and SMB templates.
- Recruit partner referrals and run practical onboarding webinars.
- Test a limited number of targeted campaigns with source tracking.
- Review the growth metrics weekly; improve the weakest funnel step before increasing spend.

## Product boundaries and trust requirements

- WhatsApp, Meta Ads, Instagram, and Google Ads actions follow provider capabilities, policies, permissions, review status, and account eligibility.
- Business Portfolio, WABA, number, Page, Pixel, and ad-account access are separate provider assets; a successful OAuth login alone does not prove all asset access.
- ZKWAConnect roles do not replace provider-side access controls.
- Message pricing, taxes, free allowances, and platform rates are managed commercial data and should carry an effective date and source.
- Store only necessary provider tokens and customer data; encrypt secrets, restrict access, support export and deletion workflows, and document retention.
- Report actual errors and synchronization timestamps. Never fabricate connection health, campaign delivery, conversion, or ROAS.

## Current implementation notes

This brief describes the target product and release approach, not a claim that every item is currently production-ready. The repository already contains agency/client workspaces, scoped partner roles and accounts, approvals, reports, audit logging, WhatsApp CTWA referral storage, onboarding checks, and an admin growth-metrics page. Live provider verification, a real agency isolation pilot, and mature retention cohorts still require approved accounts and operational evidence.
