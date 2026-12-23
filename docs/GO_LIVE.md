# Going live

Use this with **Admin → 🚀 Go-live checklist** (`/admin/go-live`). The checklist marks each item ✅/❌ on the live server, lists the URLs to paste into Meta, and has buttons to test email, storage and WhatsApp codes.

## 1. Server (Railway recommended)

The background worker (broadcasts, chatbot delays, cart and plan reminders) runs inside the server, so use an always-on host. On Vercel, set `CAMPAIGN_WORKER=off` and `CRON_SECRET`; the every-minute cron in `vercel.json` needs a Vercel Pro plan.

| Variable | Notes |
|---|---|
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | `https://zkwaconnect.in` (client portal: `/app`; login: `/login`; marketing: `/`) |
| `SESSION_SECRET`, `ENCRYPTION_KEY` | 32+ random characters each (`openssl rand -base64 48`). **Never change `ENCRYPTION_KEY` after customers connect**: stored Meta tokens and 2FA secrets use it. |
| `CRON_SECRET` | Separate random 48-byte value; configure the scheduled follow-up request with `Authorization: Bearer <CRON_SECRET>`. |
| `COMPANY_NAME`, `COMPANY_ADDRESS`, `GSTIN`, `SUPPORT_EMAIL`, `GRIEVANCE_OFFICER`, `LEGAL_JURISDICTION` | Shown on the invoices and legal pages |
| `SMTP_*` | Password-reset emails |
| `S3_*` *or* `STORAGE_DIR` | Persistent private media storage (see 3); never put private uploads under `public/`. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Used once by `npm run db:seed`; leave `SEED_DEMO=off` |

## 2. Meta approval (start first: 1–3 weeks)

1. **Business verification**: Meta Business Suite → Security Centre. Use the legal name, address and documents that match the website and GSTIN.
2. **Meta app**: Business type, with the WhatsApp and Facebook Login for Business products, owned by the verified portfolio.
3. **Settings → Basic**: Privacy `/privacy`, Terms `/terms`, Data deletion callback `/api/meta/data-deletion`, icon and category. Then switch to **Live**.
4. **Tech Provider**: complete Tech Provider access verification for customers to connect their own businesses. Tech Provider verification, App Review, and Advanced Access are distinct gates; completing one does not grant the others.
5. **WhatsApp access first**: request/review `whatsapp_business_management` and `whatsapp_business_messaging` (and `business_management` where required). Ask for Ads and Instagram permissions only when a customer enables those features.
6. **Embedded Signup configuration**: create a WhatsApp-only configuration for this exact Meta app and set its ID in `NEXT_PUBLIC_META_CONFIG_ID`. Keep separate IDs for dev and production. If it is absent, the product supports connecting an existing WABA via scoped OAuth; it does not offer new-business Embedded Signup.
7. **Meta access evidence**: in Super Admin → Meta App Setup, confirm Live mode, Tech Provider verification, and Advanced Access for each permission required by the release against current Meta evidence. These are manual app-ID-scoped attestations because Meta does not expose reliable status checks through the app credentials API.
8. **Customer access test**: complete login, portfolio selection, and WABA selection using a customer Facebook account that is not an app role. Then confirm the test in Super Admin ? Meta App Setup. ZKWAConnect records the successful OAuth evidence in the database for that exact app; it does not accept a manually set environment flag as proof. Customer OAuth remains blocked until the three manual Meta approval attestations and this successful test all match the current app.
8. **Webhook**: `https://<domain>/api/webhooks/whatsapp`, verify token = `META_VERIFY_TOKEN`. Subscribe to `messages`, `message_template_status_update` and, for WhatsApp Calling, `calls`.
9. **Your own number**: connect the company number in ZKWAConnect and add a payment method in WhatsApp Manager. Create an **Authentication** template (e.g. `zk_login_code`, with a "Copy code" button) and select it under Go-live → WhatsApp verification codes.

## 3. Media storage

Uploaded and received files (inbox media, template headers, carousel cards) must survive redeploys.

- **Cloudflare R2** (recommended; free tier, no egress fees): create a bucket and an API token with Object Read & Write, then set `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_BUCKET`, `S3_REGION=auto`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. Amazon S3, DigitalOcean Spaces and Backblaze B2 work the same way.
- **Railway volume**: add a volume mounted at `/data` and set `STORAGE_DIR=/data`.
- **GoDaddy cPanel**: set `STORAGE_DIR` to a persistent path outside `public/`, for example `/home/<cpanel-user>/zkwaconnect-storage`. The deployment's local default `./storage` is private, but use a dedicated account path if deployments replace the application directory.
- If you switch an existing server to a bucket, files saved before the switch are still read from the disk. Copy `storage/` into the bucket to keep them after the next redeploy.

Public brand images belong under `public/workspaces/<workspace-slug>/images/` and are served from `https://zkwaconnect.in/workspaces/<workspace-slug>/images/<filename>`. These static image directories are included in the release archive; candidate documents and inbox uploads belong in private storage.

## 4. Sign-in security (built in from v4.0.7)

- 5 wrong passwords or 2FA codes for an account within 15 minutes lock that account for 15 minutes. 30 failures from one IP lock the IP for 30 minutes.
- **Forgot password**: the email link and the WhatsApp code each last 30 minutes and work once. A reset signs the user out everywhere. At most 3 requests per account per hour.
- **Two-factor sign-in**: Profile → Two-factor sign-in (authenticator app plus 8 recovery codes). Turn it on for every super admin.
- The public demo account and the "Fill demo credentials" box are off unless `SEED_DEMO=on` / `NEXT_PUBLIC_DEMO_LOGIN=on`.

## 5. Partners and white-label (optional)

- **Sub-domains for partners:** set `PARTNER_BASE_DOMAIN=zkwaconnect.in`, add a wildcard DNS record `*.zkwaconnect.in` → your server, and add the wildcard domain on Railway.
- **A partner's own domain:** the partner adds a CNAME to `PARTNER_CNAME_TARGET` (default: the host of `APP_URL`) and clicks Verify. Then add that domain on Railway so it gets HTTPS.
- **Approving partners:** under **Admin → 🤝 Partners**, choose Wholesale (discount %) or Commission (%). Wholesale wallet top-ups appear under Payments for approval, like plan payments.

## 6. WhatsApp Calling (optional)

- Meta requires a **messaging limit of 2,000+** on the number, plus the `calls` webhook field.
- Turn calling on per number under **Calls**. Agents need a browser that allows microphone access (HTTPS) and an open ZKWAConnect tab to hear calls ring.

## 7. Before announcing

- [ ] Every Go-live check is ✅. ⚠️ items are optional.
- [ ] Test email, storage and a WhatsApp code from the checklist page.
- [ ] Sign up as a new customer, connect a test number, sync an approved template, complete a test send through delivery, confirm an inbound webhook event, then reset your password.
- [ ] Set up daily database backups (Railway → Postgres → Backups) and an uptime monitor on `/api/health`.
- [ ] Have the legal pages reviewed by your CA or lawyer. They are a starting point, not legal advice.
