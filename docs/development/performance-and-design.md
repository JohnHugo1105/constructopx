# Performance and design review, 13 Dec 2026

Compared with `564a7f9`. An administrator at the local Demo Builders company needs to spot a budget risk, open its project and find the first record requiring a decision. The baseline and replay used the same seeded company. The review used the in-app Chromium browser on Windows. Xero and Asana were reference points for comparing figures and scanning a work queue. No live competitor testing was performed.

## 1. How complex is the page to the target end user?

**UX1 · Dashboard.** On a phone the first project was below the fold. The opening alert now gives the counts, the budget groups remaining funds with spending and the first project is visible. Check that the project and its forecast still lead to Budget and Progress separately.

## 2. How much information is given? is it too much or to little?

**UX2 · Needs action.** Separate cards, large gaps and repeated controls made it hard to compare 16 records. A single list now groups the same work under labeled headings. At desktop width the group stays on the left and amounts align on the right. Check the first overdue bill opens its own record and the badge agrees with the full queue.

## 3. Are the text, wordings, descriptions too vague, too technical?

**UX3 · Budget.** Multiple sentences obscured the difference between money left and a forecast. The estimate now sits with one See Progress link. A distinct overrun remains visible when the health verdict comes from another source. The VAT basis, contract margin and commitment amounts remain explicit.

## 4. How is the design of the UI presented in terms of visually, does the elements, components are grouped and visually leads the user naturally making sense of what's the intent of the UI

**UX4 · Project navigation.** The phone overflow control wrapped and neighboring labels were cut at both ends. The active tab now stays in view when the available width changes. Check the tabs menu, return focus with Escape, and open a division in Budget. The desktop rail, selected tabs and mobile bar share a teal accent. Shape, words and icons also convey state.

## 5. Are there redundant controls, text, or values that do not add sense or value?

**UX5 · Repeated information.** The budget previously repeated the same overrun and linked to Progress twice. The project view now shows that amount once when the server's forecast matches the status, and keeps one full-height link. The navigation badge uses the queue's total on direct entry. A failed first load gets a fallback count on departure.

## Rendered checks

The four signed-in routes had zero horizontal page overflow at 375 × 812, 768 × 1024 and 1440 × 900. The phone viewport reserved 15 px for the vertical scrollbar. Measurements include the shell, use visible body text split on whitespace and count links and buttons with rendered boxes. Screen counts divide document height by 812. The baseline used the development server. The replay used the production bundle.

| Phone page | Height in px | Screens | Words | Links | Buttons | Body elements |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Dashboard | 1,788 → 1,569 | 2.20 → 1.93 | 146 → 133 | 12 → 12 | 2 → 2 | 243 → 245 |
| Needs action | 3,143 → 2,479 | 3.87 → 3.05 | 277 → 277 | 22 → 22 | 2 → 2 | 267 → 325 |
| Projects | 990 → 919 | 1.22 → 1.13 | 110 → 110 | 11 → 11 | 8 → 8 | 163 → 164 |
| Riverside Budget | 5,049 → 4,760 | 6.22 → 5.86 | 557 → 547 | 24 → 23 | 13 → 13 | 593 → 593 |

The queue adds decorative SVG icons and group structure. Its server limit stays at eight records per group. The production build was 385.93 kB initially, with an estimated transfer of 101.50 kB. No runtime animation library or remote font was added.

