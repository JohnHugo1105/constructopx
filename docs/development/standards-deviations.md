# Standards adapted from DriveOPX and CounterOPX

The 12 Dec 2026 comparison used DriveOPX `e00b32a9` and CounterOPX `0fb4383a` on their main branches.
Both use an outcome-led workflow, one writer, risk-based verification and independent final review. ConstructOPX
uses its existing Small, Normal and Complex tiers. [Model routing](../../.agents/rules/model-orchestration.md)
keeps the Codex picker available, assigns leadership and validation to Astra and delegates execution to Sol
and specialists. [UI standards](../../.agents/references/ui-ux-design-standards.md) cover clear decisions,
honest financial states and rendered layout checks. See [AGENTS.md](../../AGENTS.md) for SQL Server evidence,
telemetry redaction, PR updates and task-owned cleanup.

The 15 Dec 2026 comparison used DriveOPX `141996a2` and CounterOPX `16f9a71d`. DriveOPX had no rule change since the
12 Dec pin. Carried over from the rules that the 12 Dec sync had not ported, all generic:

| Rule | Source | Where it lives here |
| --- | --- | --- |
| Keep built features usable with graceful safeguards (2026-12-11) | Both | `.agents/rules/graceful-availability.md`, `AGENTS.md` "Ship capabilities on" |
| Build and test once (2026-12-15) | CounterOPX | `.agents/rules/build-and-test-once.md`, `AGENTS.md`, `CLAUDE.md` |
| No one-side accent borders or edge strips (2026-11-23) | CounterOPX | `AGENTS.md` section 10, UI standards section 3, `scripts/check-no-accent-borders.mjs` |
| Five-second clarity and truthful-claims check; obvious and redundant copy sweep (2026-11-18, 2026-12-02) | Both | UI standards section 2, both UI skills |
| Control layout review (2026-11-18) | Both, identical | `.agents/references/ui-control-layout.md` |
| 1280 x 720 and deep-audit viewports | DriveOPX | UI standards section 5 |
| PR handoff ("Next step", pick up from the PR) and a PR template | CounterOPX | `AGENTS.md` one-pass flow, `.github/pull_request_template.md` |
| Use `127.0.0.1,1433` for the local Docker SQL Server | CounterOPX | `README.md`, `docs/development/testing.md`, `.env.example` |

