# ConstructOPX product audit, 12 Dec 2026

State of `main` at commit `578f236`: features, correctness, security, and UI/UX. Nothing was changed in the product; this is a list of what to fix and improve, in order.

## Summary

The foundations are strong. CI is green with 1,309 backend tests on a real SQL Server and 135 client spec files, no defect was found in company separation or permissions, and money is exact to the centavo in every path that was read. The audit found **91 items: 5 High, 37 Medium, 49 Low**. Two of the High items are money defects that were reproduced on the running app with demo data.

| Area | High | Medium | Low |
| --- | ---: | ---: | ---: |
| Commercial and cost control | 1 | 2 | 5 |
| Workforce, payroll and time clock | 1 | 5 | 6 |
| Security and privacy | 1 | 3 | 13 |
| Screens and wording | 1 | 12 | 17 |
| Angular client | 1 | 9 | 3 |
| Tooling and operations | 0 | 2 | 3 |
| Product gaps and owner decisions | 0 | 4 | 2 |
| **Total** | **5** | **37** | **49** |

> **12 security findings are listed here by number and severity only.** This repository is public, so the detail that would help someone misuse them is kept in the private audit report held by the owner.

## Fix first

1. **SEC-1** (High): The GitHub repository is public and its history still holds the retired program's secrets.
2. **PAY-1** (High): Regular hours are capped per entry, not per worker per day, so overtime is paid at the plain rate.
3. **COM-1** (High): A contract price can be cut below what is already billed, which blocks every later bill.
4. **UX-1** (High): "On track" sits beside a forecast that is ₱10.8 million over budget.
5. **WEB-1** (High): Typed work is lost without warning when a form or dialog is left.
6. **SEC-2** (Medium): security finding, detail in the private report.
7. **PAY-4** (Medium): Paying the 13th month by 24 December blocks approval of the 16–31 December payroll.
8. **PAY-2** (Medium): A status change dated before the previous one leaves a worker "Active" but unrecordable.
9. **PAY-3** (Medium): Changing the paid hours per day reprices attendance that has not been paid yet.
10. **SEC-3** (Medium): security finding, detail in the private report.

## What is sound

* **Tests and CI.** CI on main is green at this commit: 771 domain, 13 architecture, 23 database and 502 API tests pass on a real SQL Server, 135 client spec files pass, the EF model has no pending changes, and both container images build.
* **Company separation.** Every record carries its company and a query filter, proved by an architecture test. About 24 API test classes assert that another company's ids answer "not found". No tenant-isolation defect was found.
* **Permissions.** A test proves every API route names a known permission and nothing outside sign-in is anonymous. Pay is hidden from roles that do not run payroll; contract price and contract documents are hidden from roles without cost access.
* **Sign-in.** Cookies are HttpOnly, Secure and SameSite=Strict; every request rechecks the session; passwords use PBKDF2-SHA256 at 600,000 iterations with a constant-time compare; anti-forgery covers every state-changing route.
* **Money.** Amounts are whole centavos end to end. Net + VAT = gross in both VAT modes. The dashboard, project summary and forecast come from one calculation. Change orders, billing chains, subcontract claims and stock moves are safe under concurrent saves.
* **Payroll.** Posted labor cost equals gross pay to the centavo and is checked before saving. Approval recalculates and compares. Unworked holidays cannot be paid twice. Statutory brackets are contiguous; a missing table reports "Needs setup".
* **Uploads and exports.** Extension allow-list, content checks for PDF and images, server-made storage names, files served as attachments. Every CSV text cell is protected against formula injection.
* **Client structure.** No `any`, no HTTP outside the API files, every feature loaded on demand, 21 lists keep search, filter and page in the address with loading, empty and error states. Every edit sends its version and offers Reload on a conflict.
* **On screen.** No page scrolled sideways at 375 px. Wide tables become cards on a phone. Validation names the field and the fix. Refusal and not-found pages are clear. Status chips use an icon and words, never colour alone. Budget tab text passed 4.5:1 contrast.
* **Wording.** Money and dates read "₱1,250,000.00" and "3 Dec 2026" almost everywhere. Earned value is explained in plain words ("Each peso spent is earning 63 centavos of work").

## Commercial and cost control

Projects, budget and cost, change orders, purchasing, subcontracts, billing, progress.

### COM-1 · High · Defect: A contract price can be cut below what is already billed, which blocks every later bill

Nothing compares a new contract price with the amount billed so far: not a project edit while the budget is unlocked, not a change order approval, not a change order void. On the demo project (contract ₱48,850,000.00, billed ₱19,540,000.00) a change order of −₱30,000,000.00 was created, submitted and approved. The project then read 103.66% billed with ₱0.00 remaining, and the next progress bill was refused with "The whole contract price has already been billed". Any down payment not yet recovered at that point can never be recovered, which contradicts business rule 14.7.

**Fix:** Refuse a project edit, change order approval or change order void that would take the price below billed-to-date (or clear it while bills are issued), with a message that names the billed amount. Add an API test for a cut that lands below billed.

**Evidence:** `src/ConstructOPX.Domain/Features/Projects/Project.cs:84-100, 234-254`; `src/ConstructOPX.Domain/Features/Billing/ClientInvoice.cs:405-406`; `src/ConstructOPX.Infrastructure/Features/Billing/BillingPersistence.cs:182-183`; `docs/business-rules.md:1186-1190`. **Status:** Reproduced on the running app with demo data.

### COM-2 · Medium · Defect: Voiding the last claim on a completed subcontract leaves the work impossible to certify again

A claim can be voided whatever the subcontract status, but a new claim is refused once the subcontract is Completed, and there is no way to reopen it. Example: claim 3 was certified at ₱300,000 but should have been ₱250,000. Voiding it removes the ₱300,000 cost, and the correct ₱250,000 can never be certified, so actual cost is understated.

**Fix:** Either refuse to void a claim on a Completed subcontract, or allow Completed back to Active while no retention has been released. Add a test.

**Evidence:** `src/ConstructOPX.Domain/Features/Subcontracts/Subcontract.cs:260-263, 335, 533`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### COM-3 · Medium · Performance: The progress page loads every budget line of a project in one response

The progress read returns all active budget lines with no paging. A project with 20,000 lines would send megabytes to a site engineer's phone. The existing test bounds the number of SQL statements but not the response size. Not measured: the demo project is too small to show it.

**Fix:** Return division totals first and load lines one division at a time; add a response-size assertion. Measure first on a project seeded with 20,000 lines.

**Evidence:** `src/ConstructOPX.Infrastructure/Features/Progress/ProgressRepository.cs:47`; `src/ConstructOPX.Application/Features/Progress/ProgressService.cs:33`. **Status:** Suspected; not confirmed.

### COM-4 · Low · Risk: Two people saving progress on the same line at the same moment both succeed

The "someone else changed this" check compares against a row read earlier, and nothing makes the second save fail. Two users who both see 30% can save 50% and 60%; the later row silently wins. The API docs promise a 409, and this race is not on the accepted-races list in business rule 10.1.

**Fix:** Touch a version on the budget line (or project) per batch so the loser gets a 409, or add the race to the accepted list.

**Evidence:** `src/ConstructOPX.Domain/Features/Progress/ProgressRecorder.cs:48`; `docs/api/progress.md`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### COM-5 · Low · Defect: Bill and payment dates have no earliest limit, and a payment can be dated before its bill