- **UX1–2.** The first project, forecast, remaining amount and usage were visible on the first phone screen. The archive toggle changed the project count from four to five and back. The first overdue bill opened the right record. The queue and badge both showed 16.
- **UX3–5.** Opening Riverside from Dashboard led to Budget. Masonry expanded and collapsed. See Progress opened the project’s progress report. The first three tabs and More tabs fit at 375 px. At 375 × 667 the More sheet scrolled and the last project menu entry fit. Escape returned focus to the account, tabs and More controls with a 3 px outline. The final checks found no main-content links or buttons smaller than 44 × 44 px on the four screens at the three main widths.
- **UX6 · Navigation.** Review found that removing the mobile active marker left a color-only distinction with motion reduced. The original replay verified a 3 px bar at 375 × 812 on Dashboard → Needs action, with a zero-second transition and contrast of 5.56:1 light and 8.16:1 dark. The [current UI standard](../../.agents/references/ui-ux-design-standards.md) supersedes that bar and the desktop inset marker. Selection now uses a filled background and bold label, with a filled icon on mobile. Project search narrowed the list to Riverside. An incompatible status filter offered Show all projects and restored all four.
- **Contrast and motion.** The dark-theme text sample measured at least 7.09:1 against the nearest opaque ancestor. Calculated contrast for 21 text token pairs was at least 5.43:1 in light mode and 7.09:1 in dark mode. Strong field borders against page and surface measured at least 3.53:1. Motion uses CSS for navigation, overlays, expanding sections and meters. The reduced-motion rules were checked in source. Light mode, an actual OS reduced-motion session, physical touch devices and screen readers were not exercised.

### Navigation after removing the accent lines

At 375 × 812, Dashboard stayed at 1.93 screens, 133 words and 2 buttons and Riverside Budget stayed at 5.86 screens, 547 words and 13 buttons. Dashboard, Budget and Team had no horizontal page overflow at any of the three widths. Tabbing from Dashboard to Needs action showed a complete 3 px focus outline. The seeded account showed draft attendance cards. Component tests covered recorded entries and the archived subcontract notice.

## SQL Server load test

The opt-in `ReportVolumeTests` uses the ASP.NET Core test host, real session cookies, EF and a disposable SQL Server LocalDB database. Each revision used the same project shape, dates and amounts with fresh IDs and timestamps. It grew from one to 12,000 active budget lines, 24,000 posted costs and 36,000 progress measurements in one unclassified division. Totals exercise rounding at half a centavo per line. The seeded navigation database was separate.

The test warmed each route, then made five requests per session at one, four and twelve simultaneous sessions of one administrator. All **595 timed requests per revision** returned the expected status and byte-identical bodies within that run. Medians use the upper middle observation. The maximum covers the 60 samples at twelve sessions. All times are milliseconds, before → after.

| Route | 1 session | 4 sessions | 12 sessions | 12 max | SQL statements | EF reader calls | Body bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Dashboard | 137.1 → 66.8 | 165.4 → 91.7 | 238.6 → 188.4 | 594.6 → 341.7 | 8 → 8 | 12,013 → 14 | 1,014 |
| Cost summary | 174.0 → 126.9 | 237.6 → 164.6 | 410.6 → 330.6 | 635.1 → 486.7 | 12 → 12 | 12,021 → 22 | 1,088 |
| Progress, limit 0 | 68.4 → 48.3 | 159.7 → 93.8 | 249.8 → 128.0 | 393.1 → 207.8 | 5 → 5 | 12,008 → 9 | 717 |
| Needs action | 9.0 → 6.5 | 9.7 → 6.9 | 14.6 → 9.8 | 18.7 → 13.9 | 19 → 11 | 36 → 19 | 805 |
| Count | 12.3 → 5.6 | 7.5 → 4.5 | 14.0 → 7.9 | 20.7 → 10.8 | 18 → 10 | 35 → 18 | 11 |
| 20 budget lines | 22.9 → 23.0 | 31.3 → 36.6 | 60.8 → 50.3 | 118.4 → 107.7 | 3 → 3 | 25 → 25 | 12,176 |
| 20 posted costs | 47.8 → 40.8 | 70.2 → 54.1 | 124.6 → 80.3 | 304.0 → 171.3 | 3 → 3 | 25 → 25 | 15,194 → 15,214 |

EF reader calls include the final unsuccessful read per result set. They count reads by the application. SQL Server page reads were not measured. The two paginated routes were unchanged controls and show the variation between runs. Response sizes exclude HTTP headers. The last two routes present newly generated records in each database.

