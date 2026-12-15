# Deployment

One immutable image per approved commit, deployed by exact commit id. Images: `constructopx-api:<sha>` (`src/ConstructOPX.Api/Dockerfile`) and
`constructopx-web:<sha>` (`deploy/web/Dockerfile`). `deploy/docker-compose.yml` runs SQL Server, the API and the web server.

> **Verification status.** CI runs on reviewable code PRs and by manual dispatch. The `compose-smoke` job in
> `.github/workflows/ci.yml` uses the tested migration script, a temporary database and the application login.
> It builds and starts both tagged images. Then
> `scripts/smoke-compose.sh` checks the health endpoints, the web app, its version marker and an API call through the web proxy. Verify
> the `compose-smoke` result for the exact release SHA before deploying, and run
> `scripts/smoke-compose.sh` once against your own deployment (`scripts/smoke-compose.sh http://127.0.0.1:8080 <sha>`). The API, the migrations
> and the health endpoints were also run and tested directly (see [Testing](../development/testing.md#github-actions)).

## Topology

```
client ──TLS──> reverse proxy / load balancer ──> web (nginx: static files, /api and /health proxied) ──> api (:8080) ──> SQL Server
```

* TLS ends at the proxy, which **must send `X-Forwarded-Proto`** so the API issues `Secure` cookies and anti-forgery tokens, and
  `X-Forwarded-For` so the sign-in rate limiter and the activity log see the person's address, not the proxy's. Two settings say who may
  be believed, and both default to the bundled compose layout:
  * nginx trusts those headers only from the proxy's address, `CONSTRUCTOPX_UPSTREAM_PROXY`. Compose defaults it to the stack's own
    private network (`CONSTRUCTOPX_SUBNET`), because a proxy on the same host connects from that network's gateway; the web port is
    published on `127.0.0.1` only (`CONSTRUCTOPX_WEB_BIND`), so the proxy is the only way in. A proxy in another container or on
    another machine: set it to that proxy's address, and set `CONSTRUCTOPX_WEB_BIND=0.0.0.0` only if the proxy is on another machine.
    Never publish the port beyond this host while the default is in place: set `CONSTRUCTOPX_UPSTREAM_PROXY=127.0.0.1` first, or
    anyone who can reach the port could state any address as their own. With the wrong value every person looks like one address:
    they share one sign-in allowance, and `/health/ready` and `/health/version` answer the internet. `scripts/smoke-compose.sh` checks it.
  * The API trusts forwarded headers only from the networks listed in `Proxy__TrustedNetworks` (comma separated; compose sets it to the
    private subnet `CONSTRUCTOPX_SUBNET`, default `172.30.84.0/24`, where the web container lives). It honours one hop only. With the list
    empty the headers are ignored and the address is the connection's. The API refuses to start when an entry is malformed or wider than
    /8 (IPv4) or /16 (IPv6), so "trust everyone" cannot be configured by accident.
* Only the web container publishes a port. The API and the database are on the private network; SQL Server is never exposed. **The API
  must stay reachable only through nginx**: it takes the client address from the one value nginx sets, so a client that could reach the
  API directly could choose its own address and slip past the rate limiter.
* `/health/live` is public. `/health/ready` and `/health/version` (database state, release id) answer only inside the private
  network; check them from the host or a monitor, not from the internet.
* Run one API instance. The request rate limits and first-time setup lock are process-local. See
  [Secrets and access](secrets-and-access.md) for the remaining requirements before scaling the API out.

## First installation

1. Copy `.env.example` to `.env` and replace every `REPLACE-ME` (a copy that was never edited refuses to start). Two passwords: the SQL
   Server administrator (`CONSTRUCTOPX_DB_PASSWORD`, for migrations and backups only) and the API's own login (`CONSTRUCTOPX_APP_DB_PASSWORD`).
2. `docker compose -f deploy/docker-compose.yml up -d sql db-init`: starts SQL Server, then creates the `ConstructOpx` database and the
   `constructopx_app` login (read and write the tables, no schema changes; `deploy/sql/create-app-login.sql`). The backup folder on the host
   (`CONSTRUCTOPX_BACKUP_HOST_DIR`, default `/var/backups/constructopx`) must exist and be private; see `docs/operations/backup-and-restore.md`.
3. Apply the reviewed migration script as the administrator (`docs/operations/database-and-migrations.md`), then **run `db-init` again**
   (`docker compose -f deploy/docker-compose.yml run --rm db-init`): it denies the application login the right to delete or rewrite the
   financial records and the audit trail, and it can only do that for tables that exist. Run it after every release that adds tables.
4. Set `CONSTRUCTOPX_BOOTSTRAP_ENABLED=true` and a long random `CONSTRUCTOPX_BOOTSTRAP_TOKEN` (the setup code), `docker compose -f
   deploy/docker-compose.yml up -d --build`, open the site, enter the setup code and create the company and first administrator, then set
   the first back to `false`, clear the code and restart the API. With no code, setup is not offered at all.
   **Open the site through its `https` address** (the TLS proxy in front of the web container, which must send `X-Forwarded-Proto`).
   Over plain `http` the page loads, but sign-in, setup and every save are refused with "Open the secure address", because the
   session and anti-forgery cookies are issued over `https` only.
5. Decide which paid features to offer. A new company starts with the core tools (projects, budget and costs, dashboard, workers,
   tasks, documents, administration). Purchasing, Stock, Payroll, Billing, Subcontracts, Planning, Shop and Cash stay closed, and the
   subscription page shows "Price pending", until the operator sets a monthly price and payment instructions: copy
   `deploy/api.env.example` to `deploy/api.env`, fill it in and restart the API. (The optional file needs Docker Compose 2.24 or later.) A company then requests a plan on Administration >
   Subscription, and the operator confirms the payment with `confirm-plan`
   ([subscriptions runbook](modular-subscriptions.md#confirm-an-offline-payment)). Nothing is charged or switched on automatically.

## Release steps

1. **Pick the approved commit** and record its full SHA. A passing PR validates the tested tree. Its temporary merge
   SHA can differ from the squash commit. For a direct change, a different tree or missing release-SHA evidence,
   run the CI workflow manually on the intended ref and verify that the successful run used the exact release SHA.
2. **Build** both images tagged with the SHA (`--build-arg CONSTRUCTOPX_RELEASE_SHA=<sha>`); the API reports the SHA at `/health/version`, the
   web server at `/version.json`.
3. **Back up** the database. If the release has a migration, block application writes and device intake before applying the reviewed
   script ([Database and migrations](database-and-migrations.md)).
4. **Start the candidate** (`CONSTRUCTOPX_RELEASE_SHA=<sha> docker compose -f deploy/docker-compose.yml up -d --no-build`).
5. **Check**: `GET /health/live` 200; `GET /health/ready` 200 (`database: ok`, `migrations: current`); `GET /health/version` shows
   the SHA you deployed, and so does `/version.json` on the web server. A deploy is healthy only when both report the commit that was
   deployed.
6. **Restore traffic and smoke test** the verified candidate: sign in, open the dashboard, open a project.
7. **Record**: SHA, who approved, when (UTC), the migration decision, and the previous tags for rollback.

## Rollback

Keep the previous image tags. If readiness or version checks fail, keep application writes and device intake blocked. Start an
earlier image only for diagnostics against the migrated database. Its health and version checks can run while traffic stays blocked.
Resume traffic only after a compatible roll-forward or a verified reconciliation with a compatible release. In particular, an earlier
image can void attendance without clearing settled scans, leaving them missing from time clock review.
Record the rollback and its verification status in the release record. [Database and migrations](database-and-migrations.md)

The sign-in migration retains `Users.FailedSignInCount` and `Users.LockedUntilUtc` for the previous image.
A named zero default on the legacy non-null failure count lets the new image create users without writing that column.
The database Down migration can remove the compatibility default and the new sign-in table and column only while no addresses have
been recorded there. It preserves both legacy columns and their values.

## Configuration

Everything comes from environment variables (see `.env.example`); nothing secret is in the image or the repository.
`CONSTRUCTOPX_DATABASE_CONNECTION`, `CONSTRUCTOPX_RELEASE_SHA`, `Bootstrap__Enabled` (turn on only for first-time setup, then off), `Bootstrap__Token` (the setup code, required outside Development),
`Session__AbsoluteLifetimeHours` (default 12), `RateLimiting__DeviceAddressRequestsPerMinute` (default 600),
`PasswordHashing__Iterations`, `RateLimiting__SignInPerMinute`, `Security__RequireSecureCookies` (leave true outside local HTTP),
`Proxy__TrustedNetworks` (the networks whose forwarded headers are believed, see Topology), `Seeding__DemoPassword` (Development demo data only),
`DataProtection__KeysPath` (a persistent private folder for the session keys: compose mounts the `api-keys` volume there; without
it, every restart signs everyone out and the API logs a warning. With more than one API instance, point them all at one shared folder).
`FileStorage__RootPath` (a persistent private folder for uploaded project documents: compose mounts the `api-files` volume at
`/var/lib/constructopx/files`; empty means file storage is not set up, uploads are refused in plain words and people add links instead.
With more than one API instance, point them all at one shared folder), `FileStorage__MaxFileMegabytes` (default 25),
`FileStorage__AllowedExtensions` (optional, narrows the built-in list) and `FileStorage__UploadsEnabled` (default true; set false to stop
uploads in an emergency, files already stored still download). The Administration > System readiness page shows whether file storage works.
The bundled web container (`deploy/web/nginx.conf`) accepts requests up to 2 MB everywhere except the two upload routes (a new document
and a new version), which accept up to 26 MB so that the default 25 MB file fits. **If you raise `FileStorage__MaxFileMegabytes`, raise
`client_max_body_size` on that upload location to the new limit plus 1 MB**, or nginx refuses a large file with its own error page before the
API can explain. A load balancer in front of the web container may have its own request-size limit that needs the same change.
`Subscriptions__MonthlyMinor__<feature>`, `Subscriptions__Instructions` and `Subscriptions__Bundles__*` (the prices and payment
instructions of the paid features; set them in `deploy/api.env`, which compose passes to the API when it exists. With none set, no
company can add a paid feature. See [the subscriptions runbook](modular-subscriptions.md#configure-the-operator-service)).
First-time setup: set `CONSTRUCTOPX_BOOTSTRAP_ENABLED=true` and `CONSTRUCTOPX_BOOTSTRAP_TOKEN`, start, open the site, enter the setup code, create the
company and first administrator, then set the first back to `false`, clear the code and restart.

## Scaling and cost

Scale on a measured trigger (sustained CPU or memory pressure, slow requests, a database near its limits), and write the trigger down.
Do not change the database engine and the host in the same step.
