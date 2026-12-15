# Strictness vs. Graceful UI/UX Rubric

Rubric used by `pr-review-fix` to separate non-negotiable server invariants from overly strict implementations that obstruct production end-goal workflows when they should instead be handled gracefully by UI/UX or capability checks.

Authoritative references: [AGENTS.md](../../../../AGENTS.md), [ui-ux-design-standards.md](../../../references/ui-ux-design-standards.md), [business-rules.md](../../../../docs/business-rules.md), [modular-operations.md](../../../../docs/development/modular-operations.md), [CapabilityContracts.cs](../../../../src/ConstructOPX.Application/Features/Capabilities/CapabilityContracts.cs).

---

## 1. The Bright Line: Keep Strict vs. Shift to Graceful UI/UX

Apply the Decision Priorities from [AGENTS.md](../../../../AGENTS.md) (correctness and data integrity first, then security and privacy, explicit business requirements, compatibility, reliability, simplicity).

| Category | Must Stay Strict on the Server (Never Relax) | Flag as Overly Strict (Reshape + Handle Gracefully in UI/UX) |
| --- | --- | --- |
| **Money & math** | `long` minor units (centavos) + ISO currency code; `decimal` quantities; server-owned totals, VAT, variance, payroll, and stock calculations; posted payroll matching gross pay to the centavo. | Client-side rules duplicating server math and drifting out of sync; rejecting normal formatted input like `"1,250.50"` instead of normalizing before preview/submission. |
| **Financial & master-data records** | Void or reverse financial entries and archive referenced master data — never hard-delete. | Dead-end state machines that allow voiding or editing in one state while locking out the compensating re-entry or completion step. |
| **Security, privacy & tenancy** | `TenantId` global query filters + explicit assignment on create; cross-tenant IDs answer not-found; cookie auth + anti-forgery on writes; policy-based permissions on every route; no PII, pay details, or secrets in logs/errors; parameterized SQL; upload extension/content checks; CSV formula-injection defense; no automatic money movement or outbound messaging without a human. | Exposing a control to a role that cannot use it only to fail with `403` after clicking; exposing raw HTTP status codes, internal identifiers, or exception details in UI copy. |
| **Concurrency & idempotency** | Optimistic `Version` check returning `409`; `ClientRequestId` deduplication on retriable creates. | Dropping typed form input on `409` or validation failure instead of preserving input and offering a clear Reload/retry path. |
| **Explicit hard business rules** | Hard invariants documented in [business-rules.md](../../../../docs/business-rules.md) (e.g., preventing negative stock balances, refusing contract price cuts below billed-to-date, preventing backdating into closed accounting periods). | Hard-blocking advisory operational states (e.g., over-budget warnings, variance alerts, unready optional integrations) that force users to keep real-world activity off-system. |
| **Unready dependencies & modules** | Fail closed on missing authorization or unverified offline payment confirmation; never silently charge or publish without setup. | Shipping a feature disabled behind a flag or crashing (`500`/`404`) when storage, scanning, email, time clock, or an optional module is not set up instead of using `ICapabilityCheck` and manual fallback. |

> **Important:** Keeping an invariant strict on the server does **not** excuse a hostile UI. Even legitimate server refusals must preserve user input, translate problem details into plain language with a next step, and avoid exposing buttons that the current role or record state cannot validly execute.

---

## 2. Seven Over-Strictness Anti-Patterns (with ConstructOPX Remedies)

### 1. Hard-disabled or crashing unready dependencies
- **Smell:** Shipping a feature switched off until an external provider/setting is ready, or returning `500`/`404`/blank screens when file storage, virus scanning, email delivery, time clock, statutory tables, or currency prerequisites are missing.
- **ConstructOPX standard:** [AGENTS.md](../../../../AGENTS.md) ("Ship capabilities on, and guard what is not ready") and [CapabilityContracts.cs](../../../../src/ConstructOPX.Application/Features/Capabilities/CapabilityContracts.cs) (`ICapabilityCheck`, `CapabilityState`: `Available`, `NeedsSetup`, `Unavailable`, `Failing`).
- **Graceful remedy:** Ship the feature enabled behind a single `ICapabilityCheck`. Keep the manual workflow primary without losing user work or creating partial writes. Surface plain-language `Message` and `Fallback` text at the point of use naming what still works and who needs to act — never vendor names, error codes, or stack traces.

