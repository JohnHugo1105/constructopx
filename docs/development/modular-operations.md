# Modular subscriptions and shop operations

## Outcome and scope

A construction company can keep project controls, choose individual capabilities, see the exact PHP price before committing and request a paid term. Its administrator cannot mark a payment received. A shop clerk can record each job once. Warehouse, accounts and management work from the corresponding stock movements, customer balances, collections, expenses and closing records. Do not import private spreadsheet data into fixtures, production or this review.

## Product evidence, 12 December 2026

- [DriveOPX public catalog](https://driveopx.com/api/public/subscriptions/plans) returned Essentials v1 at ₱99 flexible monthly, Starter/Core/Pro v5 at ₱199/399/599 flexible and ₱599/799/999 fixed with a three-month commitment. Both monthly and commission waiver flags were true. The proposed ₱129 base and v6 packaging in the repository are publication instructions. Public prices alone do not establish what a particular host pays. Four listed add-ons included Marketing with an Automation prerequisite. Reviewed DriveOPX at e00b32a9, especially SubscriptionAddOnUseCases and the catalog publication notes.
- [CounterOPX public catalog](https://counteropx.com/api/public/plans) returned Build Your Own, Starter, Full Operations and Growth Multi-Branch + AI at ₱129/249/399/699 monthly plus trial. Quarterly and annual prices are separate. Six of nine module products were live. Reviewed CounterOPX at 0fb4383a, especially ModularCatalogRules.Normalize, EntitlementService and decision 0060. Included features and requested extras must never be charged twice.
- Adopt customer choice, server pricing, distinct commercial and operational permissions, protected terms and visibly unavailable pricing. Rental commissions, per-register charges, waivers, provider checkout and sister product prices do not carry over.

## Implementation sequence and acceptance

1. **Plans and access.** Preserve the existing feature set for existing organizations. Include the project directory, budget, actual costs, change control, staff directory, core reporting, collaboration and administration. Offer purchasing/receiving, stock and custody, payroll/time clock, client billing, subcontracts, field planning, shop operations and cash management independently. Use configurable PHP rates, development examples only, optional bundles and explicit periods. Show an itemized quote, freeze the accepted terms and prevent duplicate subscriptions. Only the deployment operator can confirm a matching offline payment. No automatic charge, proration or silent renewal. An expired term cannot authorize new paid work. Retain history, company separation, role checks and existing cost totals.
2. **Shop and customer accounts.** Distinguish department, job order and receipt references. Offer a short walk-in path, named accounts, internal department/equipment or project work and stage tracking independent of payment. Record prices, discounts, commissions, labor and materials. Internal jobs cannot inflate sales. Post linked project costs once. Select jobs for printable customer billing, track due dates, part payments and outstanding amounts. Keep pending, cleared and returned cheques distinct.
3. **Stock and custody.** Reuse the stock ledger and worker directory. Issue consumables to an employee and department or job, lend tools, identify outstanding loans and record inspected returns. Prevent negative balances, duplicate returns and duplicate material cost.
4. **Cash and funding.** Record cash, wallet, bank and cheque movements, account transfers, opening amounts, expenses, recurring obligations and settlements. Reconcile expected and counted balances. Prevent backdating into closed records. Keep transfers out of sales and spending. Preserve corrections and references.
5. **Reports and experience.** Derive departmental sales, payment breakdowns, receivables, funding, daily movement and direct job contribution from the same records. Distinguish cash movement from earnings. Provide register exports for review. Keep phone workflows short and role appropriate. Use ordinary billing requests and review exports without claiming tax accreditation or automatically moving funds.

## Validation plan

- Prove catalog overlap, stale quote rejection, tenant boundaries, role restrictions, expiry, legacy grants, retry safety, version conflicts and payment confirmation authority.
- Exercise sales versus later collections, internal charging, partial payments across jobs, cheque clearance, consumables and loans, reversals, transfers, due items and closing variance on isolated SQL Server. Reconcile a synthetic day of ₱19,634 receipts, ₱2,413 cash expenses and a ₱200 wallet-to-cash transfer to ₱17,221 combined change.
- Check clean and populated upgrades, model drift and idempotent replay. Run focused tests first, then applicable shared-access checks. Verify the real API round trip and rendered phone/tablet/desktop flows. Request an independent read-only review after validation.
- Performance: access checks, new lists, reporting and writes change. Compare bounded statement counts and initial row counts on small and populated data. Preserve complete totals across pages.

## Delivery and verification

See [business rules](../business-rules.md#optional-features-and-paid-terms) and [operator instructions](../operations/modular-subscriptions.md). Code through c89ba96 was independently reviewed. The browser exercised synthetic data only, with local Angular, ASP.NET Core and an isolated SQL Server 2022. Nothing was imported from a customer ledger. Prices in Development are examples.

### Presentation review

Local Chrome at localhost:4200, against a9f282d and the working changes delivered in f3cc6cb and 57ae7a0. The administrator chose the plan, acted as counter clerk and accountant for the payment and close screens, and issued and received tools as warehouse staff. A separate restricted-role API test established the clerk's permission boundary. Review covered core workflows and error paths described below. It did not test every role in the browser, every historical screen, other engines or assistive technology.

#### 1. How complex is the page to the target end user?

Manageable. The administrator can pick from eight features and one term. The clerk opens New job, with price and payment on the first form. Costs, references and tax stay folded. Warehouse staff see the next fields after picking an item. Reconciliation is a disclosure on the daily cash page.

#### 2. How much information is given? is it too much or to little?

Enough for the checked tasks. A partial payment changed the current balance to ₱6,262.00. The report distinguishes today's sales from posted receipts. The cash page now identifies the current funding window even when looking at a past day.

#### 3. Are the text, wordings, descriptions too vague, too technical?

Clear after changing the generic date disclosure on lists without export and distinguishing “Funding received” from job collections. An active subscription explains when selection can change. A company using another operating currency sees why Shop and Cash are unavailable.

#### 4. How is the design of the UI presented in terms of visually, does the elements, components are grouped and visually leads the user naturally making sense of what's the intent of the UI

Initially the stock search overlapped the supplies link. Search and category filters now wrap. The final 375, 768 and 1440 px checks found no horizontal document overflow. The billing print check hid the app header and retained the current balance. The fully rendered sample also verified letter amounts, reversal labels and current totals.

#### 5. Are there redundant controls, text, or values that do not add sense or value?

Removed repeated item text and the export label from lists without an export action. A billed job offers payment and an existing statement. The renewal view locks changes that would fail before expiry.

### Measured checks

Phone at 375 × 812, using document height divided by viewport height, main-region innerText tokens and rendered button elements. Native select options count toward the text measure. Links styled as buttons remain links. The baseline build used the same local data and API. Newly introduced workflows have no prior page.

| View | Before, screens / words / buttons | After, screens / words / buttons |
| --- | --- | --- |
| Admin settings with navigation | 2.55 / 235 / 2 | 2.55 / 234 / 2 |
| New user | 2.10 / 138 / 2 | 2.25 / 151 / 2 |
| Stock | 1.15 / 63 / 4 | 1.28 / 66 / 5 |
| Subcontracts without Purchasing | 1.00 / 60 / 5 | 1.14 / 61 / 5 |
| New subcontract with existing firms | 1.75 / 886 / 1 | 1.75 / 886 / 1 |
| Supplier list without Purchasing | Access refused | 1.79 / 87 / 3 |
| Subscription with active term | New | 2.25 / 188 / 2 |
| Jobs, two rows | New | 1.20 / 64 / 8 |
| Internal work, reference section expanded | New | 1.90 / 56 / 2 |
| Current statement | New | 1.00 / 54 / 2 |
| Daily report | New | 1.00 / 65 / 2 |
| Daily cash, no standalone funding | New | 1.00 / 33 / 3 |
| Reconcile | New | 1.49 / 61 / 3 |
| Schedule a bill | New | 1.66 / 58 / 2 |
| Employee supplies | New | 1.00 / 34 / 2 |
| Tool loan | New | 1.42 / 68 / 4 |

Chrome main-region axe checks at 375 px returned no violations in the sampled states. Existing small inputs in company settings and the subcontract form predate this change. The table is a measure of these fixtures, not a universal accessibility certification.

Performance: the warmed daily summary used 8 SQL statements with one job and 8 with three jobs, an expense and a transfer. OperationsApiTests asserts both counts, complete totals and a one-row page with three matching records. New registers default to 25 rows, capped at 100. No production load or long-history latency test was run.

### Failure and retest record

- An initial inventory test predated the tool purchase. Used the acquisition date and passed the loan and correction checks. SQLCMD needed quoted identifiers for filtered indexes. With `-I`, clean creation and populated upgrade each passed two script runs. The existing company retained mask 63 and no paid modules. EF reported no pending model changes.
- The navigation and inventory tests initially omitted new options. Updated their explicit expectations. Production Angular build and all 1,514 tests passed. Release .NET build and 1,451 tests passed, including 596 API and 23 persistence tests against SQL Server. Source guards passed. The npm high-severity gate passed with an existing moderate css-what advisory. The NuGet audit reported no affected packages.
- The real browser selected Shop, Cash and Stock. The server applied the development bundle and quoted ₱318.00. The operator command rejected ₱317.99, accepted the exact receipt and accepted an identical retry. The browser recorded a wallet sale, a billed job, a part payment, an expense, additional funding, a loan and inspection, and downloaded the job CSV. The corrected bill kept the void line and printed zero in words. No external money moved.
- Independent review identified currency eligibility, standalone funding, supplier access and correction of an unpaid billing error. Fixed all four. On re-review, a settings race required invalidating the organization's version on a new peso order. After that final fix the Release build and 10 focused SQL operations tests passed, including stale settings, pending settings, stale quote, currency-first and retry behavior. The reviewer approved c89ba96 and identified no outstanding blocker or cross-company grant.
- GitHub gates skip draft PRs. Local verification did not include the release-only Compose image smoke job. Run the repository CI workflow before merge, including `bash scripts/smoke-compose.sh http://127.0.0.1:8080 "$GITHUB_SHA"` against its isolated stack.
