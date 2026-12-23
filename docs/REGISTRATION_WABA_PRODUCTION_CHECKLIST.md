# Registration and WABA production checklist

The application intentionally refuses production credential registration when SMTP or Turnstile is missing. `/api/health` reports `readyForOnboarding` and the readiness of Google, Meta and owner-email verification.

## Google owner sign-in

- Use an OAuth **Web application** client.
- Authorized JavaScript origin: `https://watsapp.zkwaconnect.in`
- Authorized redirect URI: `https://watsapp.zkwaconnect.in/api/auth/callback/google`
- Set the audience to **External** and publishing status to **In production**.
- Configure `zkwaconnect.in` as an authorized domain and publish the support email, homepage, privacy-policy and terms links.
- Keep separate Google projects/clients for localhost and production.
- The deployment checklist probes whether Google accepts the configured ID/secret pair using an intentionally invalid one-time code; this does not verify an actual user sign-in. Complete a real staging sign-in and register the exact callback in the matching Google Web client.

## Meta customer onboarding

- The owning Meta business must pass Tech Provider access verification.
- The app must be Live and have Advanced Access for `whatsapp_business_management` and `whatsapp_business_messaging` (plus `business_management` where used).
- Create separate development and production Meta apps, each with its own matching app secret, callback, activation/review state, and WhatsApp-only Embedded Signup configuration. Put each configuration ID in that environment's `NEXT_PUBLIC_META_CONFIG_ID`.
- Start with WhatsApp permissions. Request Ads/Instagram permissions only when those products are enabled.
- Confirm Live mode, Tech Provider verification, and Advanced Access for each required permission in Meta, then record those app-ID-scoped manual attestations in Super Admin → Meta App Setup. Meta does not expose these gates through the app credentials API.
- Test login and portfolio/WABA selection with a customer Facebook user who is not an app role. Then confirm the actual test in Super Admin ? Meta App Setup. The OAuth test evidence is stored in PlatformSetting for the exact app and cannot be replaced with a manually set environment flag.
- OAuth callback: `https://watsapp.zkwaconnect.in/api/meta/oauth/callback`
- Webhook callback: `https://watsapp.zkwaconnect.in/api/webhooks/whatsapp` (use the deployed app domain)
- Set a unique `META_VERIFY_TOKEN` and subscribe the required WhatsApp fields.
- Set `META_AGENCY_BUSINESS_ID` to the verified ZKWAConnect Tech Provider portfolio. Migration is disabled when it is absent.

## GoDaddy deployment

1. Back up the production database.
2. Set every value in `.env.production.example`; never deploy placeholder secrets.
3. Synchronize the MySQL schema with `prisma/schema.mysql.prisma`. For an existing pre-registration database, review and run `prisma/manual-migrations/20261128_registration_security_mysql.sql` exactly once.
4. Generate the MySQL Prisma client, build, restart Passenger/PM2 and request `/api/health`.
5. Do not open registration until `readyForOnboarding` is `true`.
6. Test one credential signup, email verification, Google sign-in, WhatsApp Embedded Signup, template sync, test send through delivery, inbound webhook, migration precheck, support ticket and admin resolution using non-production test assets.

## Migration safety

- The API always derives the organization from the authenticated active workspace; the browser cannot choose a tenant ID.
- Existing-provider applications are not removed automatically.
- The owner must explicitly authorize the migration and choose a non-repeating six-digit PIN.
- A phone and WABA already claimed by another workspace are rejected.
- Remove old-provider access only after inbound/outbound message tests pass and only through an audited administrator procedure.
