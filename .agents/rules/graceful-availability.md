---
trigger: always_on
description: "Keep already-built functionality usable with narrow safeguards and graceful UI/UX fallbacks instead of unnecessary lockouts."
---

# Keep built features usable with graceful UI/UX safeguards

Owner standing rule (2026-12-11, from DriveOPX and CounterOPX) for every agent and IDE. It strengthens
[Ship capabilities on, and guard what is not ready](../../AGENTS.md#ship-capabilities-on-and-guard-what-is-not-ready).

1. **Do not withhold or lock out built functionality out of unnecessary strictness, especially in Production, unless explicitly
   instructed otherwise.** Never disable screens, hide configuration paths, ship completed features switched off, or freeze whole
   workflows merely because a third-party approval, an optional provider (email or SMS delivery, object storage, a document scanner,
   a time clock device), a setting an operator has not filled in yet, or one isolated record is still pending or degraded.
2. **Replace blanket blocks with narrow safeguards and graceful UI/UX handling.**
   - **Isolate failures** to the affected action, record or provider instead of freezing unrelated work on the same page or project.
   - **Keep safe actions open** (viewing, configuring, the manual path, exports, retries for unaffected paths) while a dependency
     is pending or down.
   - **Explain at the point of use**, in plain end-user words: what is waiting, who must act, what still works right now, and the
     manual or alternative path. Never lose what the person typed and never show a dead-end error screen.
   - **Avoid unnecessary friction** on low-risk or reversible steps.
3. **Hard guardrails stay strict.** Never bypass the gates for effects that spend or confirm money (a payment is recorded by a
   person; a subscription term is confirmed only by the deployment operator), messages sent on a person's behalf, the
   void-never-delete rule for financial records, tenant isolation, authentication and authorization checks, or secret and personal
   data hygiene. Test both the available and the degraded state honestly. An explicit owner instruction in the current request
   takes precedence.