Billing dates and paid-on dates reject only an empty or future date. Cost lines use a 1 Jan 2000 floor and subcontract payments cannot predate their claim, but a client payment can be dated years before the bill it pays, which distorts the overdue and collection figures.

**Fix:** Add the same 2000 floor and require the payment date to be on or after the billing date.

**Evidence:** `src/ConstructOPX.Domain/Features/Billing/ClientInvoice.cs:357-358, 503-507`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### COM-6 · Low · Defect: "Bills to issue" counts down-payment drafts that can only be discarded

Needs action counts every draft bill. A down-payment draft can no longer be issued once a progress bill exists, so the badge says "1 bill to issue" when the only possible action is to discard it.

**Fix:** Leave those drafts out of the count, or list them under a "Discard" action.

**Evidence:** `src/ConstructOPX.Infrastructure/Features/NeedsAction/NeedsActionReader.cs:120-122`; `src/ConstructOPX.Domain/Features/Billing/ClientInvoice.cs:208`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### COM-7 · Low · Risk: Editing a cost without naming its purchase order line silently removes the match

On update, a missing purchaseOrderLineId is treated the same as an explicit null and clears the match (documented in the purchasing API doc). An API client or older form that leaves the field out puts the invoiced amount back into committed cost, so the forecast rises by the invoice amount.

**Fix:** Treat an absent field as "keep the match" and only an explicit null as "clear", or require the field on update.

**Evidence:** `src/ConstructOPX.Application/Features/Costing/CostEntryService.cs:97`; `docs/api/purchasing.md:87`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### COM-8 · Low · Inconsistency: The activity log keeps typed reasons for voided costs and removed budget lines; other features keep them out

Purchasing has a test that keeps free-text reasons off the company-wide activity log. Costing writes the reason into it for a voided cost and a removed budget line. Free text can carry a name or a dispute to everyone who reads the log.

**Fix:** Drop the reason from those two audit lines (it stays on the record) and add a test like the purchasing one.

**Evidence:** `src/ConstructOPX.Application/Features/Costing/CostEntryService.cs:132`; `src/ConstructOPX.Application/Features/Costing/BudgetLineService.cs:109`; `tests/ConstructOPX.Api.Tests (PurchasingApiTests.cs:211)`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

## Workforce, payroll and time clock

Workers, attendance, pay calculation, statutory deductions, 13th-month pay, time clock, stock.

### PAY-1 · High · Defect: Regular hours are capped per entry, not per worker per day, so overtime is paid at the plain rate

The 8-hour limit on regular hours is checked on each attendance entry alone. Across projects only the 24-hour total is checked. On the demo data one worker was recorded with 8 regular hours on Riverside Residences and 3 more regular hours on Harbor Warehouse for the same day, and both were accepted. At ₱800 a day that pays ₱1,100.00 where the overtime rule gives ₱1,175.00: ₱75.00 underpaid for the day, and the 13th-month basis is overstated by ₱300. The time clock proposal has the same per-project cap.

**Fix:** Count the worker's regular hours on other entries that day and refuse past the paid hours per day with the existing "Enter the rest as overtime" message. Make the time clock proposal subtract regular hours already recorded elsewhere. Add an attendance test.

**Evidence:** `src/ConstructOPX.Domain/Features/Payroll/AttendanceEntry.cs:153-154`; `src/ConstructOPX.Application/Features/Payroll/AttendanceService.cs:261-276`; `src/ConstructOPX.Domain/Features/TimeClock/TimeClockDay.cs:115`; `docs/business-rules.md:265`. **Status:** Reproduced on the running app with demo data.

### PAY-2 · Medium · Defect: A status change dated before the previous one leaves a worker "Active" but unrecordable

A status change only has to fall between the hire date and today. If HR marks a worker on leave from 10 Nov and then corrects it with "Active from 9 Nov", the worker page says Active, but the dated history still says on leave from 10 Nov. Attendance is refused for every day from 10 Nov on, unworked holidays are not paid, and the history cannot be repaired because it is append-only and a second "Active" is refused as "already active".

**Fix:** Require the effective date to be on or after the last status change, as Reinstate already does. Add a test, and check existing data for workers whose status differs from their dated history.

**Evidence:** `src/ConstructOPX.Domain/Features/Workforce/Worker.cs:284-300, 307, 335-344`. **Status:** Confirmed by reading the code path.

### PAY-3 · Medium · Defect: Changing the paid hours per day reprices attendance that has not been paid yet

The company setting can be changed at any time, and new drafts and recalculations divide the daily rate by the current value. Changing 8 to 7 after 8-hour days were recorded pays 8 × ₱800 ÷ 7 = ₱914.29 a day instead of ₱800.00. Changing 7 to 8 underpays 7-hour days by ₱100.00.

**Fix:** Refuse the change while attendance is unpaid or sitting in a draft, with a plain message, or store the paid hours on each attendance entry.

**Evidence:** `src/ConstructOPX.Domain/Features/Organizations/Organization.cs:104`; `src/ConstructOPX.Application/Features/Payroll/PayrollService.cs:85, 131-132`; `src/ConstructOPX.Domain/Features/Payroll/PayrollCalculator.cs:144`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-4 · Medium · Risk: Paying the 13th month by 24 December blocks approval of the 16–31 December payroll

Once a year's 13th-month run is approved, a regular run ending in that year is refused for every worker in it (documented in business rules 6.14). A company that meets the legal deadline hits this every December: the only way through is to void a 13th-month payroll already paid, redo it, and type the earlier payout as a deduction. This is timely for any company running payroll this month.

**Fix:** Add a "13th-month difference" run (year basis less what the standing run already paid) and let regular runs approve afterwards with a one-line note.

**Evidence:** `src/ConstructOPX.Application/Features/Payroll/PayrollService.cs:302-308`; `docs/business-rules.md:477-486`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-5 · Medium · Risk: Monthly contribution tables have no month-end true-up

Each run estimates the month as its own gross times the runs per month (documented). With uneven halves the total deducted differs from what the month's pay requires. Illustration with a 5% share: halves of ₱30,000 and ₱5,000 deduct ₱1,125 where the month's ₱35,000 needs ₱1,750, so the remittance is short by ₱625 plus the employer share.

**Fix:** Add a month-end reconciliation that computes the month's contribution on actual pay, less what earlier runs deducted.

**Evidence:** `docs/business-rules.md:665-667`; `src/ConstructOPX.Application/Features/Payroll (statutory calculation)`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-6 · Medium · Performance: The list of time clock days waiting for review looks at the whole scan history on every load

The query has no lower date bound and confirmed scans keep the same status, so each Needs action load compares a company's entire scan history against attendance. 200 workers × 4 scans × 300 days is about 240,000 rows a year. The available index cannot be used without a project. Not measured.

**Fix:** Bound the query by a lookback window (for example 62 days) or mark scans settled when their day is confirmed. Measure statement count and time before and after on about 250,000 scans.

**Evidence:** `src/ConstructOPX.Infrastructure/Features/TimeClock/TimeClockPersistence.cs:208-223`; `src/ConstructOPX.Infrastructure/Features/NeedsAction (TimeClockNeedsActionSource.cs:54)`. **Status:** Suspected; not confirmed.

