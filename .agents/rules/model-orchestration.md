# ConstructOPX orchestration and review

Use the [engineering rules](../../AGENTS.md) and the highest applicable risk tier. The lead owns the integrated
result. Assign a bounded question or change to each worker and keep one production writer at a time.

## Codex orchestration

1. **Define success.** GPT-6.3 Astra (`gpt-6.3-astra`) leads in desktop and CLI. Identify the actor, observable
   outcome, scope, invariants and the check that will prove each criterion. Resolve important unknowns first.
2. **Direct the work.** Use the latest supported Sol for investigation, technical plans, implementation, UX and
   tests. Use Medium for routine work and High for difficult analysis. GPT-6 Luna Medium handles extraction and
   objective replay. GPT-6.1 Terra can check bounded visual tasks. Follow the [UX handoff](../references/ux-journey-handoff.md)
   for design judgments, rendered evidence and retests. Workers return changes, executed checks and gaps.
3. **Validate the result.** Astra compares the actual diff or deliverable and evidence with each criterion.
   Return material gaps to the writer, rerun affected checks and reassess the changed result. Report what is
   proven, what failed and what remains unverified.

Respect the user’s picker. Keep project model and effort overrides unset. The current Sol worker ID is
`gpt-6.2-sol`. Verify a newer ID in the active client before updating the worker default and all named Sol
roles together. Confirm the actual model used. If Astra is unavailable, identify the acting lead and reviewer
and keep the same evidence requirements. Distinguish unavailable tools or quota from a quality problem.
Supply missing evidence or raise effort for an incomplete analysis. Do not switch providers or share private
material without authorization.

## Independent review

- **Small.** Keep a mechanical change and its focused check in one session.
- **Normal.** State the plan, assign one writer and verify the affected behavior. Include rendered evidence for
  user-facing changes and independent review for multi-layer work.
- **Complex.** Use a read-only planner first, deterministic tests and a fresh read-only reviewer after validation.
  This includes tenant or authentication boundaries, financial records, concurrency, migrations with data risk
  and public contracts. Check relevant failure paths, such as duplicate payroll submissions or an interrupted
  stock transfer. The server must preserve exact amounts, audit history and tenant isolation.

In Codex use `dev_lead_reviewer` for independent final review. Other GPT workflows use GPT-6.3 Astra when
available. Native workflows keep their own routing. Give the reviewer the original request, affected contracts,
final revision, executed checks, specialist evidence and gaps before sharing the writer’s conclusions.
Ask for one verdict with severity, location, impact and required correction for each material finding.
After fixes, return the changed paths and new evidence to that reviewer. The lead validates the outcome
separately. If independent review is required and no capable independent reviewer is available, record it as
pending and leave the merge open.
