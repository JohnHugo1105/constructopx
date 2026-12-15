---
name: pr-review-fix
description: >-
  Review one or more pull requests (PRs), check whether implementations are
  overly strict in ways that block production end-goal features instead of
  handling them gracefully via UI/UX or capability checks, fix proven findings
  in a bounded pass when needed, and verify with ConstructOPX's affected tests,
  performance check, source guards, and UI audit. Use when the user asks to
  code-review a PR or multiple PRs, audit over-strict backend or UI guards, or
  review and fix open pull requests.
---

# PR Review, Over-Strictness Audit & Fix Workflow

Review one or more pull requests against ConstructOPX standards, explicitly check whether implementations introduce overly strict gates that block production end-goal workflows instead of handling them gracefully via UI/UX or capability checks, fix proven findings when needed, and validate cleanly in one bounded pass.

## Invocation & Scope

- **Single PR:** PR number (`#15`), PR URL, branch name, or current branch diff against `origin/main`.
- **Multiple PRs:** explicit list (`#12 #14`) or all open PRs matching the user's request.
- **Role boundaries:**

| Need | Use |
| --- | --- |
| Code review + over-strictness audit + targeted fixes on PR(s) | This skill (`pr-review-fix`) |
| Independent read-only sign-off after fixes on Complex/multi-layer PRs | `dev-lead-reviewer` (plus `security-engineer` for security boundaries) |
| Live-page presentation, WCAG, DOM, and responsive UX checks | `ui-presentation-audit` (and `ui-ux-pro` for materially changed workflows) |

- **Modes & authorization boundaries:**
  - Default mode is **Review + Fix if needed**: complete the read-only review first, then fix unambiguous blocking/high findings and over-strict production blockers on the PR branch.
  - Switch to **Review-only** if the user asks only for a review or report.
  - **External actions gated ([AGENTS.md](../../../AGENTS.md)):** never post GitHub PR comments/reviews, approve, merge, mark ready for review, open PRs, or deploy unless the user explicitly asks. Push commits only to the PR's designated branch when authorized.
  - **Multi-PR isolation:** review each PR against its own base and head SHAs. When fixing more than one PR, work strictly one PR branch at a time (or in an isolated `git worktree` per PR) so changes never bleed across branches, and clean up temporary worktrees before finishing.

## Authoritative Context

Always load the rubric first, then consult the matching repository standards as relevant to the PR diff:

- **Strictness vs. UX Rubric (mandatory):** [Strictness and Graceful UX Rubric](./references/strictness-and-ux-rubric.md)
- **Engineering rules & operating model:** [AGENTS.md](../../../AGENTS.md)
- **Orchestration & independent review:** [model-orchestration.md](../../rules/model-orchestration.md)
- **UI/UX standards & audits:** [ui-ux-design-standards.md](../../references/ui-ux-design-standards.md), [ui-presentation-audit](../../../.claude/skills/ui-presentation-audit/SKILL.md), [ui-ux-pro](../../../.claude/skills/ui-ux-pro/SKILL.md)
- **Performance & testing:** [performance-engineering-standards.md](../../references/performance-engineering-standards.md), [testing.md](../../../docs/development/testing.md)
- **Domain & business invariants:** [business-rules.md](../../../docs/business-rules.md)

---

## Step 1 — Intake, Risk Tier & End-Goal Framing (Per PR)

1. Run `git fetch origin`. Gather PR metadata, base/head SHAs, changed file list, CI check status, and existing review threads with `gh pr view <id>`, `gh pr diff <id>`, and `gh pr checks <id>` (or `git diff origin/<base>...<head>` when reviewing local branches without `gh`).
2. State the **target ConstructOPX actor(s)** (`Administrator`, `Project Manager`, `Cost Engineer`, `Site Engineer`, `HR Officer`, `Warehouse Keeper`, `Accountant`, or device/operator) and the **production end-goal** the PR must deliver.
3. Classify the PR risk tier (`Small`, `Normal`, or `Complex` per [AGENTS.md](../../../AGENTS.md) §15).
4. Record the one-line **Performance Triage**: either `"Performance: no measurable path touched"` or name the touched read/write path, query, calculation, payload, rendered list, or lock.

