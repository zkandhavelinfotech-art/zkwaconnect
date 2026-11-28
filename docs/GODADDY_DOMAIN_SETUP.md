# ZKWAConnect domain setup (local and GoDaddy production)

ZKWAConnect runs as one Next.js/Node.js service. The reverse proxy preserves the
HTTP `Host` header, and `middleware.ts` selects the marketing, client, or API
experience for that hostname.

## Final URL map

| Service | Production | Local development |
|---|---|---|
| Marketing portal | `https://zkwaconnect.in/` | `http://zkwaconnect.local:3005/` |
| SaaS owner dashboard | `https://zkwaconnect.in/admin` | `http://zkwaconnect.local:3005/admin` |
| Client WABA platform | `https://watsapp.zkwaconnect.in/` and `/app` | `http://watsapp.zkwaconnect.local:3005/` and `/app` |
| REST API | `https://watsapi.zkwaconnect.in/api/v1` | `http://watsapi.zkwaconnect.local:3005/api/v1` |
| Swagger | `https://watsapi.zkwaconnect.in/api/swagger` and `https://zkwaconnect.in/api/swagger` | Either local hostname plus `/api/swagger` |

## Local development on Windows

1. Open Notepad **as Administrator**, then open
   `C:\Windows\System32\drivers\etc\hosts` and add:

   ```text
   127.0.0.1 zkwaconnect.local
   127.0.0.1 www.zkwaconnect.local
   127.0.0.1 watsapp.zkwaconnect.local
   127.0.0.1 watsapi.zkwaconnect.local
   ```

2. Use these development values in `.env`:

   ```dotenv
   NODE_ENV=development
   PORT=3005
   APP_URL=http://watsapp.zkwaconnect.local:3005
   NEXT_PUBLIC_APP_URL=http://watsapp.zkwaconnect.local:3005
   NEXT_PUBLIC_API_URL=http://watsapi.zkwaconnect.local:3005/api/v1
   NEXT_PUBLIC_MARKETING_URL=http://zkwaconnect.local:3005
   META_OAUTH_REDIRECT_URI=http://watsapp.zkwaconnect.local:3005/api/meta/oauth/callback
   GOOGLE_OAUTH_REDIRECT_URI=http://localhost:3005/api/auth/callback/google
   ```

3. Start the single service:

   ```powershell
   npm install
   # If DATABASE_URL is PostgreSQL:
   npm run db:switch -- postgres
   # If DATABASE_URL is MySQL/MariaDB, use: npm run db:switch -- mysql
   npm run db:generate
   npm run dev
   ```

   The Prisma provider and `DATABASE_URL` must use the same database engine.

Plain `http://localhost:3005` remains usable, but the `.local` hostnames test the
same domain routing used in production. Meta OAuth and WhatsApp webhooks require
a public HTTPS URL; use a tunnel only for those integrations.

## GoDaddy DNS

In GoDaddy **DNS Management**, point all three names to the public server that
runs Node.js. Do not enter `https://`, ports, or paths in DNS records.

| Type | Name | Value |
|---|---|---|
| `A` | `@` | your server IPv4 address |
| `A` | `watsapp` | the same server IPv4 address |
| `A` | `watsapi` | the same server IPv4 address |
| `CNAME` | `www` | `@` |

If GoDaddy supplies a canonical application hostname instead of a fixed IP, use
`CNAME` records for `watsapp` and `watsapi` pointing to that hostname. Keep the
root domain record in the form supported by that GoDaddy product.

## Production environment

Configure these variables in the GoDaddy application settings or the protected
`.env` file on the server:

```dotenv
NODE_ENV=production
APP_URL=https://watsapp.zkwaconnect.in
NEXT_PUBLIC_APP_URL=https://watsapp.zkwaconnect.in
NEXT_PUBLIC_API_URL=https://watsapi.zkwaconnect.in/api/v1
NEXT_PUBLIC_MARKETING_URL=https://zkwaconnect.in
META_OAUTH_REDIRECT_URI=https://watsapp.zkwaconnect.in/api/meta/oauth/callback
GOOGLE_OAUTH_REDIRECT_URI=https://watsapp.zkwaconnect.in/api/auth/callback/google
```

Also configure the real `DATABASE_URL`, `SESSION_SECRET`, `ENCRYPTION_KEY`, and
Meta credentials from `.env.example`. Never upload development secrets or change
`ENCRYPTION_KEY` after customer Meta tokens have been stored.

## Google OAuth configuration

In Google Cloud Console, open **APIs & Services → Credentials**, select the OAuth
2.0 **Web application** used by `GOOGLE_CLIENT_ID`, and configure both environments:

**Authorized JavaScript origins**

```text
http://localhost:3005
https://watsapp.zkwaconnect.in
```

**Authorized redirect URIs**

```text
http://localhost:3005/api/auth/callback/google
https://watsapp.zkwaconnect.in/api/auth/callback/google
```

The values are exact and case-sensitive: do not use HTTPS for localhost, do not
use port 3000 or 3002 when the app runs on 3005, and do not add a trailing slash. Local
settings are available in `.env.development.example`; live GoDaddy settings are
in `.env.production.example`.

To permit sign-in from any Gmail account, set the OAuth consent screen audience
to **External** and publish the app to **In production**. While the consent screen
is in Testing, only email addresses added under **Test users** can sign in.

## GoDaddy VPS / server with Nginx (recommended)

1. Upload the application and run `npm install --omit=dev`, `npm run build`, and
   `npm start`. The service listens on the platform's `PORT`, or port 3000 by
   default. The repository's `ecosystem.config.js` uses port 3002 when PM2 is
   used.
2. Install `nginx.conf` as the site configuration. It routes the main domain and
   both subdomains to the same Node service while preserving `Host`.
3. Enable HTTPS for all names. With Certbot on a compatible Linux VPS:

   ```bash
   sudo certbot --nginx -d zkwaconnect.in -d www.zkwaconnect.in -d watsapp.zkwaconnect.in -d watsapi.zkwaconnect.in
   ```

4. Reload Nginx, then verify the URLs in the table above.

## GoDaddy shared hosting / cPanel Node.js

The hosting plan must provide **Setup Node.js App** (Passenger) and allow all
three domains to reach the same application. Create the Node.js 20+ application
with `app.js` as the startup file and the repository directory as its application
root. Map the main domain and both subdomains to it, preserving the original host.

If the plan permits only one application URL and does not permit reverse proxy or
additional domain mappings, one Node process cannot receive all three hostnames.
In that case ask GoDaddy to enable the mappings, or use a GoDaddy VPS. Do not use
three unrelated static document roots; this application requires the Node server.

After changing environment variables in cPanel, click **Restart Application** or
touch `tmp/restart.txt`.

## Production checks

```text
https://zkwaconnect.in/
https://zkwaconnect.in/admin
https://zkwaconnect.in/api/swagger
https://watsapp.zkwaconnect.in/
https://watsapp.zkwaconnect.in/app
https://watsapi.zkwaconnect.in/
https://watsapi.zkwaconnect.in/api/swagger
https://watsapi.zkwaconnect.in/api/health
```

The API root should return JSON. Swagger should render interactive API docs.
Unauthenticated `/app` and `/admin` requests should redirect to their respective
login pages.
