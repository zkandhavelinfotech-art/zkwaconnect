# Deploying ZKWAConnect v4

Every push to `main` runs **.github/workflows/deploy.yml**:

1. **Check & build** – type check + production build. If this fails, nothing is deployed.
2. **Update database schema** – `prisma db push` adds new tables/columns. It **stops** (and blocks the deploy) if a change would delete data, so nothing is dropped automatically.
3. **Deploy** – to every host whose secrets are set (Railway, Vercel, GoDaddy, HostGator). Hosts without secrets are skipped.
4. **Health check** – calls `https://<your-app>/api/health` until it answers.

You can also run it by hand: GitHub → **Actions → Deploy ZKWAConnect v4 → Run workflow** and pick one target.

All secrets/variables go in GitHub → repository **Settings → Secrets and variables → Actions**.

## Which host to use

| Host | Good for | Notes |
|---|---|---|
| **Railway** (recommended) | Production | Always-on server: broadcasts, webhooks, flow delays and cart reminders run continuously. Add a volume for `storage/`. |
| **GoDaddy / HostGator (cPanel Node.js)** | Production on existing hosting | Needs a plan with **Setup Node.js App** + SSH. Passenger may sleep an idle app — add the cron job below so broadcasts keep sending. |
| **Vercel** | Front-end / demo | Serverless: background work runs from Vercel Cron once a minute (**Pro plan**; Hobby runs crons only daily). Uploaded media (template headers, inbox files) is **not** kept between requests — use Railway or cPanel for production. |

Use **one production database** for all hosts you run in parallel. PostgreSQL and MySQL/MariaDB are both supported, but one production environment must use only one provider. GoDaddy/cPanel normally uses MySQL; Railway/Neon normally uses PostgreSQL.

## Shared settings

**Secret**

| Name | Value |
|---|---|
| `DATABASE_URL` | Production PostgreSQL or MySQL URL. Prisma automatically selects the matching canonical schema. |

**Variables** (baked into the browser bundle at build time)

| Name | Example |
|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://watsapp.zkwaconnect.in` |
| `NEXT_PUBLIC_META_APP_ID` | your Meta app ID |
| `NEXT_PUBLIC_META_CONFIG_ID` | WhatsApp-only Embedded Signup configuration ID created for this same environment's Meta app |

Keep development and production Meta app IDs, app secrets, Embedded Signup configuration IDs, and callback URLs paired within their own environments. The Super Admin Meta setup screen records separate attestations in `META_APP_LIVE_CONFIRMED_ID`, `META_TECH_PROVIDER_VERIFIED_ID`, and `META_ADVANCED_ACCESS_APPROVED_ID`; set each to that environment's exact `META_APP_ID` only after checking current evidence in Meta. These are operator attestations, not API verification. Then run the real customer OAuth readiness test from Super Admin > Meta App Setup and confirm the successful login used a non-app-role account. ZKWAConnect records this evidence in PlatformSetting for the exact app; the old `META_APP_CUSTOMER_OAUTH_TESTED_ID` environment flag is ignored. Customer OAuth remains blocked until the three manual app-ID-scoped attestations and successful test match. Without `NEXT_PUBLIC_META_CONFIG_ID` for the same app, existing-account OAuth may work, but new-business Embedded Signup is unavailable. Add the exact OAuth callback shown by Super Admin to that app's Valid OAuth Redirect URIs.

Every host also needs the **runtime variables** from `.env.example` (DATABASE_URL, SESSION_SECRET, ENCRYPTION_KEY, APP_URL, META_*, UPI/GST, …) set **on the host itself** (Railway Variables, Vercel Environment Variables, or a `.env` file in the cPanel app folder). Use the same `ENCRYPTION_KEY` everywhere — it decrypts stored Meta tokens.

`APP_ENV` selects the startup profile when using `npm start`: set `APP_ENV=development` in local `.env` to use local settings and Next dev mode; set `APP_ENV=production` in the hosting environment to load `.env.live` and run production. If unset, `npm start` defaults to production; `npm run dev` defaults to development. Direct host launches of `server.js` always enforce `NODE_ENV=production` and `.env.live`.

## Railway

1. Create a project → **Deploy from GitHub repo is not needed** (the workflow uploads the code) → add an empty service, plus **Postgres** (or use Neon).
2. Service → **Variables**: paste the runtime variables. Service → **Settings → Networking**: generate a domain or add `watsapp.zkwaconnect.in`.
3. Service → **Volumes**: mount a volume at `/app/storage`.
4. Account → **Tokens**: create a project token.
5. GitHub secrets: `RAILWAY_TOKEN`, `RAILWAY_SERVICE_ID` (service → Settings → copy ID). Variable: `RAILWAY_APP_URL` (e.g. `https://watsapp.zkwaconnect.in`).

`railway.toml` sets the build, `npm start`, and the `/api/health` check.

## Vercel

