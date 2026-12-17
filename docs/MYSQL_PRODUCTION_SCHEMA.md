# MySQL production schema

ZKWAConnect supports PostgreSQL for development/hosted deployments and MySQL or MariaDB for GoDaddy/cPanel production. Both Prisma schemas contain the same models, fields, relations, indexes, defaults and supported native lengths.

## Canonical files

- `prisma/schema.prisma` — PostgreSQL.
- `prisma/schema.mysql.prisma` — MySQL/MariaDB.
- `prisma/schema-mysql.sql` — complete MySQL bootstrap DDL for an empty database, generated from the MySQL Prisma schema.
- `prisma/manual-migrations/` — reviewed incremental SQL for an existing production database when a manual phpMyAdmin update is required.

`prisma.config.ts` selects the schema from `DATABASE_URL`. Local commands load `.env` by default. To target another environment, set `DOTENV_CONFIG_PATH` explicitly (for example, `.env.live`). A URL beginning with `mysql://` uses the MySQL schema; `postgres://` or `postgresql://` uses PostgreSQL. No schema file is copied over another one.

## Local database synchronization

Schema validation compares the PostgreSQL and MySQL Prisma definitions; it does not update either database. Each local database must be synchronized separately:

- PostgreSQL: configure a local PostgreSQL URL in `.env`, then run `npm run db:push`.
- MySQL/MariaDB: set `DATABASE_URL` to a local MySQL URL (such as `localhost`) and run `npm run db:migrate:mysql`. Do not use `.env.live` for a local sync.

The MySQL migration command selects the MySQL schema and refuses destructive changes. For local MySQL, use a disposable development database and review any rejected schema changes before applying a specific SQL patch. `npm run db:validate:schemas` confirms that the two schema files match, but does not prove that either database is up to date.

## Before every production update

1. Use a controlled maintenance window if the change affects large tables.
2. Create a complete cPanel/phpMyAdmin database backup and verify that it can be downloaded.
3. Confirm the **GoDaddy Node.js app environment** contains the production MySQL URL. An arbitrarily named file such as `.env.production.example1` is not automatically loaded by the app or the migration commands:

   ```env
   DATABASE_URL=mysql://CPANEL_USER:URL_ENCODED_PASSWORD@localhost:3306/CPANEL_DATABASE
   ```

4. Validate both provider schemas:

   ```bash
   npm run db:validate:schemas
   ```

5. Check connectivity without printing the password:

   ```bash
   npm run db:check:mysql
   ```

## Empty database

Choose one method:

```bash
DOTENV_CONFIG_PATH=.env.production.example1 npm run db:migrate:mysql
```

Run this in GoDaddy Terminal on the production host. The `DOTENV_CONFIG_PATH` prefix is only needed if the credentials exist in that specially named file; it tells dotenv which file the CLI should load. For credentials entered in cPanel's Node.js App environment, run `npm run db:migrate:mysql` without the prefix. A localhost database connection from a developer machine is a different database.

Or select the empty database in phpMyAdmin and import `prisma/schema-mysql.sql` once. Do not import the complete bootstrap file over a populated database.

## Existing production database

After the backup, run:

```bash
npm run db:migrate:mysql
```

This validates and generates the client from `schema.mysql.prisma`, then runs `prisma db push` without `--accept-data-loss`. Prisma stops instead of forcing a destructive conversion. If it stops, review the proposed change and create a specific incremental SQL migration; never rerun with `--accept-data-loss` against production.

Use a file in `prisma/manual-migrations/` when SSH is unavailable and the update must be applied in phpMyAdmin. Such files are incremental and must be reviewed and run only for the release they name.

## Initial platform data

Schema synchronization does not create shared credentials. On a new installation only, configure `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`, then run:

```bash
npm run db:seed
```

Customer accounts are created through registration or SaaS administration.

## Release verification

After updating the schema:

```bash
npm run typecheck
npm run build
```

Restart the cPanel Node.js application and verify `/api/health`, owner registration, admin login, Meta connection, inbox loading and one test template message.