---

## Step 2 — Dual-Lens Code Review (Read-Only Before Any Edit)

Inspect the full diff and only the surrounding call paths needed to verify behavior. Form an independent judgment before reading PR claims or test summaries.

### Lens A — Engineering, Security, Integrity & Performance
1. **Correctness & money:** `long` minor units (centavos) + ISO currency code, `decimal` quantities, server-owned math (totals, VAT, variance, payroll, stock), void/reverse instead of hard-delete, and alignment with [business-rules.md](../../../docs/business-rules.md).
2. **Security, privacy & multi-tenancy:** `TenantId` global query filters + explicit assignment on creation, cross-tenant IDs returning not-found, cookie auth + anti-forgery on writes, policy-based permission on every endpoint, no secrets/PII/pay details in logs or problem details, parameterized SQL, upload/CSV protections, and no automatic money movement or outbound messaging without a person.
3. **Concurrency, idempotency, time & migrations:** optimistic `Version` -> `409`, `ClientRequestId` on retriable creates, UTC `DateTimeOffset` vs `DateOnly` (`Asia/Manila`), additive EF migrations with no pending model changes.
4. **Architecture & delivery:** inward Clean Architecture dependencies, Minimal APIs + central `ApiExceptionHandler` (RFC 9457), `Cache-Control: private, no-store`, Angular standalone + Signals + `inject()` + `*-api.ts` transport + no duplicated business logic + no gradients + no toast-only fake actions.
5. **Performance at realistic scale:** constant SQL statement count across small vs. populated sets, no N+1 or full-history hydration for summaries, bounded initial payloads and rendered lists.
6. **Test adequacy:** exact centavo, status code, field error, role denial, and cross-tenant assertions — plus real API-to-UI round-trip verification when contracts change.

### Lens B — Over-Strictness & Production End-Goal vs. Graceful UI/UX
Apply [Strictness and Graceful UX Rubric](./references/strictness-and-ux-rubric.md) to every new or changed validation, `throw`, status code (`403`/`409`/`422`), state transition, module/feature gate, role check, `[disabled]` binding, form rule, and error message:

1. **Preserve hard invariants:** confirm non-negotiable rules (money, tenancy, auth, void-not-delete, concurrency, explicit `business-rules.md` invariants) remain strict on the server.
2. **Catch unready-dependency dead switches:** flag features shipped switched off or crashing when storage, scanning, email, time clock, statutory tables, or optional prerequisites are unready instead of guarding via `ICapabilityCheck` with manual fallback and plain-word status.
3. **Catch dead-end state machines & hard-blocked warnings:** flag lifecycle traps that block real-world corrections (void/reissue/reopen) or hard-block soft operational warnings instead of recording reality with clear status/confirmation.
4. **Catch premature or rigid input friction:** flag optional fields forced upfront, over-narrow formatting checks, UTC/Manila date mismatches, raw GUID inputs without pickers, or over-broad module gates breaking shared reads.
5. **Audit UI gracefulness:** verify buttons explain instead of silently disabling, inputs are preserved on error, dirty forms warn before leaving, `409` offers Reload, empty states guide to one primary action, controls follow role permissions, copy uses plain end-user words (no status codes or raw exceptions), and capabilities are folded/disclosed rather than deleted.

---

## Step 3 — Triage Findings & Decide Fix vs. Escalate

Record every concrete finding with:
- **Severity:** `blocking` | `high` | `medium` | `low`
- **Category:** `correctness` | `security` | `data-integrity` | `concurrency` | `over-strictness` | `ux-gracefulness` | `performance` | `architecture` | `tests` | `docs`
- **Location:** `path:line` and symbol name
- **Evidence & Scenario:** exact code behavior and realistic production failure or blocked end-goal scenario
- **Recommended Fix:** smallest coherent correction (and whether the server rule stays strict while UI improves, or an over-strict gate should be reshaped)

Avoid style-only nits unless they hide a real bug or maintenance hazard. Do not invent findings to fill a report.