The dashboard and cost summary now return earned amounts per project from SQL. Compact progress returns totals per division. The number of rows still varies with projects and divisions. SQL still examines the relevant lines. A positive inline limit that fits a small nonempty project costs an additional query, while linked schedules and explicit full detail still load individual lines. The populated administrator queue test separately checks 25 statements for the queue and 10 for its badge versus 33 and 18 before. The lighter volume fixture has fewer nonempty groups.

### Reproduce the large project run

Run in PowerShell with the local SQL Server test instance available. The normal test uses 40 lines and the same reader bounds. For the comparison, the baseline used only the new test harness and SQL reader counter on the old implementation. It completed the timed samples before failing the new reader bound as expected.

```powershell
$env:CONSTRUCTOPX_TEST_SQLSERVER = 'Server=(localdb)\MSSQLLocalDB;Integrated Security=True;TrustServerCertificate=True'
$env:CONSTRUCTOPX_STRESS = '1'
dotnet test tests/ConstructOPX.Api.Tests -c Release --filter 'FullyQualifiedName~ReportVolumeTests' --logger 'console;verbosity=detailed'
Remove-Item Env:CONSTRUCTOPX_STRESS
```

## Mixed local HTTP traffic

After the large fixture run, two local Release API processes served the same seeded company. All 20 report, queue and progress comparisons across four projects matched after JSON normalization. An in-memory HTTP client then exercised the same seven routes as the volume test, using Riverside for project requests. It reused one signed-in session, rotated the starting route by worker and compared each response to the warmed baseline bytes.

After a short warm-up, each worker ran 210 sequential GETs. At each concurrency the order was baseline, updated, updated, baseline. All **35,280** measured requests succeeded with matching bodies. Each range below covers the two passes per version. Latency is in milliseconds.

| Workers | Baseline median | Updated median | Baseline p95 | Updated p95 | Baseline requests/s | Updated requests/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 3.9–4.3 | 3.9–4.7 | 14.4–15.0 | 12.3–12.5 | 992–1,089 | 1,080–1,201 |
| 12 | 4.4–4.6 | 4.5–4.6 | 16.7–17.1 | 14.7 | 1,802–1,871 | 2,058–2,071 |
| 24 | 7.9–8.0 | 8.6 | 30.1–30.3 | 26.1–26.3 | 2,127–2,132 | 2,296–2,309 |

At 24 workers p99 fell from 33.5–33.9 to 29.9–30.4 ms. The median increased by 0.6–0.7 ms. The small demo showed better tail latency and throughput, with mixed results for a typical request. These short local runs exclude real network latency and browser rendering.

The Angular Progress tab requests `inlineLineLimit=25`. A separate run used this limit for three small projects with four, six and seven lines and no schedule activities. The same comparison order and 210 GETs per worker yielded 5,460 matching reads per revision, or 10,920 total. The median rose from 2.5–2.8 to 3.7 ms with one worker and from 2.9–3.0 to 3.7 ms with twelve. The updated 12-worker p99 varied from 22.2 ms to 5.9 ms on repeat. The extra division query avoids loading full line sets for large projects but costs about 1 ms here. Riverside has a linked schedule, so its Progress request still reads the lines for activity weights.

## Checks and limits

- Focused SQL-backed API tests cover progress, schedules, costing, the action queue and stock. Domain and application checks cover earned value, reports and queue rules. Angular checks cover the shell, dashboard, projects, budget, queue, sign-in and shared components.
- The first fixture reused invoice references. Distinct references fixed setup. A division comparison used collection identity and was corrected to compare equivalent empty line lists. A concurrent stock transfer replay returned a stale-version conflict. Reading the item before the idempotency lookup closed the gap. The test also asserts a new request with the stale version still conflicts and only one movement is posted. It does not cover duplicate reversals racing before save.
- The first shell test waited for an unresolved queue resource. Flushing that resource revealed the badge was requesting its own count before the page mounted. After-render initialization and direct-entry tests cover success and failure.
- This is local read-load and targeted concurrency evidence. Production capacity, sustained write throughput, external integrations, all role and module combinations, and a full release run remain unmeasured.
