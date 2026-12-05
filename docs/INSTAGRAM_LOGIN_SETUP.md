# Direct Instagram Login Setup

ZKWAConnect supports both Facebook Login for Page-linked Instagram accounts and the Instagram API with Instagram Login for professional accounts that are not linked to a Facebook Page.

## Server environment

Set the Instagram product credentials in the Node.js environment:

```dotenv
INSTAGRAM_APP_ID=your-instagram-app-id
INSTAGRAM_APP_SECRET=your-instagram-app-secret
INSTAGRAM_OAUTH_REDIRECT_URI=https://zkwaconnect.in/api/instagram/oauth/callback
```

For local development, the app automatically uses:

```text
http://localhost:3002/api/instagram/oauth/callback
```

Add both redirect URLs to the Instagram Login product's allowed OAuth redirect URIs in Meta. The production URI must match `INSTAGRAM_OAUTH_REDIRECT_URI` exactly.

## Meta App Dashboard

1. Add and configure **Instagram API with Instagram Login**.
2. Enable `instagram_business_basic` and `instagram_business_manage_messages`; request the required Advanced Access for real client accounts.
3. Configure the Instagram webhook object, subscribe to the `messages` field, and use `https://zkwaconnect.in/api/webhooks/whatsapp` as the callback URL with the existing `META_VERIFY_TOKEN`.
4. Ensure the app's privacy policy, data deletion instructions, and review screencast cover connecting an Instagram professional account and replying to its DMs.

## Database update

Apply exactly one migration for the active database before deploying the new code:

- PostgreSQL: `prisma/manual-migrations/20261205_instagram_login_postgres.sql`
- MySQL: `prisma/manual-migrations/20261205_instagram_login_mysql.sql`

Then regenerate the Prisma Client and restart the Node.js app. The migration makes the Facebook Page columns optional and adds the Instagram connection type; existing Page-linked connections remain `FACEBOOK_LOGIN`.
