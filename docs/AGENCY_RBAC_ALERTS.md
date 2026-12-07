# Agency team access and alerts

## Database update

The app selects one database engine per deployment using `DATABASE_URL`. Keep each deployment on its matching Prisma schema and apply the agency migrations below once, in order. Do not run MySQL SQL against PostgreSQL or vice versa.

| Change | PostgreSQL | MySQL / MariaDB |
| --- | --- | --- |
| Client monthly ads budget | `prisma/manual-migrations/20261207_agency_ads_budget_postgres.sql` | `prisma/manual-migrations/20261207_agency_ads_budget_mysql.sql` |
| Google Ads connection | `prisma/manual-migrations/20261207_google_ads_connections_postgres.sql` | `prisma/manual-migrations/20261207_google_ads_connections_mysql.sql` |
| Scheduled reports | `prisma/manual-migrations/20261207_agency_report_schedules_postgres.sql` | `prisma/manual-migrations/20261207_agency_report_schedules_mysql.sql` |
| Team roles, scopes, alerts and invitations | `prisma/manual-migrations/20261207_agency_rbac_postgres.sql` | `prisma/manual-migrations/20261207_agency_rbac_mysql.sql` |
| SaaS agency and ad-account plan limits | `prisma/manual-migrations/20261207_commercial_saas_limits_postgres.sql` | `prisma/manual-migrations/20261207_commercial_saas_limits_mysql.sql` |

For an existing deployment, run the matching SQL files once each. For a new MySQL database, `prisma/schema-mysql.sql` is the complete bootstrap schema. PostgreSQL deployments use `prisma/schema.prisma`; MySQL / MariaDB deployments use `prisma/schema.mysql.prisma`.

## Roles

The existing platform Super Admin remains managed through the admin role. Agency team roles are Agency Owner (`OWNER`), Agency Admin, Campaign Manager, Marketing Executive, and Client / Read-only User. Permissions can be reduced per member; changing a role resets custom permissions to that role's defaults. The Owner cannot be removed from the agency team.

Members can be assigned client workspaces and Meta / Google advertising account IDs. A null client or account scope means all clients/accounts within that member's other scope; an empty list denies access. Read-only users must be assigned at least one client. Campaign and report APIs enforce these scopes.

Team invitations are email links that expire after seven days. Invitees must be signed in with the invited email address to accept. Configure the app's existing SMTP settings before inviting team members or enabling email alerts.

## Alert delivery

Agency alerts appear in **Partner → Team & alerts** and are also visible to the customer's own workspace notification bell. Per-member email alerts use saved alert preferences.

Current triggers include Meta / Google connection issues, campaign pause or Meta disapproval, low campaign CTR, monthly client budget thresholds and unusual spend, WhatsApp delivery failures, WhatsApp template approval/rejection, and WhatsApp phone quality/name updates. Monthly budget checks run when the Ads overview is loaded with **This month** selected. Scheduled reports continue through the existing hourly `agency-reports` cron.
