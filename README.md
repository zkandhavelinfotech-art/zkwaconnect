# ZKWAConnect v4.0.6

Multi-tenant WhatsApp Business API SaaS Platform.
Built with Next.js 15 · TypeScript · Prisma 7.9.1 · PostgreSQL

---

## Quick Start

### 1. Copy env file
```
copy .env.example .env
```
Fill in `DATABASE_URL` and `SESSION_SECRET` at minimum. To use Meta onboarding, also set real
`META_APP_ID`, `META_APP_SECRET`, and a unique 32+ character `ENCRYPTION_KEY`. Register the
`META_OAUTH_REDIRECT_URI` value in the Meta app's OAuth redirect URI settings.
Meta Ads reporting and Lead Form retrieval also require approved `ads_read`, `leads_retrieval`,
`pages_show_list`, and `pages_read_engagement` permissions in the Meta app.
For UPI checkout and GST invoices, configure `UPI_ID`, supplier `GSTIN`, `COMPANY_NAME`,
`COMPANY_ADDRESS`, `HSN_CODE`, and `GST_RATE`. Invoice tax breakup uses the supplier and
customer state codes; confirm tax settings with your accountant before production use.
Razorpay and Cashfree payment links are optional; configure their keys and webhook secrets to
enable automatic payment confirmation. Set Meta's WhatsApp webhook URL to
`/api/webhooks/whatsapp` and subscribe to `messages` to run keyword workflows and track delivery.
Campaign launches use approved templates, require contact opt-in, and are capped at 500 recipients
per launch. Workflow automation is deterministic keyword/any-message matching with saved replies;
there are no AI agents.
Set `SUPPORT_WHATSAPP_NUMBER` to the support number in international format (digits only) to
enable the floating WhatsApp chat button on the marketing site.

### 2. Fresh Install (Windows)
```
zkwa.bat → [20] Fresh Install
```

### 3. Manual commands
```bash
npm install
npx prisma format
npx prisma validate
npx prisma generate
npx prisma db push --accept-data-loss   ← Railway/Neon/GoDaddy
npx prisma generate
npm run db:seed
npm run typecheck
npm run build
npm run dev
```

---

## Login

Create local development accounts with `npm run db:seed` after setting unique
`SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` values in `.env`. Never commit,
publish, or share credentials. Production administrators must enable two-factor
authentication.

---

## Route Map

| Route | Description |
|-------|-------------|
| `/` | Smart redirect → /marketing or /app/dashboard |
| `/marketing` | Public marketing website |
| `/login` | Customer login |
| `/waba/login` | Customer login alias |
| `/register` | Customer signup |
| `/admin/login` | Staff-only admin login (dark theme) |
| `/admin/dashboard` | Super admin panel |
| `/onboarding/meta-connect` | Step 1: Meta OAuth |
| `/onboarding/waba-setup` | Step 2: WABA setup |
| `/onboarding/phone-registration` | Step 3: Phone OTP |
| `/onboarding/complete` | Step 4: Completion |
| `/app/dashboard` | Customer dashboard |
| `/app/inbox` | Live WhatsApp inbox |
| `/app/campaigns` | Campaign manager |
| `/app/ads` | Meta Ads, CTWA, website destinations, Lead Forms |
| `/app/forms` | Hosted forms and native WhatsApp Flows |
| `/app/payments` | UPI, Razorpay, and Cashfree WhatsApp payment links |
| `/app/billing` | UPI payment + invoices |
| `/app/settings` | WABA + team + webhook |

---

## GoDaddy / Railway / Neon Deployment

For the production main domain plus `watsapp` and `watsapi` subdomains, and for
matching local `.local` hostnames, follow [docs/GODADDY_DOMAIN_SETUP.md](docs/GODADDY_DOMAIN_SETUP.md).

For a GoDaddy/phpMyAdmin MySQL or MariaDB production database, set its protected `DATABASE_URL`, take a verified backup, then run:
```bash
npm run db:check:mysql
npm run db:migrate:mysql
```

The updater validates both schemas, applies tracked additive MySQL patches, then synchronizes the canonical MySQL schema without `--accept-data-loss`. Restart Node.js and verify `/admin/database` afterwards. Do not use the PostgreSQL schema or `migrate dev` against the live MySQL database.

Schema synchronization preserves MySQL data but does not copy development PostgreSQL records into production. See [MySQL production database release](docs/MYSQL_PRODUCTION_DATABASE.md) for the required backup, validation, data-migration boundary and rollback procedure.

Next.js config uses standard output (no `standalone`) for compatibility
with GoDaddy Node.js hosting.

---

## Production Operations Checklist (Outside Code)

These external provider settings and hosting environment steps are required alongside code deployments and are never stored in Git:

