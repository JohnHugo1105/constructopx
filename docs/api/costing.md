# Costing API

Budget lines (what a project plans to spend), cost entries (what it has spent), the reference data for their forms, and the
budget-against-actual reports. All routes are under `/api`, return JSON in camelCase, and send `Cache-Control: private, no-store`.
Money is `long` minor units in properties ending `Minor` (`125050` is 1,250.50). Quantities are `decimal` with at most 4 decimals.
Dates are `"2026-11-02"`. Writes need the anti-forgery header, like every other write.

## Endpoints

| Method and route | Permission |
| --- | --- |
| `GET /api/projects/{projectId}/budget-lines` | `costs.read` |
| `GET /api/projects/{projectId}/budget-lines/export` | `costs.read` |
| `POST /api/projects/{projectId}/budget-lines` | `costs.write` |
| `GET /api/budget-lines/{id}` | `costs.read` |
| `PUT /api/budget-lines/{id}` | `costs.write` |
| `POST /api/budget-lines/{id}/remove` | `costs.write` |
| `GET /api/projects/{projectId}/cost-entries` | `costs.read` |
| `GET /api/projects/{projectId}/cost-entries/export` | `costs.read` |
| `POST /api/projects/{projectId}/cost-entries` | `costs.write` |
| `GET /api/cost-entries/{id}` | `costs.read` |
| `PUT /api/cost-entries/{id}` | `costs.write` |
| `POST /api/cost-entries/{id}/void` | `costs.write` |
| `GET /api/costing/reference` | `costs.read` |
| `GET /api/reports/dashboard?includeArchived=false&search=&status=&page=1&pageSize=20` | `costs.read` |
| `GET /api/reports/outlook` | `costs.read` |
| `GET /api/projects/{id}/outlook` | `costs.read` |
| `GET /api/costing/line-total?quantity=&unitCostMinor=` | `costs.read` |
| `GET /api/projects/{id}/cost-summary` | `costs.read` |
| `GET /api/projects/{id}/cost-summary/export` | `costs.read` |

Roles: Administrator, Cost Engineer and Accountant read and write; Project Manager and Viewer only read; HR Officer and Warehouse
Keeper have no access. A project, line or entry of another company is `404`, never an empty list.

## Lists

Both lists return `{ items, total, page, pageSize, totals: { netMinor, vatMinor, grossMinor }, voidedCount }`. `totals` add up the **whole
filtered set**, not the page, and never include removed lines or voided entries (even when those are listed). `voidedCount` says how many
removed lines or voided entries match the same filters, whether they are listed or not, so a page offers them only where there are any.
Page size is at most 100.

Budget line filters: `subProjectId`, `division` (1 to 16), `itemType`, `search` (description, scopes, work-breakdown code),
`includeRemoved`. Order: work-breakdown order, unclassified last.

Cost entry filters: `subProjectId`, `division`, `itemType`, `origin` (`Manual`, `Payroll`, `Inventory`), `from` and `to` (entry date,
both inclusive), `search` (description, supplier, invoice number), `includeVoided`. Order: newest entry date first.

Search treats `%` and `_` literally. An unknown `itemType` or `origin`, or `to` before `from`, is a `422` field error.

## Writing

Create and update take: `subProjectId?`, `division?`, `mainScope?`, `subScope?`, `wbsCode?`, `description`, `itemType`, `quantity`,
`unit`, `unitCostMinor`, `vatTreatment`, `entryDate`, `remarks?`. Cost entries also take `sourceDealer` and `invoiceNumber`, both
required. Create takes `clientRequestId?` and update takes `version`. `itemType` is `Material`, `Labor`, `Equipment`, `Subcontract` or
`Other`; `vatTreatment` is `Inclusive` (the unit cost has VAT in it), `Exclusive` (VAT is added) or `Exempt`.

* **VAT rate is not a field.** The company's rate at the moment of entry is stored on the line (`vatRateBps`). A later change of the
  company rate never changes an existing line, and editing a line keeps its own rate. Net, VAT and gross are worked out once by the
  domain and stored; `net + vat == gross` always.
