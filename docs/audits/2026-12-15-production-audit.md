# ConstructOPX production audit, 15 Dec 2026

State of `main` at commit `564a7f9` (after "Add modular subscriptions and integrated shop operations", #15). This audit asked one
question: **is what the product says it does true on a version served the way production serves it?** Every claim below was checked
on a running system, not only by reading code: the production Docker Compose stack (SQL Server, least-privilege login, API in
`Production`, nginx web container) plus five private Development instances with the demo company, driven over HTTP as every role and
in a browser at phone width.

The [12 Dec audit](2026-12-12-product-audit.md) listed 91 items. This one re-checks the ones that could be re-checked live, and lists
what is new. Each finding says whether this pull request fixes it.

## Summary

**The money is right.** Every worked example in the README and `docs/business-rules.md` that was tried (VAT splits, billing with a
down payment and a price-cutting change order, subcontract claims, committed cost, earned value, the S-curve, payroll with premiums,
statutory deductions and 13th-month pay) was reproduced to the centavo against an independent calculation. Company separation, the
role matrix and anti-forgery held on every route tested. No screen showed a wrong or contradictory figure.

**The production build was not shippable as it stood.** The served pages were mostly unstyled, a plain-HTTP visit ended in a server
error, and a new company could not reach six of the areas the README describes, with nothing in the runbook saying why.

| Area | High | Medium | Low | Fixed here |
| --- | ---: | ---: | ---: | ---: |
| Production serving and operations (P) | 1 | 4 | 5 | 8 |
| Commercial and cost control (C) | 0 | 0 | 11 | 3 |
| Workforce, payroll and time clock (W) | 0 | 0 | 7 | 3 |
| Screens and wording (U) | 1 | 8 | 11 | 5 |
| Security and privacy (S) | 1 | 2 | 6 | 2 |
| Subscriptions, shop, cash and collaboration (M) | 0 | 2 | 9 | 2 |
| **Total** | **3** | **16** | **49** | **23** |

P-4 and P-5 are also counted as S-7 and S-2.

> **Security findings are listed by number and severity only.** This repository is public, so the detail that would help someone
> misuse them is in the private report held by the owner.

## Fix first

1. **P-1** (High): the production web pages load without their stylesheet. **Fixed here.**
2. **S-1** (High): security finding, still open from 12 Dec (SEC-1). Owner action; nothing in a pull request can fix it.
3. **U-1** (High): the Shop "New job" form discards typed work when the page is left. **Fixed here.**
4. **P-2** (Medium): opening the site over plain HTTP ends in a server error. **Fixed here.**
5. **P-3** (Medium): a new production company cannot reach the paid features and the runbook never mentions them. **Fixed here** (documented and wired; the prices are an owner decision).
6. **S-2** (Medium): security finding in the default deployment settings. **Fixed here.**
7. **P-4** (Medium): the database login may delete rows of the money tables added by #15. **Fixed here.**
8. **S-3** (Medium): security finding in the repository settings (the 12 Dec OPS-4, still open). Owner action.
9. **M-1** (Medium): an absurd counted balance at day close is stored and breaks that day's cash summary for good. **Fixed here.**
10. **M-2** (Medium): a feature closed by the plan answers "You don't have access to do that", and work already under way is blocked. **Message fixed here**; what stays open after a term ends is an owner decision.
11. **W-1** (Low, four routes): an empty element in a list returns a server error. **Fixed here.**

## What is sound

Verified live unless marked otherwise.

* **Build and data.** The solution builds with 0 warnings. The EF model has no pending changes. The idempotent migration script
  applied twice to the production database with exit code 0. No vulnerable NuGet package; one moderate advisory in a build-time npm
  package.
* **First-time setup.** Refused without the setup code, with a wrong code and with a weak password; accepted once; refused the second
  time; not offered afterwards. OpenAPI is not served in Production.
* **Least-privilege database login.** It cannot create a table, cannot update or delete the audit trail, and cannot delete from the
  older financial tables (for the newer ones see P-4).
* **Backup and restore.** `scripts/backup-database.sh` made a checksummed, verified, encrypted backup; `scripts/verify-restore.sh`
  restored it to a scratch database and matched 63 tables and 7 migrations.
* **Sessions.** A session survives an API restart (the keys are in the volume). A password change, sign-out, role change or
  deactivation ends other sessions at once. The forced password change cannot be bypassed.
* **Money.** VAT inclusive and exclusive with half-away rounding; the documented billing example (down payment, retention, both
  withholdings, recovery) and the price-cut variant; subcontract claims; committed cost through approve, invoice, over-invoice, clear
  and void; earned value, schedule value and the S-curve. The dashboard, project summary, list totals and needs-action counts agree
  (0 mismatches in 17 rows).
* **Payroll.** A 6-worker, 66-entry run matched per worker, including a mid-period rate change, holiday and ordinary overtime,
  statutory deductions limited by small pay, a 7.5-hour paid day and 13th-month difference runs. Approval posted exactly the gross to
  the two cost centres and voiding reversed it.
* **Concurrency and retries.** Concurrent creates, edits, voids, bill issues and progress saves produced one winner and plain 409s.
  A repeated `clientRequestId` returned the original record (two exceptions, W-6).
* **Roles.** 256 operations by 7 roles match the permission table. Pay is hidden from roles that do not run payroll, and the
  Warehouse Keeper never saw a price on any stock or receiving screen.
* **Company separation.** 136 requests from another company against the demo company's ids returned "not found" or only that
  company's own data; the database showed no change. A company with no paid feature got 403 on every route of all eight features.
* **Errors.** Malformed JSON, unknown ids, wrong content types, oversized and deeply nested bodies all returned plain 4xx problems.
  The only server errors found are W-1 and P-2.
* **On screen.** Seven roles walked at 375 x 812. No sideways page scroll, no gradients, 0 touch targets under 44 px, loading and
  empty states present, validation keeps what was typed, status is never colour alone.
* **Earlier findings now fixed (re-checked live):** COM-1, 2, 4, 5, 6, 7, 8; PAY-1, 2, 3, 4, 7, 8, 9, 10, 11, 12; SEC-4, 13, 14, 16;
  UX-1, 4, 5, 6, 7, 17, 29; WEB-1 on the older forms.

## Production serving and operations

Checked on the compose stack built from `564a7f9`, through the nginx container, with a TLS proxy simulated by `X-Forwarded-Proto`.

### P-1 · High · Defect: the production web pages load without their stylesheet

The production build inlines "critical" CSS and loads the full stylesheet with `media="print"` plus an inline script that switches it
to `all`. The content security policy of the web container allows scripts from the site only, so the browser blocks that inline
script and the stylesheet never applies to the screen. Buttons, fields, cards, dialogs and tables render with browser defaults (the
sign-in button measured 21 px high with a grey default look). The development server does not inline CSS, the unit tests do not
load a built page, and the smoke script only looked for `<app-root`.

**Fix (here):** `web/angular.json` production build sets `optimization.styles.inlineCritical: false`, so the stylesheet is a plain
`<link>` and the strict policy stays. `scripts/smoke-compose.sh` now fails when the served page holds an inline script or a
stylesheet left at `media="print"`.

**Evidence:** browser console on the served site ("Executing inline script violates ... `script-src 'self'`"), the stylesheet's
`media` still `print` after load, `deploy/web/security-headers.conf`, `web/angular.json`. **Status:** reproduced on the production stack.

### P-2 · Medium · Defect: opening the site over plain HTTP ends in a server error

Outside local development the cookies are `Secure`. On an `http` request the anti-forgery cookie cannot be issued, and
`GET /api/identity/csrf` answered 500 with an unhandled exception in the log on every page load. Sign-in then failed with "Your
session expired. Reload the page", which is not the cause. The runbook's first-install step says "open the site" without saying it
must be the `https` address.

**Fix (here):** the API answers `400` with the code `https_required` and "This address is not secure, so you can't sign in or save
here. Open the site with its https address..." on the anti-forgery route and on every write, and logs nothing as an error. The
runbook says to use the `https` address. The smoke script checks both answers. Covered by an API test.

**Evidence:** `src/ConstructOPX.Api/Security/SessionCookies.cs`, `Startup/ConstructOpxApiExtensions.cs` (secure cookie policy),
container log. **Status:** reproduced on the production stack.

### P-3 · Medium · Gap: a new company cannot reach the paid features, and the deployment runbook never mentions them

Since #15, a company created by first-time setup has the core tools only. Purchasing, Stock, Payroll, Billing, Subcontracts,
Planning, Shop and Cash answer 403 until a term is confirmed. On the production stack every feature showed "Price pending" and a
quote answered "A price is unavailable. Ask the service operator for a rate.", because prices come from `Subscriptions__*` settings
that the compose file does not pass to the API and that `deployment.md` and `.env.example` do not name. The README still described
all areas as simply present.

**Fix (here):** compose passes an optional `deploy/api.env` to the API (`deploy/api.env.example` lists the settings);
`deployment.md` gains a first-install step and a configuration entry; the README says which areas are added features and that the
operator sets prices and confirms payments by hand. **Owner decision still needed:** the actual prices and payment instructions. No
rate card ships, on purpose.

**Evidence:** `GET /api/subscription` (`monthlyMinor: null` for all eight), `docs/operations/modular-subscriptions.md`,
`deploy/docker-compose.yml`. **Status:** reproduced on the production stack.

### P-4 · Medium · Defect: the application's database login may delete rows from the money tables added by #15

`deploy/sql/create-app-login.sql` denies `DELETE` on the financial tables so that "voided, never deleted" holds even if the
application is misused. The seven tables that #15 added for shop jobs, shop accounts, payment shares, day closes, stock issues,
receipts and subscription orders were not on the list. A delete as the application login succeeded on each (rolled back). The
application itself never deletes from them.

**Fix (here):** the seven tables are on the list. Run `db-init` again after the migration, as the runbook already says.

**Status:** reproduced on the production database.

### P-5 · Medium · Defect: the default deployment merges every person into one address (S-2)

Security finding in the default proxy setting; the consequence is operational too (a shared sign-in allowance for the whole company).
**Fixed here**; `scripts/smoke-compose.sh` now checks it. Detail in the private report. Still open (Low): the web container does not refuse to
start when its port is published beyond this host while a proxy is trusted; the deployment guide warns against it.

### P-6 · Low · Defect: `scripts/verify-restore.sh` names its temporary file with a literal `$`

`${DB}_RestoreCheck_$.bak` was meant to carry the process id. Two checks at once would share one file. **Fixed here** (`$$`).

### P-7 · Low · Risk: four of the five open Dependabot pull requests fail CI

The NuGet update fails the locked restore on a vulnerable transitive package, the npm update fails `npm ci`, and the Docker update
fails the test step. They need a person: regenerate the lock files on each branch or close them. **Open.**

### P-8 · Low · Gap: the web container sends no `Strict-Transport-Security` on the app's pages

The API sends it; the static pages rely on the TLS proxy. Say so in the proxy's configuration checklist or add it at the proxy.
**Open** (documented in the private report's hardening notes).

### P-9 · Low · Docs: local connection strings used `localhost,1433`

On Windows `localhost` can resolve to IPv6 first, where the SQL Server container does not listen; five API instances started at once
timed out until `127.0.0.1` was used. **Fixed here** in `README.md`, `.env.example` and `docs/development/testing.md`.

### P-10 · Low · Gap: nothing checks the served page after a build

The class of defect in P-1 (a build option that only matters under the production headers) had no test. **Fixed here** by the two new
smoke checks, which CI's compose job already runs.

## Commercial and cost control

Projects, budget and cost, baseline and change orders, purchasing, deliveries, subcontracts, billing, bonds, progress, schedule,
dashboard and every CSV export, over HTTP as each role. No High or Medium finding and no server error across 123 routes by 8 roles.

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| C-1 | Low | `docs/api/costing.md` said a system-made cost can be voided at the cost entry; the API refuses it and names the owning record. The doc also omitted the Subcontract and Shop origins | **Fixed here** (doc) |
| C-2 | Low | A quantity of 999,999,999.0001 is refused with "below 1,000,000,000" | **Fixed here**: the message says "999,999,999 or less" in the API and the form |
| C-3 | Low | The line-total preview accepts a quantity that the save refuses at that edge | Open |
| C-4 | Low | The cost origin filter's message listed three origins; five are accepted | **Fixed here** |
| C-5 | Low | An unknown filter value returns everything on three lists (bills, projects, firms) and 422 on others | Open |
| C-6 | Low | Dashboard `pageSize=0` returns 25 rows; the doc says the default is 20 | Open |
| C-7 | Low | Project and sub-project start dates have no lower bound; costs, budget lines and bills floor at 1 Jan 2000 | Open |
| C-8 | Low | A budget line can be removed from an archived sub-project, though adding and editing are refused | Open: decide whether removal follows the rule |
| C-9 | Low | A firm with approved purchase orders can be archived or lose its Supplier tick with no warning | Open: owner decision |
| C-10 | Low | A NUL character is accepted in free text; a budget line dated 31 Dec 9999 is accepted | Open |
| C-11 | Low | Project names that differ only by repeated inner spaces count as different | Open |

Earlier items: COM-1, 2, 4, 5, 6, 7 and 8 are fixed. COM-3 is partly verified (paging and the inline limit work; not measured at
20,000 lines, because no such project exists in the demo data).

## Workforce, payroll and time clock

Workers, pay history, postings, attendance, payroll runs, premiums, statutory tables, 13th-month pay, the time clock and its devices,
stock and the site diary. No High or Medium finding; no money, pay-visibility or company-separation defect.

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| W-1 | Low | A `null` element in a list returned a server error on four routes: the time clock's scan intake (device key only), the attendance sheet, a statutory table's rows and a worker's payroll deductions | **Fixed here**: an empty scan slot is answered "Unreadable" in its place; the other three name the empty line with a 422. Two API tests |
| W-2 | Low | One unreadable time in a time clock batch refuses the whole batch with a screen message, so a queue holding one bad scan cannot be drained; the API doc says each scan is answered separately | Open: bind the time as text and answer per scan |
| W-3 | Low | A holiday could be saved for any date; one in the year 9999 could never be listed or removed | **Fixed here**: a holiday date is from 2000 to 2100 (rule and doc) |
| W-4 | Low | The stock category Consumable (added by #15) was missing from the docs and from the "choose a category" message | **Fixed here** |
| W-5 | Low | An unknown `status` on the worker list and `agency` on the statutory tables is ignored instead of refused | Open |
| W-6 | Low | Two simultaneous retries with one `clientRequestId` answer 409 "already exists" on stock item and time clock device registration; elsewhere the original is returned. For a device the losing caller never sees the one-time key | Open |
| W-7 | Low | A worker case title and a stock reversal reason appear in the activity log's summary text, which Accountants can read | Open: owner decision on what belongs in the log |

Earlier items: PAY-1, 2, 3, 4, 7, 8, 9, 10, 11, 12 and SEC-4 are fixed. PAY-6 is fixed by design (filtered index) but was not measured.
PAY-5 (no month-end true-up of statutory tables) stands as a documented owner decision. Payslips (PRD-2) are still not built.

## Screens and wording

Seven roles walked in the rendered app, phone first (375 x 812), with spot checks at 768 and 1440. Totals reconciled after every
action taken (a change order approval, a progress save, a bill payment, a subcontract payment, an approved payroll, a delivery).

### U-1 · High · Defect: the Shop "New job" form discards typed work when the page is left

Typing a job and tapping another page in the navigation left at once, with no question, and the text was gone. Every older form
asks "Leave this page?". The shop, cash and employee supplies pages had no leave guard at all.

**Fix (here):** the three pages register their entry forms with the shared unsaved-work guard, and their routes carry the leave
guard. Closing the browser tab asks too. Covered by the feature's spec.

**Evidence:** `web/src/app/app.routes.ts` (the three routes had only a permission guard). **Status:** seen rendered.

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| U-2 | Medium | The subscription page says "Choose features" when every feature is already included, and labels a system id "Request number" | **Fixed here**: "Your features" with one line saying nothing is left to add; "Reference to quote when you pay". The priced states were not reachable with the demo company and remain unverified on screen |
| U-3 | Medium | A page closed by the company's plan says "ask an administrator to change your role" | **Fixed here**: the message names both causes, and an administrator gets a link to the subscription page. A locked entry in the navigation, instead of a hidden one, is an open design decision |
| U-4 | Medium | The shop, cash and supplies pages look and behave unlike the rest: the title repeats, results are a bare "Saved." line instead of a toast, filters need an "Apply filters" tap, empty states are plain sentences, and dates lack the "Tue, 15 Dec 2026" helper | Open: restyle on the shared page header, empty state, toast and date helper |
| U-5 | Medium | An Accountant is told to "ask an accountant" to set up a missing contribution table, and payroll can be approved without the gap being restated | Open |
| U-6 | Medium | Heavy phone pages: Budget 6.4 screens and 584 words, Activity log 4.6, Costs 4.2 with Edit and Void on every card | Open |
| U-7 | Medium | Time clock review opened with "No scans to show yet" while a day of scans was waiting | **Fixed here**: "Choose a project to see its scans" |
| U-8 | Medium | A draft purchase order gives the Cost Engineer nothing to do and does not say who approves | Open |
| U-9 | Medium | A subcontract's certified figure is with VAT in the list and before VAT on its page | Open |
| U-10 | Low | Browser Back from an unsaved progress sheet asked late (after the page changed); nothing was lost | Open, seen once |
| U-11 | Low | Two controls that start with "More" in the project header on a phone | Open |
| U-12 | Low | The activity log names a shop job as "a shop, supply or account action" and omits the amount of a client payment | Open |
| U-13 | Low | Percentages show one decimal in one place and two in another | Open |
| U-14 | Low | A Viewer is told to "correct it in Payroll", which they cannot open | Open |
| U-15 | Low | Move stock names one place two ways and offers an archived project as a destination | Open |
| U-16 | Low | An unticked worker on the attendance sheet stays "not recorded"; an absence cannot be recorded | Open: owner decision |
| U-17 | Low | Creating a payroll run took 4.2 s for six workers, and the budget position took 3 to 4 s on first load (Development instance) | Open: measure on a production build |
| U-18 | Low | Every sign-in page load logs a red 401 in the browser console | Open |
| U-19 | Low | The time clock's state is worded three ways across readiness, devices and review | Open |
| U-20 | Low | One-side accent borders on the subcontract notice and the attendance lines, and a coloured strip on the phone navigation's current item | **Fixed here**: uniform border or tonal fill, and a source guard (`npm run check:no-accent-borders`) |

Earlier items: UX-1, 4, 5, 6, 7, 17 and 29 are fixed. UX-8 is partly fixed (the quantity opens empty with "Receive all"; the receipt
number is still optional). UX-9 measured 0 targets under 44 px. UX-10 is fixed on the older forms and open on the #15 pages (U-4).
UX-11 (no way to record the supplier's invoice from a purchase order) is still present. WEB-1 is fixed on the older forms and, with
U-1, on the #15 pages.

## Subscriptions, shop, cash and collaboration

Plan quotes, requests, the operator's `confirm-plan` command, renewal and expiry; module gating; shop jobs, statements, payments and
cheques; daily cash and its close; employee supplies; users and company settings; tasks, comments, notifications and documents.
About 1,200 requests; one server error (M-1).

**Verified:** prices and bundles equal the configuration to the centavo, including the runbook's ₱318.00 example. No HTTP route can
confirm a payment. `confirm-plan` refused a wrong company, a wrong amount, an empty or reused receipt and a cancelled order, and a
repeat of the same confirmation changed nothing. A request alone unlocked nothing; access followed the confirmed term within 15
seconds and locked again at expiry, with the records kept. Renewal starts at the old end date.

### M-1 · Medium · Defect: an absurd counted balance at day close breaks that day's cash summary for good

`POST /api/cash/close` accepted a counted bank balance of 9,223,372,036,854,775,807 centavos. Reading that day afterwards returned
500 every time, because working out the variance overflows, and a close cannot be reopened. A typing slip cannot reach that value; a
scripted caller with the cash permission can.

**Fix (here):** a counted balance has the same ceiling as every other shop amount (₱999,999,999.99) and is refused above it. API test.
The reproduction was in a throwaway audit database. The fix stops new rows; a day already closed with such a value would need its
row corrected by a database administrator.

**Evidence:** `src/ConstructOPX.Domain/Features/Shop/DayClose.cs`, `src/ConstructOPX.Infrastructure/Features/Shop/ShopReader.cs`.
**Status:** reproduced live.

### M-2 · Medium · Gap: a feature closed by the plan says "You don't have access", and blocks work already under way

With a feature not in the plan, or after its term ended, every role including the administrator got 403 "You don't have access to do
that", with nothing about the subscription. After a Stock term ended, the Warehouse Keeper could not take back a tool that was
already on loan, and nobody could read or export the shop records that are kept. This is the case the "keep built features usable"
rule is about.

**Fix (here):** when the person's role allows the action and only the plan closes it, the API answers 403 with the code
`feature_not_in_plan` and "This feature isn't part of your company's subscription right now. Your records are kept. An administrator
can add it under Administration, Subscription." A refusal by role keeps the old message. API test. **Open, owner decision:** whether
reading kept records and finishing work in flight (returning a loaned tool) stay available after a term ends.

**Evidence:** `src/ConstructOPX.Api/Startup/ConstructOpxApiExtensions.cs` (one policy check for role and plan). **Status:** reproduced live.

| Id | Severity | Finding | Status |
| --- | --- | --- | --- |
| M-3 | Low | When Payroll lapses, a time clock machine gets "Sign in required" and its scans are refused, with no hint that the plan lapsed | Open |
| M-4 | Low | Every shop, cash and supplies action reads "Recorded a shop, supply or account action." in the activity log | Open |
| M-5 | Low | A file a little over 25 MB gets the size message; one over the request cap gets "the request couldn't be read" | Open |
| M-6 | Low | Two cheques with the same bank and reference are both accepted | Open |
| M-7 | Low | A user's email is checked for length only | Open |
| M-8 | Low | Repeating a cancelled plan request with the same request id says "That request has changed"; a stale price says "someone else changed this record" | Open |
| M-9 | Low | A tool returned as "Damaged" goes back into usable stock; a loan of 1.5 tools is accepted | Open: owner decision |
| M-10 | Low | Closing the day also closes the rest of that day, and a close cannot be reopened | Open: documented behaviour, no recovery from a mis-tap |
| M-11 | Low | Small drift: the register export's file name differs between API and web; an internal job's cost is dated the release day, not the job date | Open |

## Security and privacy

Live against a private instance with three companies, plus read-only checks of the repository's settings. **Verdict: changes
required before production**, for S-1 and S-2. The application's own controls held.

| Id | Severity | Status |
| --- | --- | --- |
| S-1 | High | Open. Owner action. The same as SEC-1 of 12 Dec |
| S-2 | Medium | **Fixed here** (default deployment setting, runbook and smoke check) |
| S-3 | Medium | Open. Owner action in the repository settings (OPS-4 of 12 Dec) |
| S-4 | Low | Open |
| S-5 | Low | Open: owner decision |
| S-6 | Low | Open |
| S-7 | Low | **Fixed here** (the same change as P-4) |
| S-8 | Low | Runbook corrected here; the code change is an owner decision |
| S-9 | Low | Open |

## Standards carried over from DriveOPX and CounterOPX

Compared at DriveOPX `141996a2` and CounterOPX `16f9a71d`. DriveOPX had no rule change since the 12 Dec comparison. Applied here,
generic rules only: keep built features usable with graceful safeguards; build and test once; no one-side accent borders, with a
guard in CI; the five-second clarity check and the redundant-copy sweep; the control layout review; two more viewports; the pull
request handoff and a template; `127.0.0.1` for the local SQL Server. The two UI skills no longer say to work "directly on `main`" or
refer to a hosted environment this repository does not have. What was adapted and what was left out is in
[standards-deviations.md](../development/standards-deviations.md).

## Phone measurements (375 px)

Screens = page height / 812. Controls = visible interactive elements. No page scrolled sideways.

| Page (role) | Screens | Words | Controls |
| --- | ---: | ---: | ---: |
| Dashboard | 1.5 | 101 | 12 |
| Project overview (manager) | 2.0 | 151 | 32 |
| Budget (viewer) | 6.4 | 584 | 37 |
| Progress (manager) | 3.2 | 331 | 63 |
| Costs (cost engineer) | 4.2 | 382 | 43 |
| Team and attendance (HR) | 2.7 | 212 | 63 |
| Payroll draft (accountant) | 3.3 | 288 | 24 |
| Subcontract (accountant) | 2.8 | 256 | 18 |
| Activity log (administrator) | 4.6 | 567 | 17 |
| Company settings | 2.5 | 250 | 28 |
| Shop, new job | 1.4 | 56 | 30 |
| Cash | 1.0 | 48 | 15 |
| Employee supplies | 1.0 | 37 | 13 |
| Subscription | 1.4 | 106 | 15 |

## How this was done, and what was not

* **Production stack.** `deploy/docker-compose.yml` built from `564a7f9` with throwaway secrets: database, `db-init`, the idempotent
  migration script (twice), API in `Production`, the nginx web container, first-time setup with a setup code, the smoke script, the
  backup and restore scripts, and the served pages in a browser.
* **Live feature audits.** Five Development API instances, each with its own seeded database, driven over HTTP as each demo role by
  four independent auditors (commercial, workforce, modules, security) and in a browser by a fifth (screens). Each compared results
  with `docs/business-rules.md` and `docs/api/` and re-checked the 12 Dec items in its area.
* **Not covered.** A real TLS proxy and a real phone. Chunk-download failure, slow network and offline. Load and volume (COM-3 at
  20,000 lines, PAY-6, the device rate limits). The midnight day boundary in Manila. More than one API instance. Contrast ratios and
  screen readers. The priced subscription screens and a company without modules in the browser. `confirm-plan` was not run. The
  contents of the retired program's files in the git history were deliberately not opened.
