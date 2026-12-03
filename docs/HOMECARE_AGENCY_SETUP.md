# Homecare agency workspaces

The homecare agency uses two organization workspaces in ZKWAConnect. Contacts, conversations, workflows, templates, staff assignments and WhatsApp assets remain scoped to the selected organization.

## Client workspaces

| Workspace | WhatsApp contact | Email | Website |
| --- | --- | --- | --- |
| Muruga Homecare Service | +91 8925677119 | murugahomecareservice@gmail.com | https://murugahomecare.com |
| Sai Mangala Homecare Service | +91 7358120119 | saimangalahomecare@gmail.com | https://saimangalahomecare.com |

From **All projects**, a Super Admin can choose **Set up Muruga + Sai Mangala**. This creates missing workspaces and ensures each has its matching active intake workflow. Existing business details are preserved, while the Super Admin is added as an owner and no-charge Professional billing is applied.

Both business workspaces use the Professional plan at no charge. Billing exemption is enabled, recurring billing is disabled, and the Projects page labels them **Professional (no charge)**. The homecare setup action applies this billing treatment to existing or newly created agency workspaces.

## Local and production URLs

Both agency workspaces use the same client portal. Locally, open `http://localhost:3002/app` and select the workspace after signing in. In production, open `https://zkwaconnect.in/app`; sign-in is `https://zkwaconnect.in/login` and the public marketing home page is `https://zkwaconnect.in/`. The portal is not on a separate subdomain in the current single-domain deployment.

Each workspace has its own public brand image directory. Local and production URL prefixes are `/workspaces/muruga-homecare/images/` and `/workspaces/sai-mangala-homecare/images/` on their respective origins. These directories live under `public/`; use them only for public brand assets. Candidate documents and other private uploads use `STORAGE_DIR=./storage` and stay outside `public/`.

For a local walkthrough, `npm run db:seed` also creates isolated `Muruga Homecare Service Demo` and `Sai Mangala Homecare Service Demo` workspaces for the demo account. The demo workspaces use separate demo slugs and do not grant access to the production client workspaces. The local `/login` page shows **Fill demo credentials** when `NEXT_PUBLIC_DEMO_LOGIN=on`.

## Service categories

- **Home Care:** Cook, Baby Care, Maid
- **Home Nursing:** Elderly Care, Home Nursing, Physiotherapy (part-time only)

The customer workflow asks for service, service-specific requirements, schedule, area and preferred start date. Physiotherapy is part-time only. The workflow asks for permission to handle the service or job enquiry before collecting details, and marketing consent is a separate optional choice. Nursing and physiotherapy intake avoids asking customers to send diagnoses, medical records or detailed health information through WhatsApp; qualified staff should arrange sensitive details through an appropriate private channel.

The job seeker workflow captures name and WhatsApp number, role, age, current and preferred work areas, experience, part-time/full-time/live-in preference, languages, expected salary and joining date. It records the lead as **Registered** and document verification as **Pending**. Staff can update candidate status and verification in Leads after explaining the verification purpose and secure submission process to the applicant.

## Lead management

The Leads page separates customer enquiries and job seekers for the active workspace. It supports status updates, staff assignment, follow-up dates, verification state, marketing-consent status, and structured INR quotation tracking. A saved follow-up date creates an in-app notification when the scheduled `/api/cron/homecare-followups` endpoint runs. Configure the scheduler to call it every 15 minutes using `Authorization: Bearer <CRON_SECRET>`.

Job-seeker documents use a private, single-use upload link that expires after 48 hours. Staff create the link from the candidate lead and share it with the applicant. Files are limited to PDF/JPG/PNG (8 files, 10 MB total); they are stored outside the public web root and can only be downloaded or deleted by authorized workspace members. Deleting a file removes it from storage and writes an audit record. Set `APP_SECRET` (or `ENCRYPTION_KEY`) to a protected random key of at least 32 characters. Configure `STORAGE_DIR` or a private S3-compatible bucket for persistent storage; agree the agency's document retention period and delete records when no longer needed.

## Go-live sequence

1. Provision both workspaces from **All projects**.
2. Open each workspace and complete its Meta/WABA onboarding with the correct business account and phone number.
3. Confirm the business profile details and staff access in each workspace.
4. In **Automation → Flows**, open **Muruga Homecare Service & Job Enquiry** or **Sai Mangala Homecare Service & Job Enquiry** and use **Preview** to simulate both the customer and job seeker paths. The active workflow begins on a new conversation.
5. In **Automation → Ice breakers & commands**, choose the English, Hindi or Tamil homecare prompts and select **Save to WhatsApp** for the connected number in that workspace. Ice breakers are stored by Meta per WhatsApp number; they are not created by saving the workflow.
6. In **Templates → Homecare drafts**, customize the workspace-local welcome, enquiry confirmation, quotation, follow-up, candidate registration and verification drafts, then submit them to that workspace's WABA for Meta approval. A local draft is not an approved WhatsApp template until Meta accepts it. Use approved templates when starting or resuming conversations outside the customer service window, subject to WhatsApp policy.
7. In **WhatsApp Native Flows**, choose the workspace-local service request or job seeker draft and publish it to that workspace's WABA. These drafts are separate from the chatbot intake workflow and must be published before sending native Flow messages.
8. Test each path using a separate phone with access to the workspace's WhatsApp number: send a first message, choose the service/job buttons, complete required details, then confirm the resulting lead and handoff in **Leads** and **Inbox**. Use **Preview** first to test without sending WhatsApp messages.
9. Confirm lead statuses, staff assignment, quotation notes, opt-in and opt-out handling with the agency team.

10. Confirm that service-enquiry permission and marketing permission are recorded separately. Incoming WhatsApp messages no longer automatically subscribe a contact to marketing. Only contacts with explicit marketing consent are eligible for campaigns. `STOP` revokes and `START` restores that permission.

Templates in the library are drafts for client customization and Meta submission. Workflows can be active while a Meta connection, ice breakers or template approvals are still pending; actual WhatsApp delivery depends on those external assets and approvals.

## Production rollout requirements

Before deploying this change, back up the production database and apply the matching consent migration: `prisma/manual-migrations/20261203_homecare_consent_postgres.sql` for PostgreSQL or `prisma/manual-migrations/20261203_homecare_consent_mysql.sql` for MySQL. It changes the default opt-in to false and clears inferred opt-in only for contacts sourced from inbound WhatsApp messages; manually recorded/imported consent is preserved.

Set a unique random `CRON_SECRET` in production and configure a trusted scheduler to call `https://zkwaconnect.in/api/cron/homecare-followups` every 15 minutes with `Authorization: Bearer <CRON_SECRET>`. Configure persistent private storage and `APP_SECRET` (or `ENCRYPTION_KEY`) before enabling candidate document uploads. Test reminders against a non-production lead before scheduling live workspaces.

The quotation sender uses free-form WhatsApp text only within the customer service window. After the 24-hour window, each workspace needs its own approved quotation template with at least three body variables. Submit and approve templates separately in each workspace's WABA before expecting delivery.