* Every problem is reported at once as `422` with `errors` keyed by field. A missing or unknown `itemType` or `vatTreatment` is a field
  error, not a `400`.
* A stale `version` is `409 concurrency_conflict`. An archived project refuses new lines and entries, and refuses edits, removals and
  voids, with `409 rule_violation` (restore the project first).
* A repeated `clientRequestId` returns the original record instead of making a second one. Reusing it for another project is `409`.
* `POST .../remove` (budget line) and `POST .../void` (cost entry) take `{ reason, version }`. The record stays, with the reason, who
  and when; it leaves the default list and every total. The typed reason stays on the record and is **not** written to the activity log
  (`BudgetLine.Removed`, `CostEntry.Voided`), like every other feature.
* **Matching a purchase order line on update:** an absent `purchaseOrderLineId` keeps the match; `clearPurchaseOrderLine: true` removes it
  (see the purchasing API).
* **Cost entry dates** may not be in the future, judged by "today" in the company's business time zone, never the UTC day.
* **Duplicate supplier invoices.** The same supplier and invoice number (ignoring case, spaces and punctuation in the invoice number;
  trimmed and case-insensitive supplier) can be recorded once per project while the first is posted. A second is `422` on
  `invoiceNumber` and says when the first was recorded. Voiding the first frees the invoice; another project is unaffected. If two
  people save it at the same moment, the database index lets one through and the other gets `409 rule_violation`.
* **System-made costs** (`origin` `Payroll`, `Inventory`, `Subcontract` or `Shop`) are listed with `canEdit: false`. They cannot be
  edited or voided here (`409`, with a message that names where to void it): void the payroll run, stock movement, subcontract claim
  or shop job that made the cost, and the cost goes with it.

## DTOs

`BudgetLineDto`: `id`, `projectId`, `subProjectId`, `subProjectName`, `division`, `mainScope`, `subScope`, `wbsCode`, `description`,
`itemType`, `quantity`, `unit`, `unitCostMinor`, `vatTreatment`, `vatRateBps`, `netMinor`, `vatMinor`, `grossMinor`, `entryDate`,
`remarks`, `status` (`Active`, `Removed`), `createdAtUtc`, `removedAtUtc`, `removedReason`, `version`.

`CostEntryDto`: the same fields except the removal ones, plus `origin` (`Manual`, `Payroll`, `Inventory`), `originReferenceId`,
`sourceDealer`, `invoiceNumber`, `status` (`Posted`, `Voided`), `voidedAtUtc`, `voidReason`, `canEdit`.

`CostingReferenceDto`: `divisions[] { number, mainScope, scopes[] { code, name } }`, `units[]`, `itemTypes[] { value, label }`,
`vatTreatments[] { value, label, hint }`, `vatRateBps`. Labels: "Unit cost includes VAT", "Unit cost is before VAT", "No VAT".

## Reports

Budget and actual are compared on VAT-inclusive (gross) amounts when the company's `varianceBasis` is `IncludingVat`, and on net
amounts when it is `ExcludingVat`. Removed budget lines and voided cost entries never count.

* `remainingMinor = budgetMinor - actualMinor` (negative is over budget).
* `usedBps = actual / budget` in basis points (`10000` is 100%); `null` when nothing is budgeted.
* `health`: `NoActivity` (nothing budgeted or spent), `OnTrack` (under 90% used), `NearLimit` (90% up to and including 100%),
  `OverBudget` (more than 100%), `Unbudgeted` (money spent where nothing is budgeted). Thresholds compare exact amounts, so 89.999% is
  still `OnTrack` even though `usedBps` rounds to `9000`.
* Margins are always on VAT-inclusive amounts, because the contract price includes VAT, whichever basis is chosen:
  `marginAfterActualMinor = contractPriceMinor - actual gross`, `budgetMarginMinor = contractPriceMinor - budget gross`. Both are
  `null` when the project has no contract price.