Adapted: the "no GitHub Actions unless told" clause is adopted for agent behaviour only (no dispatch, rerun or push made
to trigger CI). ConstructOPX keeps its pull-request trigger, because [the CI rules](testing.md#github-actions) and the
merge check depend on it; CounterOPX runs every workflow by hand. Not carried over, with the reason: SaaSState evidence,
1Password automation, Azure Boards and DevFlow, Cloudflare R2, fiscal and point-of-sale rules, Android testing, Staging
database rules, Antigravity, Gemini and OpenCode routing, owner-directed production operations (there is no production
yet), the T0 to T5 verification matrix (the test posture table here covers it) and DriveOPX's standing consent to
squash-merge and delete branches (merging here needs the user's authorization). Still open from that comparison: moving
the two UI skills to `.agents/skills/` with pointer stubs so Codex and Cursor load them, an `agent-orchestration` skill,
and an observability-by-default rule.

Source: the DriveOPX repository (`AGENTS.md`, `CLAUDE.md`, `.agents/references/`, `.claude/agents/`, `.claude/skills/`,
`Directory.Build.props`, `global.json`, `.editorconfig`, `dotnet-tools.json`, `scripts/check-*.mjs`) and the DriveOPX
Drive handbooks. This page records what was carried over, what was adapted, and what was left out on purpose.

## Carried over unchanged in substance

| Standard | Where it lives here |
| --- | --- |
| Monolith-first Clean Architecture: Domain, Application, Infrastructure, Api, with feature folders inside each layer; dependencies point inward | `AGENTS.md` sections 5 and 12, `tests/ConstructOPX.ArchitectureTests` |
| Stack: Angular 22, ASP.NET Core 10 Minimal APIs, EF Core 10, SQL Server 2022 | `README.md`, `global.json`, `Directory.Build.props` |
| OOP, SOLID, DRY, KISS, YAGNI, DDD vocabulary; Decision Priorities; first-principles reasoning; independent judgment | `AGENTS.md` |
| Small / Normal / Complex tiers, delivery evidence, independent final review for Complex work | `AGENTS.md` section 15 |
| One-pass delivery flow, minimum-affected-tests posture, default performance check with a `Performance:` line | `AGENTS.md`, `.agents/references/performance-engineering-standards.md` |
| "Ship capabilities on, and guard what is not ready" | `AGENTS.md` |
| "Show less at once, lead to one next step", UI/UX standards, WCAG 2.2 AA, 375 x 812 first, no gradients | `AGENTS.md`, `.agents/references/ui-ux-design-standards.md`, `scripts/check-no-gradients.mjs` |
| Angular guidance: standalone, Signals, `inject()`, feature-first folders, `*-api.ts` transport, Vitest | `AGENTS.md` section 10, `web/README.md` |
| Minimal APIs with endpoint groups, anti-forgery on writes, central problem-details mapping, `private, no-store` | `AGENTS.md` section 11 |
| Money as minor units, void instead of delete, `ClientRequestId` idempotency, UTC `DateTimeOffset`, tenant filtering everywhere | `AGENTS.md` sections 6, 7, 9 |
| PBKDF2 password hashing, cookie sessions, rate-limited sign-in | `AGENTS.md` section 9 |
| NuGet lock files (`RestorePackagesWithLockFile`), architecture tests that locate the repo root through `AGENTS.md` | `Directory.Build.props`, `tests/ConstructOPX.ArchitectureTests` |
| Claude subagent roles | `.claude/agents/`, `CLAUDE.md` |
| `ui-presentation-audit` and `ui-ux-pro` skills | `.claude/skills/` |

## Adapted

| DriveOPX | Here | Why |
| --- | --- | --- |
| Product personas: Renter, Host, Partner, Platform | Administrator, Project Manager, Cost Engineer, Site Engineer, HR Officer, Warehouse Keeper, Accountant | Different product |
| CRLF line endings | LF everywhere (`.editorconfig`, `.gitattributes`); `.cmd` and `.bat` stay CRLF | DriveOPX is developed only on Windows. This repository is built on Windows and Linux (CI, cloud sessions), and mixed endings create churn |
| SDK selection | `global.json` starts at 10.0.300 and permits newer stable .NET 10 feature bands | Developers and CI can use a compatible installed SDK |
| Lock files enforced locally | `RestoreLockedMode` and `TreatWarningsAsErrors` only when `CI=true` | Keeps the inner loop fast while CI stays strict |
| Angular Material mentioned in `AGENTS.md` | Not used; small shared UI primitives under `web/src/app/shared/ui` | DriveOPX's own `package.json` does not depend on it either; the written rule and the shipped code disagree there |
| Draft PR and squash merge | Keep authorized PRs current, check the reviewed revision before merging and verify the resulting tree | Opening a PR and merging each require user authorization |
| "Opus decides, Sonnet builds, Haiku extracts", with Opus on most specialists | Sonnet 5.5 (`claude-sonnet-5-5`) is the session default. Haiku 5.5 (`claude-haiku-5-5`) covers narrow subagents, compaction, and lookups. Opus 5.5 (`claude-opus-5-5`) is a step-up, with `opusplan` when Opus should only plan. Fable 5.2 (`claude-fable-5-2`) is never the default | Everyday work stays on the cheapest model that is good at the job. Pins live in `.claude/settings.json` and `CLAUDE.md` |
| Philippine business time and peso formatting | Kept (`Asia/Manila`, `₱`), configurable per organization | The legacy system's 12% VAT shows a Philippine context |

## Left out on purpose

| DriveOPX item | Reason |
| --- | --- |
| **Pre-beta credential posture** (agents may read, print, pass and commit credentials to the repository) | It is a decision by DriveOPX's owner for a private, pre-launch repository. It is unsafe as a default here: the retired desktop application committed a signing key (`ConstructOpxUI/*TemporaryKey.pfx`), a database file and commented-out connection strings with credentials. They left the tree when the app was deleted, but remain in git history `AGENTS.md` section 9 forbids committing credentials instead |
| Pre-beta renter history sharing | DriveOPX product decision, unrelated |
| DevFlow MCP checkpoints, Azure DevOps and Azure Boards workflow, `.mcp.json` | Tooling specific to the DriveOPX owner's accounts |
| Product-specific tool and account settings | ConstructOPX has its own Codex, Claude Code and Cursor configuration. Other projects’ vault profiles, reporting destinations, hosted environments and provider settings are outside its scope |
| Rental, point-of-sale and fiscal issuance rules | ConstructOPX owns construction budgets, progress, warehouse and payroll rules in [business rules](../business-rules.md) |
| Android emulator and Maestro testing, Capacitor shell, staging VPS deployment, Staging database migration rules | No mobile shell or hosted staging exists for this repository yet. Add them when they do |
| Provider adapters (payments, social, ads, email, OCR) | No such integration exists in this product |
| Skills tied to DriveOPX workflows (`seed-data`, `release-mobile-apps`, `restore-hosted-staging`, user-story and board skills) | Not applicable |

## What the Drive handbooks added

The Drive folder holds DriveOPX's product, business and operations handbooks (about 2.7 MB of Markdown). They describe
the DriveOPX business, so only the engineering and operating practices were taken from them.

**Coverage, stated plainly.** Read in full: the Deployment Operations and Managed Migration Strategy, the Environment and
Cost Validation Strategy and the UI/UX audit report. Read in large part: the Staging Happy-Path Test Runbook (about two
thirds). Read selectively: the Infrastructure Operations Manual (front-door sections and about 20 dated entries) and the
Consolidated Handbook (the stack, delivery and baseline sections). Searched by keyword only: the Page-by-Page manual. Not
read: the 959 KB End-User Navigation map, and the product, market and payments parts of the Consolidated Handbook. The
same folder also holds credential and identity-document files; those were deliberately not opened.

**Adopted from them** (written up in `docs/operations/`):

| Practice | Where it lands here |
| --- | --- |
| `/health/live` (process only), `/health/ready` (database reachable and migrations current), `/health/version` (service, version, commit SHA, build time, environment) | `ConstructOPX.Api` health endpoints, `docs/operations/readiness-and-observability.md` |
| Errors return problem details with a trace id and never expose SQL, EF or stack text | `ApiExceptionHandler` |
| Immutable images tagged with the commit SHA; deploy by exact SHA; roll back to the previous image only when post-deploy health fails; an application rollback does not reverse a migration | `docs/operations/deployment.md`, `deploy/` |
| Migrations are additive first; keep the idempotent SQL script and run the "no pending model changes" check before applying | `docs/operations/database-and-migrations.md`, `.github/workflows/ci.yml` |
| Backups are `COPY_ONLY` with checksum and `RESTORE VERIFYONLY`; a backup is not a recovery point without a checksum, and not restore evidence without a test restore; alert when none exists for 26 hours; never restore over the live database to diagnose | `docs/operations/backup-and-restore.md`, `scripts/backup-database.sh` |
| Secrets live only in a password manager, protected CI secrets or root-only server files; prove existence without printing; keep separate application and admin database credentials | `docs/operations/secrets-and-access.md` |
| Tenant scope on every operation including background work; append-only audit trail; XSRF on writes; rate limiting on sign-in | `AGENTS.md` section 9, `ConstructOPX.Domain.Features.Audit` |
| Honest evidence vocabulary: never mark PASS from local evidence alone; a dependency that is not configured is BLOCKED, not a pass | `AGENTS.md` Delivery Evidence |
| UI findings that generalize: one scroller per dialog with focus restore, 44 px targets, no page-level horizontal overflow, disable an action only with a stated reason | `.agents/references/ui-ux-design-standards.md` |

**Rejected, or stronger here than in DriveOPX.** The handbooks admit that company and branch scope was not yet propagated
across every DriveOPX report, and that tenant checks are per-endpoint; here every query carries a tenant filter. They
describe the older stack with MediatR, Swashbuckle, Angular Material and Karma; none of that is used. They show a tracked
settings file holding credentials accepted as temporary risk; that is not accepted here. Retention jobs that hard-delete
expired audit or pay data are not adopted: this system has no purge job, and adding one needs an explicit retention and
legal-hold decision.
