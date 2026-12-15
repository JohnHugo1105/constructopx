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

# PR Review, Over-Strictness Audit & Fix (Claude Code Bridge)

Read and follow the canonical skill and its rubric in full before inspecting or modifying any PR:

- [Canonical pr-review-fix workflow](../../../.agents/skills/pr-review-fix/SKILL.md)
- [Strictness and Graceful UX Rubric](../../../.agents/skills/pr-review-fix/references/strictness-and-ux-rubric.md)

## Claude Code Routing

- Follow [CLAUDE.md](../../../CLAUDE.md) for model routing and one-pass delivery rules (`AGENTS.md` boundaries remain non-negotiable).
- Perform the review, targeted fixes, and validation directly unless Complex-tier / security-boundary independent review applies (`dev-lead-reviewer`, `security-engineer`) or the user explicitly requests specialist subagents (`ui-ux-expert`, `senior-engineer`, `Explore`).
- Never push, merge, approve, post PR comments, or bypass [AGENTS.md](../../../AGENTS.md) autonomy boundaries without explicit authorization.