**Dashboard** `{ basis, projects[], totals, page, pageSize }`. With neither paging parameter, `projects[]` returns all projects.
Passing either parameter requests one page (`page` defaults to 1, `pageSize` to 20 with a maximum of 100). Projects over budget on actual cost
come first, then projects forecast over budget from commitments or progress, largest overrun first. The remaining projects are ordered by
combined health (unbudgeted, near the limit, on track, no activity). Name and ID break ties. `totals` always add up **every** listed project
and carry `projectCount` and the exclusive `healthCounts { overBudget, forecastOverBudget, unbudgeted, nearLimit, onTrack }`.
`overBudget` counts projects already over on actual cost. `forecastOverBudget` counts projects that are still within budget on actual cost
and forecast over from either or both sources. Projects without activity are outside these counts. A row is `{ id, name, status,
contractPriceMinor, budgetMinor, actualMinor, remainingMinor, usedBps, health, marginAfterActualMinor, budgetMarginMinor, commitments,
progressForecast, healthSignal, forecastMarginMinor, client, location, startDate, targetEndDate }`. `forecastMarginMinor` is the contract
price minus the forecast with VAT, the figure the Progress tab shows, and `null` without a contract price or a progress forecast. `totals`
adds budget, actual and remaining over every listed project; `contractPriceMinor` and the two margins add up only projects that have a
contract price (`null` when none has). `totals.forecastOverBudgetCount` remains the number of projects with an over-budget progress
forecast, including projects already over on actual cost. Archived projects are listed only with `includeArchived=true`.
`search` keeps projects whose name or client contains the text (literally, in any case, its first 100 characters) and `status` keeps one
status by its name (`Planning`, `Active`, `OnHold`, `Completed`, or `Archived` for the archived ones alone); a status that does not exist is
ignored. The totals and the counts follow what is listed.

**Cost summary** `{ projectId, projectName, projectStatus, basis, contractPriceMinor, position { budgetMinor, actualMinor,
remainingMinor, usedBps, health }, marginAfterActualMinor, budgetMarginMinor, byDivision[], bySubProject[], byItemType[], commitments, progressForecast }`.
`byDivision[]` rows are `{ division, name, <figures>, wbs[] { wbsCode, name, <figures> } }`; lines with no classification form one
"Not yet assigned to a division" row (`division: null`, no `wbs`, always last). `bySubProject[]` rows are `{ subProjectId, name, <figures> }` (`null` and
"Whole project" for the rest). `byItemType[]` rows are `{ itemType, label, <figures> }`. `<figures>` are `budgetMinor`, `actualMinor`,
`remainingMinor`, `usedBps`, `health`. Inside every breakdown rows run from the biggest overrun (smallest `remainingMinor`) to the most
money left; a row with actual cost and no budget is `Unbudgeted`.

A division and a work item also say what is **ordered** for them: `committedMinor` (approved orders not invoiced yet and awarded
subcontracts not certified yet, an order's lines by their own work item and a subcontract by its code), `forecastRemainingMinor` (budget
minus actual minus committed: what is still free) and `forecastHealth` (the health once the orders are counted). They add up to the
project's `commitments.committedMinor`, so work with nothing but an order in it gets a row of its own. These two breakdowns are ordered
by `forecastRemainingMinor`.