### PAY-7 · Low · Defect: A worker who leaves loses their posting the day before their last day

Leaving ends the posting on the effective date, but a posting's end date is not included. A worker who leaves effective 30 Nov (a regular holiday not worked) is not paid the ₱800 holiday pay, because that needs a posting on the day, and is missing from that day's crew list.

**Fix:** End the posting on the day after the effective date for leaving statuses and update the test that pins the current behaviour.

**Evidence:** `src/ConstructOPX.Domain/Features/Workforce/Worker.cs:298-299`; `src/ConstructOPX.Domain/Features/Workforce/WorkerAssignment.cs:4`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-8 · Low · Risk: A pay rate change can start on a holiday that an approved payroll already paid

The "latest paid date" check looks at attendance only, not at unworked-holiday pay. If the last attendance in a run is 29 Nov and 30 Nov was paid as a holiday, a raise effective 30 Nov is accepted, and the pay history no longer explains the approved pay.

**Fix:** Use the later of the latest paid attendance date and the latest paid holiday date.

**Evidence:** `src/ConstructOPX.Application/Features/Workforce/WorkerService.cs:130-132`; `docs/business-rules.md:247`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-9 · Low · Risk: Adding a holiday can race a payroll approval

A holiday is added with a read then a write and no lock. Added at the same instant a run covering that day is approved, workers who worked the day keep ordinary pay instead of 200%. Only the matching statutory-table race is listed as accepted.

**Fix:** Touch the company's pay-rules version in both paths, or document the race next to the statutory one.

**Evidence:** `src/ConstructOPX.Application/Features/Payroll/PayRulesService.cs:111-117`; `docs/business-rules.md:756`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-10 · Low · Risk: A double tap on a stock move shows "reload" instead of the original result

Two concurrent requests with the same request id both pass the lookup; the loser gets a version conflict. Nothing is duplicated, but the person sees an error for a save that worked. A time clock batch with a clashing scan fails the same way and heals on retry. Documents already handle this correctly.

**Fix:** Catch the conflict, look the request id up again and return the original, as the document save does.

**Evidence:** `src/ConstructOPX.Application/Features/Inventory/InventoryService.cs:219-238`; `src/ConstructOPX.Application/Features/TimeClock/TimeClockPunchService.cs:88`; `src/ConstructOPX.Application/Features/Documents/DocumentService.cs:274-281`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-11 · Low · Risk: 13th-month basic is counted by the year the pay period ends

Documented behaviour: a 26 Dec–8 Jan run moves six December days of basic pay into next year's 13th month.

**Fix:** Prorate by work date (the dates are on the lines) or refuse pay periods that cross the year end.

**Evidence:** `src/ConstructOPX.Infrastructure/Features/Payroll/PayrollRepository.cs:69-85`; `docs/business-rules.md:711`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PAY-12 · Low · Doc drift: The rules call fractional stock quantities a defect of the old program, but stock moves accept them

Stock quantities allow four decimals in the code and the API doc, while business rules section 9 (row 19) lists fractional quantities among the corrected defects.

**Fix:** Settle the rule: whole numbers for tools counted in pieces, or reword the section.

**Evidence:** `src/ConstructOPX.Domain/Common (Guard.PositiveQuantity)`; `docs/api/inventory.md:61`; `docs/business-rules.md section 9`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

## Security and privacy

Sign-in and sessions, tenant isolation, permissions, uploads, secrets, deployment exposure.

### SEC-1 · High · Exposure: The GitHub repository is public and its history still holds the retired program's secrets

GitHub reports this repository as public. The retired desktop program's commit (93da838 and earlier) is an ancestor of main, and it contains a code-signing key file, application config files, and 17 source or config files with a password assignment. The file names also carry what look like client company names. The operations doc already says to treat these as exposed, and rotation was deferred on 1 Nov 2026; that decision reads differently if the repository was assumed to be private. No file content was opened for this audit.

**Fix:** Decide today whether the repository should be public. Rotate or retire every credential that was ever real and never reuse the signing key. Then either rewrite history or publish the new application from a fresh repository, and add secret scanning to CI.

**Evidence:** gh repo view: visibility PUBLIC; `git: 93da838 is an ancestor of origin/main`; `docs/operations/secrets-and-access.md:27-29`; `docs/business-rules.md:561`. **Status:** Confirmed by reading the code path.

### SEC-2 · Medium

Detail is in the private audit report.

### SEC-3 · Medium

Detail is in the private audit report.

### SEC-4 · Medium · Privacy: Sensitive personal details and disciplinary cases are visible to read-only and non-HR roles

The worker page returns date of birth, religion, marital status, spouse, addresses and cases to anyone who can read workers, which includes Viewer, Project Manager and Accountant. The rules document this as intended and say to restrict it further if policy needs it. Under the Data Privacy Act, religion, marital status and age are sensitive personal information.

**Fix:** Gate those fields and the cases the way pay is already gated, behind workforce management or payroll access. Owner decision.

**Evidence:** `src/ConstructOPX.Application/Features/Workforce/WorkforceContracts.cs:63-68`; `src/ConstructOPX.Application/Common/Permissions.cs:87`; `docs/business-rules.md:255-256`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### SEC-5 · Low

Detail is in the private audit report.

### SEC-6 · Low

Detail is in the private audit report.

### SEC-7 · Low

Detail is in the private audit report.

### SEC-8 · Low

Detail is in the private audit report.

### SEC-9 · Low

Detail is in the private audit report.

### SEC-10 · Low

Detail is in the private audit report.

### SEC-11 · Low

Detail is in the private audit report.

### SEC-12 · Low

Detail is in the private audit report.

### SEC-13 · Low · Doc drift: The activity log does not record where a sign-in came from, although the docs say it does

Activity entries have no address field, while two operations docs say the address is seen. A password-guessing campaign cannot be traced to a source.

**Fix:** Store the remote address on sign-in and failed sign-in entries, or correct the docs.

**Evidence:** `src/ConstructOPX.Infrastructure/Persistence/AuditTrail.cs:8-14`; `docs/operations/deployment.md:17-18`; `docs/operations/secrets-and-access.md:39-41`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### SEC-14 · Low · Supply chain: Images and CI actions float on tags, and nothing scans dependencies

The SQL Server image uses the 2022-latest tag, base images are pinned by tag rather than digest, and GitHub Actions are pinned by tag rather than commit. CI has no vulnerability gate for NuGet or npm and there is no Dependabot. Package versions themselves are locked. Today: NuGet reports no vulnerable packages; npm reports one moderate advisory in a transitive build-time package (css-what).

**Fix:** Pin image digests and action commits, add `dotnet list package --vulnerable` and `npm audit` gates, and turn on Dependabot.

**Evidence:** `.github/workflows/ci.yml:20-21, 31, 62`; `deploy/docker-compose.yml:11, 33`; `src/ConstructOPX.Api/Dockerfile:2, 19`; `deploy/web/Dockerfile:2, 13`. **Status:** Confirmed by reading the code path.

### SEC-15 · Low

Detail is in the private audit report.

### SEC-16 · Low · Privacy: A Warehouse Keeper sees stock unit costs and charged amounts, though prices are hidden from them on Receiving

