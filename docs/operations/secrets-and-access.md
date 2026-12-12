# Secrets and access

## Where secrets live

* A password manager, protected CI environment secrets, or root-only files on the server. **Never** the repository, documents, chat,
  tickets, screenshots or logs. `.env` is git-ignored; `.env.example` lists names only.
* The application needs one secret: the database connection string (`CONSTRUCTOPX_DATABASE_CONNECTION`). Use a **dedicated application login**
  with rights only on ConstructOPX database, separate from the administrator login used for migrations and backups.
* Backup storage uses its own credential that can write backups but cannot read the live data; the application credential cannot reach
  the backups. Keep evidence of both.

## Proving a secret exists without showing it

Record the secret's name, owner, rotation date and a fingerprint (for example the first 8 characters of its SHA-256), never the value.
Check files by owner, mode and size, not by printing them.

## If a credential is exposed

1. Restrict access first (disable the account or firewall the host).
2. Identify what it could reach and since when.
3. Rotate it.
4. Update the stores that hold it (password manager, CI secrets, server files).
5. Restart what uses it.
6. Confirm the old value no longer works.
7. Search the repository, logs and screenshots for other copies. Rotate anything that appeared in a screenshot.

**The retired desktop application's history contains secrets** (a signing key, a database file with accounts, and commented-out
database connection strings with credentials), reachable in git history at commit `93da838` and earlier. Treat them as exposed:
rotate any credential that was ever real, and do not reuse that signing key.

## People and sessions

* Roles are the access model (`docs/business-rules.md`, section 2). Give people the smallest set they need; review the user list monthly.
* Turning off an account, resetting or changing its password, and signing out all end the person's sessions on every device within
  seconds: each session cookie carries a security stamp that changes at those moments, and a copied cookie with the old stamp is refused.
  Administrators can reset a password (the person must change it at next sign-in) but never see a password; nobody can, because only
  salted hashes are stored.
* Sign-in and change-password are rate limited per address (10 a minute by default, `RateLimiting__SignInPerMinute`). Wrong passwords are
  also counted per username and source address: five lock that address (only) for that username for 15 minutes, and 30 wrong passwords
  on one real account in 15 minutes from all addresses put it behind a guard that lets in only addresses that signed in to it in the last
  30 days (kept as salted hashes in `UserKnownAddresses`, the 10 most recent per person). Nothing locks the account itself, so a stranger
  cannot keep the owner out; an administrator's password reset clears everything for that person (`docs/business-rules.md`, section 2).
  **The rate limiter and these counters live in the API process's memory.** That is correct for the single-instance monolith this is
  deployed as; they reset on restart (a restart forgives a few minutes of guesses) and are not shared between instances, so if the API is
  ever scaled out they must move to a shared store first. The address is the
  person's real address because the web server (nginx) takes it only from the proxy in front of it (`CONSTRUCTOPX_UPSTREAM_PROXY`) and the API
  takes it only from the networks in `Proxy__TrustedNetworks`, one hop deep, and refuses to start with a network wider than /8; see
  `docs/operations/deployment.md`. The API must be reachable only through nginx, and the web port is published on `127.0.0.1` by default.
* A session cookie slides for 8 hours of use and is refused 12 hours after it was issued (`Session__AbsoluteLifetimeHours`, default 12), and
  its company must match the person's company in the database. A new password may not be a common one or contain the company name.
* First-time setup outside Development needs a setup code: set `CONSTRUCTOPX_BOOTSTRAP_TOKEN` (`Bootstrap__Token`) to a long random value
  together with `CONSTRUCTOPX_BOOTSTRAP_ENABLED=true`. It is compared in constant time and typed into the first-time setup page. With setup
  switched on and no code set, setup is not offered and the API logs one warning at start. Clear both after the first administrator exists.
* The session keys (`DataProtection__KeysPath`) are secrets too: they decrypt every session cookie. Keep that folder private, persistent
  and backed up with the database; losing it only signs everyone out, but leaking it lets someone forge a session cookie.
* The API connects as the `constructopx_app` login (read and write ConstructOPX tables, nothing else), created by `deploy/sql/create-app-login.sql`.
  The administrator login is used only for migrations, backups and that script. Rotate the application password by running the script
  again with a new `CONSTRUCTOPX_APP_DB_PASSWORD` and restarting the API.
  The script also **denies that login DELETE** on the financial records (cost entries, budget lines, invoices, payments, subcontract records,
  purchase orders, goods receipts, stock movements, payroll runs, change orders, bonds, statutory schedules, worker rates) and on the audit
  trail, plus UPDATE on the audit trail, so a flaw in the application cannot erase them: they are voided or reversed, never deleted. Run it
  again after every release that adds tables (it names tables that do not exist yet and says so).
* **Demo data.** The development seeder uses a published demo password only while the API listens on this machine alone; otherwise it needs
  `Seeding__DemoPassword` or adds nothing. It never runs outside Development.
* **Time clock machines** can be limited to the networks they send from (Administration, Time clocks); the list shows where each last sent
  from. A copied key is then useless from anywhere else.
* **Backups are encrypted** with a public certificate before they leave the database host; the private key is never on the server
  (`docs/operations/backup-and-restore.md`). Keep the private key in the password manager and a second offline copy: without it a backup
  cannot be read, by anyone.

## Repository protection

* `npm run check:secret-hygiene` (also in CI) fails when a tracked file is a key or certificate file, holds a private key block or a
  provider token, or a connection string with a literal password. It reads only files tracked at HEAD.
* **Owner action, not done by code:** turn on GitHub secret scanning and push protection for the repository (Settings, Code security),
  because a pattern list cannot know every provider's token format.
* CI pins every GitHub Action and container image to an exact commit or digest; Dependabot proposes updates weekly. CI also fails on a
  vulnerable NuGet package (direct or transitive) and on a high or critical npm advisory.

## Monthly review

Users and roles; accounts that no longer need access; secrets older than their rotation date; backup credential scope; dependency updates.