**Outlook** `GET /api/projects/{id}/outlook` is what a project's page leads with: where it will finish and which part of the work stands
behind it. It calculates nothing of its own. It sets the cost summary and today's progress report side by side: `{ projectId, projectName,
projectStatus, basis, contractPriceMinor, position, commitments, forecast, healthSignal, marginAfterActualMinor, budgetMarginMinor,
forecastMarginMinor, earnedMinor, percentCompleteBps, plannedPercentBps, progressUpdatedOn, divisions[] }`. `forecast` is the
`progressForecast` below, and `earnedMinor` is what all the recorded work is worth. A division is `{ division, name, budgetMinor, actualMinor, earnedMinor, aheadMinor, percentBps, lineCount, notUpdatedCount }`:
`aheadMinor` is spent minus the worth of the work recorded, and `notUpdatedCount` says how many of its lines nobody has recorded progress
on, because that alone can make spending look ahead. Only divisions with a budget or a cost are listed, the one furthest ahead first. In a
company whose plan has no progress, `earnedMinor`, `aheadMinor`, `forecast` and the percentages are `null`, and `lineCount` and
`notUpdatedCount` are 0.

`GET /api/reports/outlook` answers `{ projectCount, attentionCount, project }` for the home page. An open project here is one that is neither
completed nor archived: `projectCount` counts them, `attentionCount` says how many of them are over budget, forecast over, unbudgeted or
near the limit, and `project` is the outlook of the first of them in the dashboard's order. When every project is completed, `project` is
the first of those; it is `null` when there is no project at all.

**Forecast over budget** `progressForecast { estimateAtCompletionMinor, overBudgetMinor, percentCompleteBps }` is on every dashboard row
and on the cost summary: the project's Progress tab forecast at completion (`docs/api/progress.md`), the same figure from the same
calculation, on the company's comparison basis. `overBudgetMinor` is the forecast minus the budget (zero or negative: within budget);
`percentCompleteBps` is the work done as a share of the budget. It is `null` until progress is recorded and some of the work done is worth
money, and it carries no contract price. A project is *forecast over budget* when `overBudgetMinor > 0`; that is a signal separate from
`health`, which is unchanged. The figure uses the progress as of today and the posted cost dated on or before today, exactly as the
Progress tab does with no `asOf`. It needs the same `costs.read` as the rest of the report (everyone who has it also has `progress.read`).

**Health signal** `healthSignal { health, source, overBudgetMinor }` is on every dashboard row, on `totals` and on the cost summary. The
server uses the worst of money spent against the budget (`Spent`), the forecast with committed orders (`Committed`) and the forecast from
the work done (`Forecast`). Severity runs OverBudget, Unbudgeted, NearLimit, OnTrack, then the rest. For equal health, spent takes priority.
Between two forecasts that are both over budget, the larger overrun wins. Commitments take priority on a remaining tie. A completed or
archived project has nothing left to forecast, so `Forecast` is not a signal for it (its `progressForecast` is still sent).
`overBudgetMinor` is the winning overrun, or zero while within budget. The raw `health` field reflects actual cost against budget.

**Line total** `GET /api/costing/line-total?quantity=&unitCostMinor=` answers `{ totalMinor }`: quantity times unit cost rounded to a whole minor unit,
half away from zero, by the same rule a saved line uses (`LineAmounts`), or `null` while the quantity is not above zero, the cost is negative or
the result is too large. The budget, cost and order line forms show it as "Line total (preview)" once typing pauses; the saved figures still
come from the server's response.

Statement counts (SQL Server, measured by the API tests), whatever the number of projects, lines or progress entries: lists 3; dashboard
4 plus one per commitment source, plus 1 for the forecast (2 once any project has progress); cost summary 8 plus one per commitment source,
plus 1 for the forecast (2 once the project has progress). The cost summary export does not read the forecast. A project's outlook is
the cost summary, the company and the progress report (18 today), and the company outlook adds the dashboard to that (26), however many
projects, lines or costs there are.

## CSV exports

`GET .../budget-lines/export` and `.../cost-entries/export` take the same filters as the list (all matching rows, not one page).
`.../cost-summary/export` is the variance by work-breakdown code (division and code order, unclassified last). Its last three columns,
"Ordered", "Left after orders" and "Status with orders", are the `committedMinor`, `forecastRemainingMinor` and `forecastHealth` of the same row.

UTF-8 with a byte-order mark, invariant culture, amounts as plain decimals with two places (`125050` is `1250.50`), ISO dates, CRLF
rows. A text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe (formula-injection
protection); amounts are never touched, so a negative remaining stays `-0.01`. File names: `<project>-budget-YYYY-MM-DD.csv`,
`<project>-costs-YYYY-MM-DD.csv`, `<project>-variance-YYYY-MM-DD.csv`, where the project name keeps only ASCII letters and digits
(accents dropped, everything else a dash) and the date is today in the company time zone.