1. Import the repo in Vercel once (or `vercel link` locally) and add the runtime variables under **Settings → Environment Variables**, plus `CAMPAIGN_WORKER=off` and `CRON_SECRET=<long random string>` (Vercel Cron sends it automatically).
2. Turn **off** Vercel's own Git auto-deploy if you only want the workflow to deploy (Settings → Git → Ignored Build Step: `exit 0`).
3. GitHub secrets: `VERCEL_TOKEN` (Account → Tokens), `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (from `.vercel/project.json` after `vercel link`). Variable: `VERCEL_APP_URL`.

`vercel.json` schedules `/api/cron/campaigns` every minute, `/api/cron/meta-token-health` daily at 05:15 UTC, `/api/cron/meta-ads-insights` hourly, and agency report delivery hourly. All routes use `CRON_SECRET` authorization. The Meta token-health job writes a heartbeat visible in Super Admin health and emits tenant notifications for connection problems. The Ads sync updates the selected default account per workspace and records its last-successful-sync timestamp. A schedule in `vercel.json` proves configuration only; after deployment, verify the cron invocation and heartbeat in Vercel function logs and Super Admin health.

## GoDaddy / HostGator (cPanel "Setup Node.js App")

Do this once per host:

1. cPanel → **Setup Node.js App → Create application**: Node.js **20**, mode **Production**, application root e.g. `zkwaconnect`, application URL your domain/sub-domain, startup file **`server.js`**. Save.
2. Copy the **"Enter to the virtual environment"** command shown at the top — the path after `source` (e.g. `/home/USER/nodevenv/zkwaconnect/20/bin/activate`) is `*_NODE_ENV_ACTIVATE`.
3. In the application root create **`.env`** with the runtime variables (File Manager). The workflow never overwrites it.
4. cPanel → **SSH Access → Manage SSH Keys → Generate a new key** (no passphrase), **Authorize** it, and copy the **private key**.
5. Add these cPanel **Cron Jobs** and set `CRON_SECRET` in the app environment. Use the host's actual timezone or select UTC when available. The Meta token-health schedule is 05:15 UTC; convert that time if cPanel uses another timezone.

| Route | Schedule | Purpose |
|---|---|---|
| `/api/cron/campaigns` | Every minute | Process queued campaign work |
| `/api/cron/meta-ads-insights` | Hourly | Sync selected Meta Ads account insights |
| `/api/cron/agency-reports` | Hourly | Deliver due agency reports |
| `/api/cron/meta-token-health` | Daily at 05:15 UTC | Reconcile saved Meta connections and notify tenants |

Example command (change the route and log filename for each row):
`curl --fail --silent --show-error --max-time 200 -H "Authorization: Bearer YOUR_CRON_SECRET" https://YOUR_DOMAIN/api/cron/meta-token-health >> "$HOME/logs/meta-token-health.log" 2>&1`

Keep logs outside the public web root, rotate them, and do not discard all output to `/dev/null` during release verification. Confirm successful timestamps in Super Admin health and inspect the cron response/log for failures. A configured cPanel row is not evidence that the job ran; confirm at least two consecutive executions. The daily token-health job checks configured batches (up to 40 Meta connections and bounded asset lists), so monitor its failure count and duration if tenant volume grows.

GitHub secrets (use the `GODADDY_` or `HOSTGATOR_` prefix):

| Secret | Example |
|---|---|
| `GODADDY_SSH_HOST` | `zkwaconnect.in` or the server IP |
| `GODADDY_SSH_USER` | cPanel username |
| `GODADDY_SSH_KEY` | the private key (whole text, including BEGIN/END lines) |
| `GODADDY_SSH_PORT` | `22` (GoDaddy/HostGator sometimes use `2222`) |
| `GODADDY_APP_DIR` | `/home/USER/zkwaconnect` (application root) |
| `GODADDY_NODE_ENV_ACTIVATE` | `/home/USER/nodevenv/zkwaconnect/20/bin/activate` |

Variable: `GODADDY_APP_URL` (e.g. `https://watsapp.zkwaconnect.in`). Same names with `HOSTGATOR_` for HostGator. For the complete main-domain and two-subdomain mapping, see [GODADDY_DOMAIN_SETUP.md](GODADDY_DOMAIN_SETUP.md).

For a GoDaddy MySQL database, use a URL such as `mysql://CPANEL_USER:ENCODED_PASSWORD@127.0.0.1:3306/CPANEL_DATABASE`. Before the first deployment, import `prisma/schema-mysql.sql` into an empty database or run `npm run db:migrate:mysql`. For later releases, take a backup and run `npm run db:migrate:mysql`; the command refuses destructive changes and never uses `--accept-data-loss`. See [MYSQL_PRODUCTION_SCHEMA.md](MYSQL_PRODUCTION_SCHEMA.md).

Each deploy uploads the build, runs `npm install --omit=dev` inside the app's Node environment, and restarts the app (`tmp/restart.txt`). `.env`, `storage/` and `node_modules` on the server are kept.

## After the first deploy

- Admin → **Meta app setup → Register webhook** (uses `APP_URL`), and set the same URL in your Meta app.
- Open **Admin → 🚀 Go-live checklist** and fix every ❌; see [GO_LIVE.md](GO_LIVE.md) for Meta approval, email, storage and security.
- In production the seed skips the demo account and creates the super admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (or prints a random password). Turn on two-factor sign-in for it.
- `npm run db:push` and the deployment workflow refuse changes that Prisma considers destructive. `npm run db:push:dev` permits data loss and must never point at production.