Stock responses carry unit cost and charged amount to every role that can read stock. The receiving screens deliberately keep prices away from the same role. Whether this is intended is not written down.

**Fix:** Owner decision: document it as intended, or blank the amounts for roles that cannot read costs.

**Evidence:** `src/ConstructOPX.Application/Features/Inventory/InventoryService.cs`; `docs/api/inventory.md:31-35`; `docs/business-rules.md:81-84`. **Status:** Suspected; not confirmed.

### SEC-17 · Low

Detail is in the private audit report.

## Screens and wording

What a person sees: a rendered walkthrough of the running app as each role, phone first.

### UX-1 · High · Contradiction: "On track" sits beside a forecast that is ₱10.8 million over budget

The dashboard card and the Budget tab show an "On track" chip with "52.8% used". Beside it: "Forecast ₱10,839,293.29 over", and the dashboard banner says "1 project forecast to finish over budget". A manager gets two opposite verdicts on the product's main question.

**Fix:** Make the health chip reflect the worst signal, or label it "Spent so far: on track" and show the forecast as the status.

**Evidence:** /dashboard and project Budget tab, manager and cost, phone and desktop. **Status:** Seen in the rendered walkthrough.

### UX-2 · Medium · Wording: "Margin so far" reads as profit but is the contract price less what is spent

"Margin so far ₱39,112,400.00" appears next to a budget of ₱18,444,000.00. It ignores how much work is done, so it looks larger than the whole budget, and the Progress tab shows a different figure: "Forecast margin on the contract price: ₱19,566,706.71".

**Fix:** Rename it "Contract price less spent so far" and show it only beside the forecast margin, or drop it from the project card.

**Evidence:** /dashboard and project Budget tab, manager and cost. **Status:** Seen in the rendered walkthrough.

### UX-3 · Medium · Information load: An "Unclassified" group leads the budget breakdown with "Over budget 832.43% used"

The first row of "Where the money goes" is Unclassified: ₱1,848,000.00 spent of ₱222,000.00. The spend is two subcontract claims with no division and the budget is one change order line with no division. It is an allocation gap, not an overrun, yet it is the top red row.

**Fix:** Label it "Not yet assigned to a division" with an action to assign, and do not style it as over budget.

**Evidence:** project Budget tab, "Where the money goes". **Status:** Seen in the rendered walkthrough.

### UX-4 · Medium · Missing state: With the budget locked, nothing says how to add to it

There is no "Add budget line" button once the baseline is locked. The Cost Engineer sees "Go to Changes"; the Project Manager sees nothing, and has no "Record a cost" button either. The only actions left are the CSV downloads at the foot of the page.

**Fix:** Under "Budget lines" add one line: "The budget is locked. Add to it with a change order", linked to Changes. For a role that cannot add costs, say who can.

**Evidence:** project Budget and Costs tabs, manager on phone, cost on desktop. **Status:** Seen in the rendered walkthrough.

### UX-5 · Medium · Layout: On a phone the project header fills half the first screen, and its main button is "Mark completed"

Back link, status chip, a full-width "Mark completed", "More", then a row of up to 12 sideways-scrolling tabs come before any content, on every tab. The tab row hides its scrollbar and nothing hints that tabs 6 to 12 exist.

**Fix:** Move "Mark completed" into "More" (or show it on Overview only), make the tab's own action the main button, and add an edge fade or a "More" tab; consider grouping the money tabs.

**Evidence:** all project tabs at 375 px; `web/src/app/features/projects/project-detail-page.ts:88-116`; `web/src/app/shared/ui/tab-nav/tab-nav.ts:46-54`. **Status:** Seen in the rendered walkthrough.

### UX-6 · Medium · Usability: "Mark completed" acts on one tap with no confirmation and no undo

One tap changes the project to Completed. The toast only confirms it, "Archive project" becomes the next main button, and "Reopen project" is under "More". A thumb slip completes the wrong project.

**Fix:** Ask for confirmation, or add "Undo" to the toast.

**Evidence:** project Overview, manager, phone. **Status:** Seen in the rendered walkthrough.

### UX-7 · Medium · Usability: A payroll draft leads with "Void payroll" and hides the real next step

Right after the "Draft · 6 workers" chip, "Void payroll" is the only button. The actual next step, asking an accountant to approve, is a plain note with no action. The Pag-IBIG warning, which means every payslip is missing a contribution, is plain grey text mid-page. Creating the run also locks attendance on a single tap, without stating the date range or worker count.

**Fix:** Lead with the "ask an accountant" step, move Void under "More", style the contribution warning as a warning, and state the dates and worker count on the create step.

**Evidence:** /payroll/{run} and /payroll/new, HR officer, phone. **Status:** Seen in the rendered walkthrough.

### UX-8 · Medium · Usability: Record delivery opens with the full remaining quantity filled in

The quantity opens as everything still to come (1200) with today's date, so one tap books the whole order as received. The supplier's delivery receipt number is optional even though its hint says it "stops the same delivery being recorded twice".

**Fix:** Leave the quantity empty and show the remaining amount as a hint; require the receipt number or warn when it is blank.

**Evidence:** /receiving/{order}, Warehouse Keeper, phone. **Status:** Seen in the rendered walkthrough.

### UX-9 · Medium · Accessibility: Row checkboxes and title links are smaller than 44 px on phone lists

Measured at 375 px: Workers list has 12 small targets (6 checkboxes at 20×20, 6 name links 24 px high); the Team tab has 6 checkboxes at 24×24; Dashboard, Projects, Purchases, Stock and Billing have card title links 24 px high. Cards do not look tappable and the title is the only link.

**Fix:** Give checkboxes a 44×44 tap area and make the whole card the link, with a visible chevron.

**Evidence:** /workers, project Team tab, /dashboard, /projects, /stock, /purchasing, /billing at 375 px. **Status:** Measured.

### UX-10 · Medium · Wording: Date fields show the browser's mm/dd/yyyy while the rest of the app reads "12 Dec 2026"

Every date input (Record a cost, Move stock, Record delivery, Record a payment, New payroll run, time clock day) shows "12/12/2026" or "mm/dd/yyyy". In the Philippines a day and month swap is an easy mistake.

**Fix:** Show the chosen date in the app format beside the field, or use a date control whose display follows the app locale.

**Evidence:** all date inputs, all roles. **Status:** Seen in the rendered walkthrough.

### UX-11 · Medium · Missing state: A purchase order page has no way to record the supplier's invoice

An approved order shows "Invoiced so far" and "Invoices against this order", but its only actions are "Record delivery" and "Close order". Matching an invoice lives in "Record a cost" on a project, which the Accountant does not have on the Costs tab.

**Fix:** Add "Record invoice" to the order page that opens Record a cost already matched to this order.

**Evidence:** purchase order page (PO-0001, approved), Accountant, desktop. **Status:** Seen in the rendered walkthrough.

### UX-12 · Medium · Information load: The subcontract list mixes amounts with and without VAT in one column

"Revised sum" shows "₱480,000.00 VAT included" on one row and "₱2,900,000.00 before VAT" on the next; Certified is before VAT while Owed reads as VAT included. The column cannot be compared or added.