If a fix would cross [AGENTS.md](../../../AGENTS.md) Autonomy & Clarification boundaries (breaking public API contract, schema/migration contract, auth/permission/tenant boundary, tax/payroll/billing rule, or an explicit rule in [business-rules.md](../../../docs/business-rules.md) with no single unambiguous fix), stop before editing that item and present the options with **one recommended default**.

---

## Step 4 — Bounded Fix & Verification Pass (When Fixes Are Needed)

Follow the [AGENTS.md](../../../AGENTS.md) one-pass delivery flow and minimum-affected-tests posture:

1. **Isolate & prepare:** check out the PR branch (or create a clean temporary `git worktree` for a multi-PR batch); keep one writer at a time.
2. **Implement coherently:** apply all accepted fixes across backend, Angular UI/UX, `docs/business-rules.md` (when a rule changes), and regression tests covering both the unblocked production path and the preserved invariant.
3. **Build once:** fix every compile or Angular template error before running tests.
4. **Run minimum affected checks once:**
   - **.NET:** `dotnet test <test project> --filter "FullyQualifiedName~<Class>"` (rebuild once, then `--no-build` on repeats). Run `npm run check:architecture` if project refs, namespaces, entities, or endpoints changed, and `dotnet ef migrations has-pending-model-changes --project src/ConstructOPX.Infrastructure --startup-project src/ConstructOPX.Api` if EF models changed.
   - **Angular:** `npm test --prefix web -- --watch=false --include <spec path>` plus `npm run build --prefix web` when templates/styles/routes changed.
   - **Source guards (when touching `web/` or `src/ConstructOPX.Api`):** `npm run check:no-gradients`, `npm run check:server-backed-interactions`, and `npm run check:secret-hygiene`.
   - **Performance:** if Step 1 flagged a measurable path, record before/after numbers on the same data and add a focused regression assertion; never claim improvement from source inspection alone.
5. **UI/UX audit (when user-facing UI, copy, or errors changed):** run `ui-presentation-audit` (and `ui-ux-pro` for new or materially changed workflows), fix all findings in one batch, and re-verify. Label evidence honestly (live browser vs. specs/templates).
6. **Failure cap:** keep a brief failure log; if two fix attempts on the same defect fail, stop and re-plan instead of guessing.
7. **Independent review (Complex or multi-layer PRs):** after validation passes, trigger a fresh read-only review (`dev-lead-reviewer`, plus `security-engineer` if a security boundary changed, per [model-orchestration.md](../../rules/model-orchestration.md)) and fix any proven blocking finding; if unavailable, explicitly report independent review as `pending`.
8. **Finalize cleanly:** commit task-related files on the PR branch with a clear message; push only when authorized for that branch; keep CI usage minimal ([testing.md](../../../docs/development/testing.md)); stop any validation servers/containers and delete temporary worktrees/files.

---

## Step 5 — Report Format

For **multiple PRs**, start with a batch summary table:

| PR | Title & Risk Tier | Verdict | Over-Strictness / UX | Fixes Applied | Validation | Next Action |
| --- | --- | --- | --- | --- | --- | --- |

Then provide per-PR sections (compact when clean):

- **PR & Scope:** `#<id>` (`<base>` <- `<head>` at `<sha>`) · Risk tier · Target actor(s) & production end-goal
- **Verdict:** `Approved` | `Approved with non-blocking observations` | `Fixed and ready` | `Changes required` | `Blocked on decision`
- **Findings (ordered by severity):** severity, category, `file:line (symbol)`, scenario, impact, fix (and status: `fixed` | `open` | `needs decision`)
- **Graceful UX & Production Readiness:** concise summary of over-strictness checks (`ICapabilityCheck` fallbacks, state recoverability, error/409 handling, role-gated UI)
- **Validation Evidence:**
  - **Executed:** exact commands run after final edits and observed counts/results (include SQL Server / browser / viewport scope honestly)
  - **Not run & why:** unrun suites or environments with the exact command needed to verify
  - **Performance:** one line (`Performance: <metric before -> after on data>` or `Performance: no measurable path touched` or `Performance: not measured; <reason>; measure with <command>`)
  - **Independent review:** `passed` / `pending` / `not required (tier)`
- **Decisions Needed / Failure Log:** included only when applicable
