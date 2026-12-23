# Backup and restore runbook

This runbook covers PostgreSQL and MySQL deployments. Each production environment must use one database provider and a tested backup for that provider. Never run restore commands against a production URL during a drill.

## Recovery objectives and ownership

Before launch, the service owner records an approved recovery point objective (RPO), recovery time objective (RTO), database owner, backup operator, and incident commander. The application repository cannot verify provider retention, off-site copies, encryption-key escrow, or restore time. Record those values in the operator's deployment inventory and review them quarterly.

## Backup requirements

1. Take a database backup before every schema migration and on the agreed recurring schedule.
2. Store backups outside the application host and outside the public web root. Encrypt them with the organization's approved encryption tool before transfer; keep encryption keys in an approved secret manager with tested recovery access.
3. Keep the backup checksum, database engine/version, source environment, UTC creation time, schema/migration revision, size, and operator in an access-controlled evidence log. Never put credentials, tokens, or decrypted dumps in the log.
4. Retain at least one recent backup in a separate failure domain. Apply the organization's retention and deletion policy.
5. Alert on missing scheduled backups, non-zero backup command exit, checksum mismatch, and backup age beyond the RPO.

## PostgreSQL backup and restore

Use a least-privilege operator account and password supplied through the approved secret mechanism (`PGPASSWORD` is supported by PostgreSQL command-line tools; do not put a password in shell history or process arguments).

```powershell
pg_dump --format=custom --no-owner --no-acl --dbname="$env:BACKUP_DATABASE_URL" --file="$env:BACKUP_FILE"
Get-FileHash -Algorithm SHA256 $env:BACKUP_FILE
createdb --template=template0 "$env:RESTORE_DATABASE_NAME"
pg_restore --exit-on-error --no-owner --no-acl --dbname="$env:RESTORE_DATABASE_URL" "$env:BACKUP_FILE"
psql "$env:RESTORE_DATABASE_URL" -c 'select count(*) from _prisma_migrations;'
```

The restore target must be a newly created, isolated database. Use `pg_restore --list` to inspect archive contents. Validate migration history, representative tenant records, row counts, and application reads before declaring recovery successful. Remove the disposable database and dump securely after recording the result.

## MySQL backup and restore

Use a protected client option file or another approved secret mechanism. Do not pass the database password with `-pPASSWORD` or expose it in logs. Restore to an isolated MySQL server and use the same database name embedded in the dump's `USE` statements. If restoring under a different name on that server, inspect and deliberately rewrite those statements first.

```powershell
mysqldump --host=$env:BACKUP_DATABASE_HOST --port=$env:BACKUP_DATABASE_PORT --user=$env:BACKUP_DATABASE_USER --single-transaction --routines --triggers --events --hex-blob --no-tablespaces --set-gtid-purged=OFF $env:BACKUP_DATABASE_NAME --result-file=$env:BACKUP_FILE
Get-FileHash -Algorithm SHA256 $env:BACKUP_FILE
mysql --host=$env:RESTORE_DATABASE_HOST --port=$env:RESTORE_DATABASE_PORT --user=$env:RESTORE_DATABASE_USER -e "CREATE DATABASE `$env:BACKUP_DATABASE_NAME` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql --host=$env:RESTORE_DATABASE_HOST --port=$env:RESTORE_DATABASE_PORT --user=$env:RESTORE_DATABASE_USER $env:BACKUP_DATABASE_NAME < $env:BACKUP_FILE
mysql --host=$env:RESTORE_DATABASE_HOST --port=$env:RESTORE_DATABASE_PORT --user=$env:RESTORE_DATABASE_USER $env:BACKUP_DATABASE_NAME -e 'select count(*) from _prisma_migrations;'
```

For an actual restore, review the dump's `CREATE DATABASE`/`USE` statements first. Prefer a dump of the schema and data without a source database name when restoring to a differently named target. Validate migration history, representative tenant rows, foreign-key checks, and normal application reads. Remove the disposable target and dump securely when evidence is captured.

## Incident recovery sequence

1. Declare the incident, record the UTC start, impact, and incident commander. Pause deployment and schema changes.
2. Preserve relevant application, cron, database, and provider logs. Do not overwrite the failed database.
3. Select the newest known-good backup that meets the RPO; verify its checksum and encryption-key access.
4. Restore to an isolated target first. Validate schema/migrations, tenant isolation, and representative reads. If validation fails, stop and choose another backup.
5. Obtain operational approval, then switch the application connection to the validated database using the deployment platform's secret manager. Do not edit tracked environment files with production secrets.
6. Restart workers and web instances, check `/api/health`, sign in with an approved operator account, and verify queue/webhook processing without replaying unsafe external side effects.
7. Confirm cron execution and alert delivery, monitor errors and queue depth, communicate recovery, and record the final RPO/RTO and follow-up actions.

## Scheduler and alert verification

`vercel.json` defines scheduled routes, but deployment logs are the evidence that Vercel ran them. On cPanel, compare configured cron rows with the four routes and schedules in [DEPLOYMENT.md](DEPLOYMENT.md); retain command output outside the public root. Confirm consecutive executions, successful HTTP status, and fresh Super Admin health heartbeat. `meta-token-health` produces tenant in-app notifications for detected connection problems; this is not proof of email delivery. If email or external paging is required, configure and test that integration separately. Set an external monitor for stale heartbeat, non-2xx cron responses, and missed backups.

## Restore drill evidence

Record each drill here (or in the access-controlled operations log): date/time UTC, operator, engine/version, disposable source and target identifiers, backup checksum, restored migration count, fixture validation, elapsed time, cleanup result, and any failures. Use synthetic data only. A successful local disposable drill does not verify production host schedules, backup retention, encryption escrow, or provider-side recovery.

### Local drill completed 2026-12-23

- PostgreSQL 18.6: clean disposable source migrated through all 15 repository migrations; custom-format `pg_dump` archive restored to an isolated disposable database; synthetic organization and all 15 migration rows verified; archive and both databases removed.
- MySQL 5.7.24: clean disposable source migrated through all 15 repository migrations; logical dump restored to a separate disposable database; synthetic organization and all 15 migration rows verified; dump and both databases removed.
- Both drills used local credentials from the ignored environment files without printing or recording secrets. Existing development databases were not changed.
- Production backup schedule, retention, encrypted off-host copy, key recovery, deployed cron execution, and email/external alert delivery remain unverified. Complete the release checklist below with host-console evidence.

### Production release checklist

- [ ] Confirm all four cron jobs are installed on the actual deployment, using its timezone and the same `CRON_SECRET` as the application.
- [ ] Observe two consecutive successful `/api/cron/meta-token-health` executions and a fresh Super Admin health heartbeat; inspect the response for per-tenant failures.
- [ ] Confirm tenant in-app notifications appear for a controlled staging connection-health failure. Test email/external paging independently if configured.
- [ ] Verify automatic backups, retention, off-host storage, encryption, and key escrow in the hosting provider; record the current backup timestamp and checksum.
- [ ] Restore a current encrypted backup to an isolated staging database, validate migration history and tenant data, measure RTO/RPO, and confirm the application can read it.
