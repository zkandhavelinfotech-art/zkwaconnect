# Homecare agency workspaces

The homecare agency uses two organization workspaces in ZKWAConnect. Contacts, conversations, workflows, templates, staff assignments and WhatsApp assets remain scoped to the selected organization.

## Client workspaces

| Workspace | WhatsApp contact | Email | Website |
| --- | --- | --- | --- |
| Muruga Homecare Service | +91 8925677119 | murugahomecareservice@gmail.com | https://murugahomecare.com |
| Sai Mangala Homecare Service | +91 7358120119 | saimangalahomecare@gmail.com | https://saimangalahomecare.com |

From **All projects**, a Super Admin can choose **Set up Muruga + Sai Mangala**. This creates missing workspaces and ensures each has its matching active intake workflow. Existing business details are preserved, while the Super Admin is added as an owner and no-charge Professional billing is applied.

Both business workspaces use the Professional plan at no charge. Billing exemption is enabled, recurring billing is disabled, and the Projects page labels them **Professional (no charge)**. The homecare setup action applies this billing treatment to existing or newly created agency workspaces.

For a local walkthrough, `npm run db:seed` also creates isolated `Muruga Homecare Service Demo` and `Sai Mangala Homecare Service Demo` workspaces for the demo account. The demo workspaces use separate demo slugs and do not grant access to the production client workspaces. The local `/login` page shows **Fill demo credentials** when `NEXT_PUBLIC_DEMO_LOGIN=on`.

## Service categories

- **Home Care:** Cook, Baby Care, Maid
- **Home Nursing:** Elderly Care, Home Nursing, Physiotherapy (part-time only)

The customer workflow asks for the service, service-specific requirements, schedule, area and preferred start date. Physiotherapy is tagged as part-time and asks for prescribed support and schedule for qualified staff review. Nursing and physiotherapy messages do not promise clinical procedures or diagnose a patient.

The job seeker workflow captures name and WhatsApp number, role, age, current and preferred work areas, experience, part-time/full-time/live-in preference, languages, expected salary and joining date. It records the lead as **Registered** and document verification as **Pending**. Staff can update candidate status and verification in Leads after explaining the verification purpose and secure submission process to the applicant.

## Lead management

The Leads page separates customer enquiries and job seekers for the active workspace. It supports status updates, staff assignment, follow-up dates, verification state and staff/quotation notes. Chatbot answers are stored as contact attributes and tags; the existing contact and conversation records remain the source of truth.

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

Templates in the library are drafts for client customization and Meta submission. Workflows can be active while a Meta connection, ice breakers or template approvals are still pending; actual WhatsApp delivery depends on those external assets and approvals.