### 2. Dead-end state machines & unrecoverable lifecycle traps
- **Smell:** Permitting one transition while permanently blocking the compensating, corrective, or subsequent production step.
- **Real ConstructOPX precedents ([2026-12-12-product-audit.md](../../../../docs/audits/2026-12-12-product-audit.md)):**
  - `COM-2`: Allowing a subcontract claim to be voided while Completed, yet refusing any new claim and blocking reopening so corrected cost can never be certified.
  - `PAY-4`: Paying 13th-month pay before year-end blocking approval of the 16–31 December regular payroll.
  - `PAY-2`: Allowing an out-of-order status change date that leaves a worker Active in display yet unrecordable.
- **Graceful remedy:** Trace the full real-world correction loop (create -> mistake -> void/reverse -> re-enter -> close). Either permit safe reopening/re-entry or block the trapping transition upfront with a plain-word explanation of the required sequence.

### 3. Hard-blocking soft or advisory operational conditions
- **Smell:** Refusing to record real site costs, deliveries, progress, or attendance because an advisory limit was exceeded (e.g., over-budget cost entry, variance threshold, warning indicator) where [business-rules.md](../../../../docs/business-rules.md) does not require a hard refusal.
- **ConstructOPX standard:** [AGENTS.md](../../../../AGENTS.md) Decision Priority #1 (capture real operational/financial facts) and [ui-ux-design-standards.md](../../../references/ui-ux-design-standards.md) §2–3.
- **Graceful remedy:** Record reality accurately while surfacing clear visual status (`Near limit`, `Over budget`, `Unbudgeted`), inline guidance, or an imperative confirmation dialog stating consequences before saving.

### 4. Premature mandatory fields, over-narrow parsing, and time-zone friction
- **Smell:** Requiring secondary optional details upfront (notes, secondary references, attachments) before the user can complete the primary step; rejecting common formatting (`"1,250.50"`, surrounding spaces); comparing UTC server dates against `Asia/Manila` `DateOnly` business dates and falsely rejecting same-day entries; requiring raw GUIDs instead of searchable pickers.
- **ConstructOPX standard:** [ui-ux-design-standards.md](../../../references/ui-ux-design-standards.md) §3–4; [AGENTS.md](../../../../AGENTS.md) §7 (`DateOnly` and `Asia/Manila`).
- **Graceful remedy:** Ask only for what is needed now and place optional details behind a clean disclosure; normalize user-typed amounts and quantities cleanly while keeping server math authoritative; evaluate business dates in the organization's configured time zone; provide searchable name-based pickers for records.

### 5. Over-broad module or role gates breaking adjacent workflows
- **Smell:** An optional module gate (`ModuleAccess`) blocking shared read endpoints or reference lookups required by enabled workflows (e.g., blocking the supplier list needed by Subcontracts when Purchasing is off, per [modular-operations.md](../../../../docs/development/modular-operations.md)), or rendering action buttons to roles lacking permission so clicking ends in a `403` error.
- **ConstructOPX standard:** [modular-operations.md](../../../../docs/development/modular-operations.md); [ui-ux-design-standards.md](../../../references/ui-ux-design-standards.md) §7 ("Controls follow the role").
- **Graceful remedy:** Scope module checks to the module's owned capabilities while keeping authorized shared lookups open; hide or omit actions a role cannot execute; show calm, in-context explanations when an optional module or currency eligibility prevents a specific workflow.