### 1. Live Server Environment (`.env` on GoDaddy / cPanel)
- Save production secrets in the hosting server's `.env` file or **cPanel → Setup Node.js App → Environment Variables** (never commit secrets into `.env.production.example` or Git).
- If deploying manually via `git pull` instead of GitHub Actions, delete `.next` (or run `npm run build`) before restarting Node.js so [`server.js`](server.js) compiles the latest build instead of reusing `.next/BUILD_ID`.
- Verify live status anytime at `https://zkwaconnect.in/api/health`.

### 2. Registration Protection & Email Verification
- **Cloudflare Turnstile:** Set both `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` on the server, add `zkwaconnect.in` in Cloudflare Turnstile **Hostname Management**, and confirm `/api/health` reports `"registrationProtection": true`.
- **Owner Email Verification / SMTP:** Either configure real `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` credentials, or set `SMTP=false` and `OWNER_EMAIL_VERIFICATION=false` if immediate owner activation without SMTP is desired (Google Sign-In/Sign-Up verifies email without SMTP).

### 3. Meta App, Business Portfolio & Tech Provider Setup
- Configure a separate Meta app and WhatsApp-only Embedded Signup configuration for each environment. Set `META_APP_ID`, matching `NEXT_PUBLIC_META_APP_ID` and `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_AGENCY_BUSINESS_ID`, and `NEXT_PUBLIC_META_CONFIG_ID`. After the credentials are saved, run the real customer OAuth readiness test from Super Admin ? Meta App Setup with a Facebook account that is not an app role, then confirm that status in the setup page. ZKWAConnect stores the successful OAuth evidence in the database and never accepts a manually set environment flag as proof. Restart Node.js after changing host variables.
- In **Meta for Developers → App settings → Basic**:
  - Set **App Domains** (`zkwaconnect.in`), **Privacy Policy URL** (`https://zkwaconnect.in/privacy`), **Terms of Service URL** (`https://zkwaconnect.in/terms`), and **User Data Deletion URL** (`https://zkwaconnect.in/data-deletion`), then switch the app to **Live** mode.
- In **Facebook Login for Business → Settings**:
  - Enable **Client OAuth login**, **Web OAuth login**, and **Enforce HTTPS**.
  - Add `https://zkwaconnect.in/api/meta/oauth/callback` (and `/api/instagram/oauth/callback` if using Instagram Login) under **Valid OAuth Redirect URIs**, and `https://zkwaconnect.in/` under **Allowed Domains for the JavaScript SDK**.
- In **WhatsApp → Configuration**:
  - Set **Webhook Callback URL** to `https://zkwaconnect.in/api/webhooks/whatsapp`, set **Verify Token** to `META_VERIFY_TOKEN`, and subscribe to `messages`, `message_template_status_update`, `phone_number_quality_update`, and `account_update`.
- **App Review (Advanced Access):** Request Advanced Access for `whatsapp_business_management`, `whatsapp_business_messaging`, `business_management`, `ads_read`, `ads_management`, `pages_manage_ads`, `pages_show_list`, `pages_read_engagement`, `leads_retrieval`, and `catalog_management` so external customers can onboard and run Click-to-WhatsApp ads without being added as App Roles.
- **Customer vs Tech Provider Facebook Login:** ZKWAConnect Google/password login is separate from Facebook Login. During Step 2 onboarding, whoever clicks **Log in with Facebook** / **Embedded Signup** authenticates with the active `facebook.com` session in that browser—so customers should connect from their own Business Portfolio admin account (or add your Tech Provider Business Portfolio as a Partner/Admin first).

### 4. Google OAuth & Scheduled Cron Jobs
- Register exact Authorized Redirect URIs in Google Cloud Console (`https://zkwaconnect.in/api/auth/callback/google`), verify domain ownership in Google Search Console, and keep the OAuth consent screen in **Production**.
- Configure cPanel Cron Jobs (or an external scheduler) with `CRON_SECRET` to hit `/api/cron/...` for delayed chatbot flow steps, scheduled campaigns, and partner reporting.
- **Optional Future Module:** Visual flow automation currently runs deterministic triggers, interactive menus, webhooks, and human handoff; adding a dedicated document-upload RAG AI Assistant studio would require connecting an external LLM provider key.

---

## Version History

| Version | Status | What's in it |
|---------|--------|--------------|
| v3.3.0 | ✅ Production | Fastify monorepo, .NET Core 8, 38/38 tests |
| v4.0.3 | ✅ Done | WhatsApp Core — Inbox, Contacts, Conversations |
| v4.0.4 | ✅ Done | Campaigns, Billing, Admin dashboard |
| v4.0.5 | ✅ Done | Prisma fixes, login fixed, generated/prisma |
| v4.0.6 | 🔧 Current | Full source rebuild, layout fix, GoDaddy compat |
| v4.0.7 | 📅 Next | Redis queue, BullMQ worker, monitoring |

---

© 2026 ZKandhavel Infotech Pvt. Ltd.
