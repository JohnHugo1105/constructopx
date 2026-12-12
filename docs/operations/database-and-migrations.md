# Database and migrations

SQL Server 2022 with EF Core 10. The schema changes only through **migrations** (one model, one history in
`__EFMigrationsHistory`). Production never creates or alters tables any other way.

## Adding a migration (developers)

```bash
dotnet tool restore
dotnet ef migrations add <Name> --project src/ConstructOPX.Infrastructure --startup-project src/ConstructOPX.Api --output-dir Persistence/Migrations
dotnet ef migrations has-pending-model-changes --project src/ConstructOPX.Infrastructure --startup-project src/ConstructOPX.Api   # must say none
```

Rules:
* **Additive first.** Add the column or table in one release; make code depend on it in the next; remove old things last. A new
  required column gets a default or is filled in the same migration.
* Review the generated `Up` **and** `Down`. A `Down` that would lose data must refuse to run once dependent data exists.
* If upstream added a migration while you worked, delete your unapplied migration and add it again so its timestamp and the model
  snapshot follow upstream's.
* CI fails when the model has changes without a migration, and applies all migrations to an empty database in the integration tests.

## Applying a migration to a real database

Production applies a **reviewed script**, not `Database:MigrateOnStartup` (which exists for development and tests only):

```bash
dotnet ef migrations script --idempotent --project src/ConstructOPX.Infrastructure --startup-project src/ConstructOPX.Api -o artifacts/migrate-<release>.sql
```

1. **Review the script** (the diff of the schema, any data statements) and attach it to the release record.
2. **Take a verified backup** (`scripts/backup-database.sh`) and confirm the restore check passed recently.
3. Block application writes and time-clock device intake before the migration window. Stop the API or isolate it from public and
   device traffic. Apply the script with `sqlcmd -I -b -i artifacts/migrate-<release>.sql -d <database>`. **`-I` is required**: the schema has filtered
   unique indexes, and without it `sqlcmd` fails with "CREATE INDEX failed because the following SET options have incorrect settings:
   'QUOTED_IDENTIFIER'". The script is idempotent: applying it again changes nothing. (Verified on 1 Nov 2026 after the last model change: a fresh SQL Server 2022
   database got 43 tables with 63 foreign keys plus the migration history, and a second run was a no-op.)
4. If the release added tables, run the `db-init` step again so the application login is denied delete on the new financial tables
   (`deploy/sql/create-app-login.sql`, see `docs/operations/secrets-and-access.md`).
5. Start the new API while traffic is blocked. Verify that `GET /health/ready` reports `migrations: current` and that the version
   matches the reviewed release. Restore traffic once the API and schema are verified together.
6. Record: release id, script name, who applied it, when, the backup it follows.

Starting the previous image leaves the migrated schema in place. Keep application writes and device intake blocked throughout
earlier-image diagnostics, including sign-in, which writes audit data. Resume traffic only after a compatible roll-forward
or a reviewed and verified reconciliation with a compatible release. An earlier image can void attendance without updating
`TimePunches.Settled`, concealing scans waiting for review. If the earlier image accepted writes, reconcile scan settlement
from recorded attendance before resuming service. Check that scans whose last live attendance was voided reappear in review.

A separate database rollback uses a reviewed Down script with traffic still blocked. The December audit migrations refuse rollback
when it would drop reopening evidence, sign-in or device address data, device network settings, create request IDs, or 13th-month
earlier-payment amounts (including on voided lines). The payroll migration also refuses rollback when the old unique worker-year
index cannot be restored. Scan settlement and draft-year markers are derived and their Up migration rebuilds them from source records.
If a guard refuses rollback, keep the schema and prefer a corrective migration. Restore the pre-migration backup only as a last resort,
with explicit acceptance of the data written since the backup.

## Data fixes

No ad-hoc `UPDATE` or `DELETE` against production. A correction is a feature (void, reverse, archive) or a reviewed migration with a
backup taken first. Financial records are voided with a reason, never edited in place or deleted. Retention purges do not exist; adding
one needs an explicit retention and legal-hold decision.

## Local development database

Keep the checked-in migration chain intact. Apply new migrations to a disposable copy of an older database to verify
upgrades, and use a fresh database to verify the entire chain.

`docker compose -f deploy/docker-compose.yml up -d sql`, then run the API in Development: until the first migration exists it creates
the schema from the model; afterwards it applies migrations at start (`Database:MigrateOnStartup`). Reset by dropping the database;
never reset a shared or production database.