### 6. Hostile UI gating, error handling, empty states, and lost work
- **Smell:**
  - Disabled buttons with no nearby explanation (or disabling a form action rather than letting validation explain on click).
  - Clearing a form on validation or server failure, or losing unsaved edits on navigation without warning (`WEB-1`).
  - Rendering raw API errors, HTTP status codes (`409 Conflict: ...`), internal identifiers, or storage keys (`r2://...`).
  - Dead-end empty states (`"No records found"`) without a primary next action.
  - Empty dashboard tiles, zero-count filter chips, or action controls shown before anything exists to act on, or deleting a capability altogether in the name of simplicity.
- **ConstructOPX standard:** [ui-ux-design-standards.md](../../../references/ui-ux-design-standards.md) §1–3, §6–7; [AGENTS.md](../../../../AGENTS.md) ("Show less at once, lead to one next step").
- **Graceful remedy:** Prefer enabled buttons that validate and explain on click (or put the reason directly beside a disabled button); preserve form inputs on error and warn before leaving dirty forms; map `ApiExceptionHandler` problem details to plain-word messages with a clear next action; offer a Reload recovery path on `409` concurrency conflicts; guide empty states with a primary button; fold/disclose secondary capabilities instead of removing them.

### 7. Duplicated rigid client logic & artificial limits
- **Smell:** Re-implementing backend validation or tax/payroll/variance rules in Angular (causing client/server drift that blocks valid saves), setting overly aggressive rate limits or timeouts that break legitimate offline replay or slow connections, or writing tests that lock in arbitrary restrictions unbacked by [business-rules.md](../../../../docs/business-rules.md).
- **ConstructOPX standard:** [AGENTS.md](../../../../AGENTS.md) §10 ("never duplicate business logic in Angular") and [business-rules.md](../../../../docs/business-rules.md).
- **Graceful remedy:** Limit client checks to ergonomic formatting/requiredness and live preview calculations; let the server enforce authoritative business rules; align limits and tests with real field conditions and documented rules.

---

## 3. Five-Question Guard Audit

Run every new or modified `throw`, `403`/`409`/`422` refusal, `[disabled]` binding, route guard, module check, or feature switch in a PR diff through these five questions:

1. **Invariant link:** Which exact invariant from section 1 or [business-rules.md](../../../../docs/business-rules.md) does this guard protect?
2. **Production edge cases:** What legitimate production scenario could hit this guard (partial data, mistake correction, late site entry, unready setup, optional module disabled, offline retry, stale browser tab)?
3. **Recovery path:** If a real user triggers this guard, can they recover without losing work or reaching a dead end?
4. **Right boundary:** Should the server strictly refuse, accept with a status/warning, or isolate only the external/optional dependency behind `ICapabilityCheck`?
5. **UI gracefulness:** When refusal is genuinely required, does the UI prevent pointless clicks where appropriate, keep entered values intact, and tell the user in plain words what happened and what to do next?

---

## 4. Fix Autonomously vs. Escalate for Owner Decision

Use [AGENTS.md](../../../../AGENTS.md) Autonomy and Clarification rules when deciding whether to patch a finding on the PR branch or pause for an owner decision:

| Fix Autonomously on the PR Branch | Escalate with One Recommended Default |
| --- | --- |
| Replacing raw error text, silent `[disabled]` states, dead-end empty states, or lost-input form resets with compliant UI/UX handling. | Changing an explicit rule in [business-rules.md](../../../../docs/business-rules.md) or altering tax, VAT, billing, retention, or payroll math. |
| Wiring an unready integration or missing setup state through `ICapabilityCheck` with a manual fallback and plain-language status. | Altering a persisted database schema, migration contract, or public API DTO shape in a breaking way. |
| Fixing missing input normalization (e.g., `"1,250.50"`), missing `409` Reload recovery, or dirty-form leave warnings. | Modifying authentication, authorization policies, role permission matrices, or tenant isolation filters. |
| Restoring authorized cross-module read access or fixing a dead-end state bug that contradicts [business-rules.md](../../../../docs/business-rules.md). | Destructive data behavior, backward-compatibility breaks, or significant architectural shifts. |
| Adding missing targeted regression tests (exact centavos, status codes, cross-tenant, role denial, unblocked user path). | Choosing between two materially different product behaviors when specs are silent. |