**Fix:** Show one basis per column (the company's comparison setting) with a note for the other.

**Evidence:** /subcontracts, Accountant, desktop. **Status:** Seen in the rendered walkthrough.

### UX-13 · Medium · Information load: The worker page shows nine actions at once and repeats the project on every attendance row

Change status, Move to another project, Release from the project, Change pay rate, Change contributions, Reissue badge code, Add a case and Edit profile (twice) are all visible. "Recent attendance" repeats the same project link on all seven rows.

**Fix:** Group actions into one menu per card, and drop the project from each row when it is the same.

**Evidence:** /workers/{id}, HR officer, phone (2.3 screens, 24 buttons and links). **Status:** Seen in the rendered walkthrough.

### UX-14 · Low · Wording: Move stock offers an archived place unmarked, next to two near-identical names

The "To" list has "Warehouse", "Harbor Warehouse" (a project) and "Old School Annex". The stock list marks the last one "(archived)"; this list does not.

**Fix:** Label or hide archived places in "To" and qualify "Warehouse" (for example "Main warehouse").

**Evidence:** /stock/{item} → Move stock, Warehouse Keeper, phone. **Status:** Seen in the rendered walkthrough.

### UX-15 · Low · Information load: The Workers list shows row checkboxes before any bulk action exists, and seven status chips

Every row has a checkbox with no visible purpose until one is ticked. The status filter shows seven chips including Resigned, Retired and Terminated.

**Fix:** Say in one line what selecting does or show the checkbox only when it is useful; fold rarely used statuses under "More".

**Evidence:** /workers, HR officer. **Status:** Seen in the rendered walkthrough.

### UX-16 · Low · Wording: Time clock pages use system words and repeat prompts

The page shows "Choose a project" twice (the select and the empty state). Buttons read "Import a machine's file" and "Confirm all clean rows". The Badges empty state mentions "issue codes to everyone who has none" with no such button on the page. Admin → Time clocks says "Needs setup — Register a time clock below" above two registered clocks.

**Fix:** Keep one prompt; rename to "Import a file from the time clock" and "Confirm all matching rows"; show the issue-codes button or drop the sentence; change the banner to say a clock is registered but has not sent scans yet.

**Evidence:** /time-clock, /time-clock/badges, /admin/time-clocks. **Status:** Seen in the rendered walkthrough.

### UX-17 · Low · Bug: A mistyped address under /time-clock shows a technical error with "Try again"

/time-clock/devices is read as a project id and the page says "That request couldn't be read — Something in the request isn't in the expected form. Reload the page and try again." Reloading cannot fix a wrong address.

**Fix:** Send a malformed project id to the "We can't find that page" screen.

**Evidence:** /time-clock/devices, desktop. **Status:** Seen in the rendered walkthrough.

### UX-18 · Low · Redundancy: Payslip detail repeats each label and offers two ways to change a deduction

Each deduction reads "SSS contribution / SSS, calculated". Each worker has "Edit deductions" and an "Adjust" link per line. A system sentence explains the monthly-table estimate on every payslip.

**Fix:** Show the label once with "calculated" as a small tag, keep one way to change a deduction, and move the estimate sentence to a help line.

**Evidence:** /payroll/{run} → Show details, HR officer, phone. **Status:** Seen in the rendered walkthrough.

### UX-19 · Low · Wording: Quantities and currency are formatted differently on the same screen

A purchase order shows "2000 m² at ₱790.00" and "30000 pc" without thousands separators beside "Ordered 2,000 m²". The activity log writes "PHP 2,500.00" instead of "₱2,500.00". The client has four separate quantity formatters with two locales, and one hard-coded peso sign.

**Fix:** Use one shared quantity formatter with grouping, and the shared money formatter in activity text.

**Evidence:** `purchase order page, /admin/audit`; `web/src/app/features/inventory/inventory-presentation.ts:59`; `web/src/app/features/purchasing/purchasing-presentation.ts:130`; `web/src/app/features/site-diary/site-diary-presentation.ts:51`; `web/src/app/features/progress/progress-presentation.ts:37-38`. **Status:** Seen in the rendered walkthrough.

### UX-20 · Low · Wording: Subcontract pages use "Not placed in the work breakdown" and show five figures per claim unexplained

Each claim shows Work to date, This claim, With VAT, To pay and Still owed, with nothing saying how To pay is reached (retention, withholding). The "costs" links are 31×19 px.

**Fix:** Say "Not assigned to a division", and add one line under To pay that names the deductions.

**Evidence:** /subcontracts/{id}, Accountant, desktop. **Status:** Seen in the rendered walkthrough.

### UX-21 · Low · Usability: Record payment opens with the whole balance and "Bank transfer" filled in

The amount opens at the full outstanding ₱3,618,535.71. Over-paying is blocked with a clear message, but a partial payment has to be typed over a prefilled total.

**Fix:** Leave the amount empty with a "Pay in full" shortcut.

**Evidence:** /billing → bill → Record payment, Accountant, desktop. **Status:** Seen in the rendered walkthrough.

### UX-22 · Low · Redundancy: Billing shows the same overdue amount three times

"Still to collect ₱3,618,535.71", "Overdue ₱3,618,535.71" and the row chip "₱3,618,535.71 overdue" are one figure.

**Fix:** Hide the Overdue tile when it equals Still to collect.

**Evidence:** /billing, Accountant, desktop. **Status:** Seen in the rendered walkthrough.

### UX-23 · Low · Missing state: The Accountant's "Admin" entry opens only the activity log

The navigation says Admin, but the page is the activity log with no other tabs, so the label promises more than the person gets.

**Fix:** Name the entry "Activity log" for roles that have only that.

**Evidence:** sidebar, Accountant, desktop. **Status:** Seen in the rendered walkthrough.

### UX-24 · Low · Information load: Company settings runs 2.6 screens on a phone

Company, tax and pay, time clock and VAT comparison sit on one page of 250 words, with long system hints such as the pay-runs-a-month explanation. The currency is a free three-letter text box with no warning that existing amounts are not converted.

**Fix:** Group into sections (Pay, Time clock, Reports) with hints behind a short label; make currency a select with a plain warning.

**Evidence:** /admin/settings at 375 px; `web/src/app/features/admin/settings/company-settings-page.html:40-55`. **Status:** Seen in the rendered walkthrough.

### UX-25 · Low · Layout: On a phone, a change order puts Approve above the lines being approved

"Approve change order", "Reject" and "Discard" come before the Lines card, below the full project header, so the decision is asked before its subject is shown.

**Fix:** Show the lines (or a one-line summary) above the buttons and move Discard away from Approve.

**Evidence:** project Changes → change order, manager, phone. **Status:** Seen in the rendered walkthrough.

### UX-26 · Low · Layout: Small layout breaks on a phone

In Add task, the "You" caption under the person's name overlaps the next row, and the people list scrolls inside a scrolling dialog. On the Budget tab the forecast sentence ends with a lone full stop on its own line, and the "By division / By sub-project / By type" switch wraps with one option orphaned.

**Fix:** Put "You" on the name's line and remove the inner scroll; keep the full stop with its sentence; shorten the switch labels to fit one row.

**Evidence:** /tasks → Add task; project Budget tab at 375 px. **Status:** Measured.

### UX-27 · Low · Wording: A read-only person sees a to-do heading on the Team tab

A Viewer sees "6 workers not recorded yet" and then "No hours recorded" six times. They cannot record anything, so it reads as a task.

**Fix:** For read-only roles say "No attendance recorded for this day yet" once.

**Evidence:** project Team tab, Viewer, phone. **Status:** Seen in the rendered walkthrough.

### UX-28 · Low · Information load: Four separate counters answer "what is waiting on me"

The bell showed 2, the Needs action badge 9, the dashboard banner has its own count, and each Needs action group shows a "1" chip with an identical "Open" button. Needs action, Tasks and the bell are three places with their own requests.

**Fix:** Hide the chip at 1 and make the row itself the link. Consider folding task and notification counts into the one Needs action answer.

**Evidence:** /needs-action, shell header; `web/src/app/features/needs-action/needs-action-state.ts`; `web/src/app/features/collaboration/notification-bell-state.ts`. **Status:** Seen in the rendered walkthrough.

### UX-29 · Low · Missing state: Sign-in gives no help for a forgotten password and no word after signing out

The sign-in page has no "ask your administrator" line, so a locked-out worker has no instruction. Signing out lands on the same page with no confirmation.

**Fix:** Add one line under the form and a "You've been signed out" message.

**Evidence:** /sign-in; `web/src/app/features/auth/sign-in-page.html:12-19`. **Status:** Seen in the rendered walkthrough.

### UX-30 · Low · Wording: The same things have different names in different places

A supplier is a "firm" on the form ("Add a firm") and a "supplier" on its back link. The navigation says "Needs action", the page "Needs your action". Taking something out of totals is "Remove" for budget lines and attendance but "Void" for costs, bills, documents and payments. The bond filter is labelled "Whose".

**Fix:** Pick one word for each and apply it across features.

**Evidence:** `web/src/app/features/purchasing/supplier-form-page.html:1-3`; `web/src/app/core/layout/navigation.ts:26`; `web/src/app/features/bonds/bonds-page.ts:118-120`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

## Angular client

What the client source shows: lost work, loading and error states, accessibility, reuse, tests.

### WEB-1 · High · Lost work: Typed work is lost without warning when a form or dialog is left

There is no leave guard anywhere in the client. Every dialog closes on Escape or a tap outside it, with no check for typed content; the walkthrough confirmed text vanishing from Add task and Record a cost. Full-page forms have "Cancel" links that leave at once. On the attendance sheet, only a date change is guarded: switching tab, tapping the bottom bar or pressing Back drops a whole crew's hours.

**Fix:** Give the shared dialog a "has changes" input that asks "Discard what you typed?" before closing, and add one route leave guard for the form pages and the attendance sheet.

**Evidence:** `web/src/app/shared/ui/dialog/dialog.ts:160-180`; `web/src/app/features/workforce/project-team-tab/project-team-tab.ts:127-134`; `no canDeactivate or beforeunload in web/src`. **Status:** Confirmed by reading the code path.

### WEB-2 · Medium · Lost work: A session that expires mid-entry discards what was typed

Any 401 clears the session and goes to sign-in. The return address brings the person back to the page, but not to the values they had typed.

**Fix:** Keep drafts for the attendance sheet, site diary and long forms (progress entry already has one), or warn before the session ends.

**Evidence:** `web/src/app/core/api/auth-interceptor.ts:22-27`; `web/src/app/features/progress/progress-draft.ts`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-3 · Medium · Duplicates: Four create actions have no duplicate protection

Creating a project, a user, a supplier and a holiday send no request id, and the server contracts for projects, suppliers and users accept none. About 35 other create paths do. A double tap or a retry after a dropped connection on site can send the same create twice.

**Fix:** Add a client request id to these four requests and honour it on the server.

**Evidence:** `web/src/app/features/projects/projects-api.ts:31`; `web/src/app/features/admin/users/users-api.ts:19`; `web/src/app/features/purchasing/purchasing-api.ts:120`; `web/src/app/features/payroll/pay-rules-api.ts:31`. **Status:** Confirmed by reading the code path.

### WEB-4 · Medium · Error state: A page that fails to download leaves the person on a dead tap

Every feature is loaded on demand, nothing is preloaded, and there is no handler for a failed navigation. On a weak site signal, tapping a navigation entry whose code fails to download does nothing: no message, no retry.

**Fix:** Add a navigation error handler that shows "Can't load this page. Try again", and preload features after the first page.

**Evidence:** `web/src/app/app.config.ts:14-34`. **Status:** Confirmed by reading the code path.

### WEB-5 · Medium · Loading state: Four hand-written paged lists can show the wrong page on a slow connection

The billing page, the project billing tab, the project changes tab and the time clock review page load pages without cancelling the previous request, so page 3 can be overwritten by a late page 2. Three of them also keep the page number out of the address, so refresh, Back and shared links lose it. The other 21 lists use the shared, safe pattern.

**Fix:** Move these four to the shared list query and resource pattern.

**Evidence:** `web/src/app/features/billing/billing-page.ts:244, 278-289`; `web/src/app/features/billing/project-billing-tab/project-billing-tab.ts:115, 223`; `web/src/app/features/change-orders/project-changes-tab/project-changes-tab.ts:164`; `web/src/app/features/timeclock/time-clock-review-page.ts:591`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-6 · Medium · Performance: The dashboard loads and draws every project with no paging

The dashboard report returns every project and the client sorts them all. There is no pager, unlike the project list. A company with many projects gets one long card list on a phone. Not measured: the demo has one active project.

**Fix:** Page or limit the list on the server and sort there.

**Evidence:** `web/src/app/features/dashboard/dashboard-api.ts:11-14`; `web/src/app/features/dashboard/dashboard-page.ts:84-88`. **Status:** Confirmed by reading the code path.

### WEB-7 · Medium · Accessibility: Search, filter and page changes are not announced to screen readers

Only seven files use a live region. List pages set a busy flag but never announce the result, the pager summary is static, and focus is dropped when "Next" becomes disabled on the last page. Toasts all use the polite role, even errors, and vanish after 5 to 9 seconds with no pause on focus.

**Fix:** Put a visually hidden live summary ("12 projects") in the shared pager, keep focus on the pager, and announce error toasts assertively.

**Evidence:** `web/src/app/shared/ui/pager/pager.ts:14`; `web/src/app/shared/ui/toast-host/toast-host.ts:14`; `web/src/app/core/notifications/toast-service.ts:57-58`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-8 · Medium · Navigation: Navigation is long, and several destinations are reachable only by a side link

There are 12 navigation entries; an Administrator on a phone gets 4 in the bar and 8 behind "More". Meanwhile the Bonds register is linked only from Billing and project cards, time clock review only from a secondary button on Workers, pay rules, contribution tables and holidays only from quiet links at the foot of Payroll, and the schedule only inside the Progress tab.

**Fix:** Group entries (Money, People, Site) or order them by role, and give the hidden destinations an entry or a hub page.

**Evidence:** `web/src/app/core/layout/navigation.ts:18-90`; `web/src/app/features/billing/billing-page.ts:40`; `web/src/app/features/workforce/workers-page.html:2-6`; `web/src/app/features/payroll/payroll-page.html:128-130`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-9 · Medium · Reuse: Seven near-identical "reason and confirm" dialogs, and shared helpers living inside features

Billing and costing each have a ReasonDialog with the same selector; documents, site diary, attendance, comments and payroll have their own. That is about 970 lines of the same dialog. There are also four separate request-id helpers (two fall back to Math.random), and helpers such as costing's request id (imported 16 times) and workforce's form-failure (24 times) are used across features from inside one.

**Fix:** Promote one reason dialog, one request-id helper, form-failure and the scroll-region helpers to shared.

**Evidence:** `web/src/app/features/billing/reason-dialog.ts:29`; `web/src/app/features/costing/ui/reason-dialog.ts:26`; `web/src/app/features/costing/client-request-id.ts:2`; `web/src/app/features/inventory/request-id.ts:18`; `web/src/app/features/workforce/request-id.ts:6`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-10 · Medium · Test gap: Shared building blocks and money-moving dialogs have no tests of their own

No spec file sits beside the shared dialog (focus trap), form field, pager, tab row, status chip, toast host, or the shared validators and server-error mapping. In features: the change order line dialog (557 lines, the largest), the subcontract form, claim and payment dialogs, the payroll approve, void and deductions dialogs, user list and password reset, and most worker dialogs. A larger page spec may cover some indirectly; that was not checked.

**Fix:** Add specs for the shared dialog, form field and pager first, then the claim, payment and payroll approval dialogs.

**Evidence:** `web/src/app/shared/ui/dialog/dialog.ts`; `web/src/app/features/change-orders/change-order-line-dialog.ts`; `web/src/app/features/subcontracts/claim-dialog.ts`; `web/src/app/features/payroll/approve-run-dialog.ts`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-11 · Low · Performance: Start-up and the payroll run page make their requests one after another

App start waits for the anti-forgery call and then the session call before first paint, then fires two count calls. The payroll run page loads the run, then the statutory status, then the run's statutory figures in sequence. Not measured.

**Fix:** Run the independent calls in parallel. Measure a cold load on throttled 4G before and after.

**Evidence:** `web/src/app/core/session/session-state.ts:58-66`; `web/src/app/features/payroll/payroll-run-page.ts:232-241`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-12 · Low · Architecture: One client preview repeats the server's rounding rule

The budget and cost line amount preview recomputes quantity × unit cost with half-away-from-zero rounding in TypeScript. It is labelled preview-only and saved figures come from the server, but the claim and bill dialogs use a server preview instead.

**Fix:** Use a server preview here too, so the rule lives in one place.

**Evidence:** `web/src/app/features/costing/line-amount.ts:23-38`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### WEB-13 · Low · Small items: Smaller items found in the source

The 13th-month page takes the year from the browser clock where everything else uses the company time zone (wrong around New Year). Document upload shows no progress, only a busy button. Each menu instance listens to window scroll and resize even when closed, and the attendance sheet has one per row. Three time clock files use pixel breakpoints where the rest use the shared rem values. The page heading falls back to the company name while a page loads, and only 11 routes set a browser title.

**Fix:** Use the company date on the 13th-month page, report upload progress, attach menu listeners only while open, and use the shared breakpoints.

**Evidence:** `web/src/app/features/payroll/thirteenth-month-page.ts:88`; `web/src/app/features/documents/documents-api.ts`; `web/src/app/shared/ui/menu/menu.ts:38-43`; `web/src/app/core/layout/page-title-state.ts:19-23`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

## Tooling and operations

Local setup, CI, dependencies, deployment readiness.

### OPS-1 · Medium · Readiness: Deployment has never been exercised end to end

The deployment doc still says the Dockerfiles, nginx and compose files were "not built or run". CI now builds both images on every push, so that note is partly stale, but nothing runs the composed stack, there is no staging environment or deploy pipeline, and backups, restore checks and alerts exist as runbooks only. The first real deployment will be the first test of the whole stack behind a TLS proxy.

**Fix:** Add a CI job that starts the compose stack and runs the smoke checks from the runbook (health, version, sign-in). Update the verification note. Name an owner for backups and alerts before go-live.

**Evidence:** `docs/operations/deployment.md:6-9`; `.github/workflows/ci.yml (images job)`; `docs/operations/backup-and-restore.md:51-57`. **Status:** Confirmed by reading the code path.

### OPS-2 · Medium · Test gap: No browser-level tests and no lint step for the client

The guidelines mention Playwright journeys, but the repository has none: nothing drives the real client against the real API. The round trip between the two is proven only by tests that fake one side. There is also no ESLint configuration; formatting relies on Prettier being run by hand.

**Fix:** Add a handful of browser journeys for the money paths (record a cost, approve a change order, issue a bill, run payroll) against the seeded demo company, and an ESLint step with the Angular and accessibility template rules.

**Evidence:** `web/ (no e2e folder, no eslint config)`; `AGENTS.md (test posture)`. **Status:** Confirmed by reading the code path.

### OPS-3 · Low · Setup: The pinned .NET SDK version blocks a local build on a machine one feature band behind

global.json pins SDK 10.0.403 with roll-forward to the latest patch only. This machine has 10.0.302, so every dotnet command inside the repository fails with "A compatible .NET SDK was not found". The API builds cleanly with 10.0.302 (0 warnings, 0 errors) when the pin is bypassed.

**Fix:** Install 10.0.4xx, or relax roll-forward to latestFeature and say so in the README.

**Evidence:** `global.json`; `local build of src/ConstructOPX.Api with SDK 10.0.302`. **Status:** Reproduced on the running app with demo data.

### OPS-4 · Low · Hygiene: The main branch is unprotected, and CI runs on deprecated action versions

GitHub reports no branch protection on main, so a direct push can skip CI. The v4 checkout, setup and upload actions log a Node 20 deprecation warning on every run. Angular is one minor version behind (22.2 → 22.3).

**Fix:** Require the CI checks and a pull request on main; move to the current action versions; take the Angular patch update.

**Evidence:** `gh api branches/main/protection: not protected`; CI run 43530899308 warnings; npm outdated. **Status:** Confirmed by reading the code path.

### OPS-5 · Low · Watch: The first-load bundle is 41 kB under its warning budget

The production build's initial bundle is 358.50 kB raw (97.41 kB transferred) against a 400 kB warning and 700 kB error budget. It is healthy today with little headroom before CI starts warning.

**Fix:** No action now. Keep new shared code out of the initial bundle.

**Evidence:** CI run 43530899308 (web build); `web/angular.json:37-48`. **Status:** Measured.

## Product gaps and owner decisions

Things that are missing or still waiting on a decision, not defects.

### PRD-1 · Medium · Gap: There is no Site Engineer or Foreman role

The guidelines design for site engineers and foremen on phones, but the roles are Administrator, Project Manager, Cost Engineer, Accountant, Warehouse Keeper, HR Officer and Viewer. Site staff must be given Project Manager (broad access and a long navigation) or Viewer (read-only).

**Fix:** Add a site role limited to its projects: attendance, progress, site diary, deliveries and tasks.

**Evidence:** `web/src/app/core/session/roles.ts:11-48`; `docs/development/standards-deviations.md:30`. **Status:** Confirmed by reading the code path.

### PRD-2 · Medium · Gap: Payroll stops at the register: no payslips, remittance files, leave credits or recurring deductions

No code exists for per-worker payslips, the government remittance files (SSS R3, PhilHealth RF-1, Pag-IBIG MCRF, BIR 1601-C and 2316), service incentive leave credits (on leave is unpaid only), or loans and recurring deductions, which are retyped on every run.

**Fix:** Payslips first (every worker asks for one), then recurring deductions, then the remittance files.

**Evidence:** `src/ConstructOPX.Application/Features/Payroll`; `src/ConstructOPX.Application/Features/Statutory`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PRD-3 · Medium · Gap: Stock covers tools and equipment only; consumable materials and deliveries do not reach it

Inventory tracks tools, equipment and machinery. Cement, rebar and other materials are not stocked, and a recorded delivery does not update stock (documented as not built). A warehouse keeper counts materials outside the system.

**Fix:** Decide whether materials stock is in scope; if so, receive deliveries into stock.

**Evidence:** docs/business-rules.md section 7 and 12.5 ("Not built, deliberately"). **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PRD-6 · Medium · Decision: Five feature areas run on defaults the owner has not confirmed

The rules mark the defaults for the schedule (11.6), time clock (17.9), site diary (18.8), documents (19.4) and tasks and notifications (20.5) as "not yet confirmed by the owner". Two payroll defaults also need a decision: night differential on overtime hours is paid on the plain rate (₱20.00 for two hours at ₱100, where the usual computation on the overtime rate gives ₱25.00), and time clock rounding to the nearest 15 minutes can move a day by up to 7 minutes 29 seconds either way.

**Fix:** Walk the five lists with the owner and record each as confirmed or changed.

**Evidence:** `docs/business-rules.md:564-565, 894-912, 1503-1518`; `src/ConstructOPX.Domain/Features/Payroll/PayrollCalculator.cs:152-154`. **Status:** Confirmed by reading the code path.

### PRD-4 · Low · Gap: Goods received but not yet invoiced are invisible in cost

Committed cost stays at the order value until an invoice is matched. A "received, not invoiced" figure per project would show exposure earlier. The cost summary CSV is also thinner than the screen it exports: no project total, committed, forecast or margin.

**Fix:** Add the received-not-invoiced figure and export the same totals the dashboard shows.

**Evidence:** `docs/business-rules.md:721`; `src/ConstructOPX.Application/Features/Costing/CostReportService.cs`. **Status:** Found by a reviewer who read the full code path; not re-checked a second time.

### PRD-5 · Low · Gap: Nothing is sent to anyone: no email, text or push

Notifications live inside the app only; the readiness page reports "Email delivery: not set up". Expiring bonds, overdue bills and approvals wait until the person opens the app.

**Fix:** Choose a provider and add delivery behind the existing capability check, with the in-app list staying the primary path.

**Evidence:** `docs/business-rules.md:1732`; `docs/development/coordination-spec.md:20-23`. **Status:** Confirmed by reading the code path.

## Phone measurements (375 px)

Screens is page height divided by the 812 px screen. Controls counts visible buttons, links and inputs. No page scrolled sideways.

| Role | Page | Screens | Words | Controls | Under 44 px |
| --- | --- | ---: | ---: | ---: | ---: |
| — | /sign-in | 1.0 | 15 | 1 | 0 |
| Project Manager | /dashboard | 1.5 | 108 | 11 | 3 |
| Project Manager | /needs-action | 2.8 | 192 | 17 | 0 |
| Project Manager | /projects | 1.0 | 69 | 17 | 2 |
| Project Manager | project · Overview | 2.0 | 151 | 31 | 0 |
| Project Manager | project · Budget | 6.2 | 518 | 35 | 0 |
| Project Manager | project · Progress | 3.2 | 326 | 55 | 0 |
| Project Manager | project · Changes | 1.8 | 148 | 27 | 0 |
| Project Manager | project · Costs | 3.6 | 363 | 25 | 0 |
| Project Manager | project · Purchases | 1.3 | 84 | 27 | 2 |
| Project Manager | project · Subcontracts | 1.0 | 77 | 26 | 0 |
| Project Manager | project · Billing | 2.3 | 163 | 31 | 3 |
| Project Manager | project · Team | 2.7 | 221 | 55 | 6 |
| Project Manager | project · Stock | 1.0 | 67 | 26 | 3 |
| Project Manager | project · Diary | 2.0 | 235 | 32 | 0 |
| Project Manager | project · Documents | 1.8 | 137 | 32 | 0 |
| Project Manager | /tasks | 1.0 | 37 | 13 | 0 |
| Project Manager | /purchasing | 1.3 | 89 | 19 | 2 |
| Project Manager | /subcontracts | 1.0 | 72 | 16 | 0 |
| Project Manager | /billing | 1.0 | 42 | 10 | 1 |
| Warehouse Keeper | /stock | 1.0 | 73 | 16 | 4 |
| Warehouse Keeper | /stock/{item} | 1.4 | 87 | 13 | 0 |
| Warehouse Keeper | /receiving | 1.0 | 46 | 10 | 0 |
| Warehouse Keeper | /receiving/{order} | 1.1 | 81 | 11 | 0 |
| HR Officer | /workers | 1.4 | 105 | 23 | 12 |
| HR Officer | /workers/{id} | 2.3 | 151 | 24 | 0 |
| HR Officer | /payroll/new | 1.0 | 83 | 11 | 0 |
| HR Officer | /payroll/{run} | 3.3 | 331 | 24 | 0 |
| HR Officer | /time-clock/{project} | 2.1 | 151 | 25 | 0 |
| Administrator | /admin/users | 2.1 | 129 | 28 | 0 |
| Administrator | /admin/settings | 2.6 | 250 | 14 | 2 |
| Administrator | /admin/readiness | 1.4 | 174 | 13 | 0 |
| Administrator | /admin/audit | 1.2 | 115 | 14 | 0 |
| Viewer | /workers/{id} | 1.5 | 125 | 16 | 0 |

## How this was done, and what was not

**Done**

* Five independent audits: security, commercial backend, workforce and payroll backend, Angular source, and a rendered walkthrough of the running app as seven roles at 375 × 812 and 1440 × 900.
* The API and client were run locally against a throwaway database seeded with the demo company. The two High defects in money and pay were reproduced there. The database was dropped and both servers stopped afterwards.
* CI evidence was read from the last run on main (run 43530899308, all jobs green). Both source guards were run locally and pass. `dotnet list package --vulnerable` and `npm audit` were run.
* GitHub was asked for the repository's visibility and branch protection.

**Not done**

* The full test suites were not run locally: the pinned SDK is not installed (OPS-3) and Docker was stopped. CI's results on the same commit stand in for them.
* No performance measurements at volume. The demo company has one active project, so the three performance findings are from reading the queries and are marked Suspected or unmeasured. Each names what to measure.
* Not walked on screen: the kiosk in run mode (no device key), the tablet width, CSV downloads, and the create forms for users, stock items, bonds, purchase orders and subcontracts. Cost Engineer and Accountant were walked on desktop only.
* Not read in the backend: receiving, schedule rounding, the progress report builder, bonds, needs-action rules, comments and notifications, time clock file import, and migrations.
* Findings marked "Reviewed" were found by a reviewer who read the full code path; the High and most Medium items were then re-read or reproduced. The legacy secret files were confirmed by name only; none was opened.

Performance: no measurable path touched (a documentation-only change). The audit itself measured the first-load bundle (358.50 kB raw, 97.41 kB transferred) and nothing at volume.
