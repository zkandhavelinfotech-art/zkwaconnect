# MySQL/MariaDB production database release

ZKWAConnect keeps these two Prisma models structurally identical:

- `prisma/schema.prisma` — PostgreSQL development/staging
- `prisma/schema.mysql.prisma` — GoDaddy/cPanel MySQL or MariaDB production

`npm run db:validate:schemas` fails in CI if models, fields, relations, indexes, or native lengths drift.

## What schema synchronization does and does not do

`npm run db:migrate:mysql` safely adds the tables, columns and indexes required by the MySQL schema. It does not use `--accept-data-loss`, does not seed accounts, and does not remove existing customer records.

It **does not copy PostgreSQL development data into production MySQL**. Production tenant, message, payment and WABA data must stay in its production database. If data must be migrated for an initial launch, take an approved, encrypted, one-time migration plan with backups, field mapping, dry-run counts, foreign-key validation and owner approval. Never point a local development environment at the live customer database just to copy data.

## GoDaddy/cPanel deployment procedure

1. In phpMyAdmin, export a complete backup of the live database. Confirm it can be downloaded and restored in a non-production database.
2. In **cPanel → Setup Node.js App → Environment variables**, set `DATABASE_URL` and the other required runtime variables, then restart the app. A file named `.env.production.example1` is not loaded automatically by Node.js, Next.js, or dotenv. Keep production credentials out of Git and example files. If you use a file for a one-time CLI migration, explicitly select it as shown below.
3. Upload the release, install dependencies, then run:

   ```bash
   DOTENV_CONFIG_PATH=.env.production.example1 npm run db:check:mysql
   DOTENV_CONFIG_PATH=.env.production.example1 npm run db:migrate:mysql
   DOTENV_CONFIG_PATH=.env.production.example1 npm run db:check:mysql
   ```

4. Restart the Node.js application.
5. Sign in as Super Admin and open `/admin/database`. Every field should be green.
6. Test: admin login, client login, Google login, a WABA status view, and a read-only customer record before accepting production traffic.

Run those commands from **GoDaddy Terminal on the production host**, in the app directory and with the app's Node.js environment active. `localhost` is relative to the machine running the command. Running them on a PC or a different host would target that machine's own MySQL server, not GoDaddy. If the cPanel Node.js environment already exports `DATABASE_URL`, omit the `DOTENV_CONFIG_PATH=...` prefix. Encode reserved URL characters in the password (for example `!` as `%21`, `;` as `%3B`, `=` as `%3D`); alternatively use the `/setup` page's separate MySQL fields, which accept a raw password.

For a new, empty database, either run `db:migrate:mysql` on the production host, or import `prisma/schema-mysql.sql` once in phpMyAdmin, then complete `/setup` to seed plans and create the initial owner. Do not import the full schema over an existing database.

## First production installation (no existing administrator)

The first install intentionally does **not** require an existing administrator session. It is protected by a one-time environment secret so a public visitor cannot create the platform owner account.

1. Set `DATABASE_URL` to the live MySQL/MariaDB connection in GoDaddy's protected environment.
2. Generate a random value of at least 32 characters and set it as `INITIAL_SETUP_TOKEN` in the same protected environment. Do not put this value in Git, client JavaScript, or an email.
3. Optionally set `OWNER_NAME` and `SUPER_ADMIN_EMAIL` to prefill the form. `SUPER_ADMIN_PASSWORD` can be used as a protected server-side value; it is never returned to the browser and is bcrypt-hashed before storage. Remove `INITIAL_SETUP_TOKEN` and `SUPER_ADMIN_PASSWORD` from the production environment after setup completes.
4. Ensure each environment variable appears only once in the production environment, then deploy and restart the Node.js application. Open `https://zkwaconnect.in/setup`.
5. Enter the installation key and confirm the first Super Admin name, email, and password. The installer applies the non-destructive MySQL schema, seeds the platform plans, and creates the Super Admin and company workspace.
6. Sign in at `/admin/login`. The setup page automatically locks after the first Super Admin exists; database status thereafter is available only at `/admin/database` to authenticated administrators.

If the hosting account prevents a web process from running the Prisma CLI, use the command-line procedure above instead: run `npm run db:migrate:mysql`, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` as protected environment variables, then run `npm run db:seed`.

## Current release fields checked

| Release | MySQL fields/table |
| --- | --- |
| Business App Coexistence | `onboardings.coexistenceStatus`, `coexistenceCheckedAt`, `coexistenceSyncStatus` |
| Session management | `sessions.lastSeenAt` |
| Public API idempotency | `api_idempotency_keys` |

## Rollback

Do not manually drop production columns to roll back application code. Restore from the verified phpMyAdmin backup only when a release owner approves it and the rollback plan has been tested. The application deploy should be rolled back first.
