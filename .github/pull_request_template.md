<!--
Keep this body as the CURRENT state of the work (AGENTS.md, "One-pass delivery flow"). Anyone, human or agent, should be able to
continue from this page alone. This repository is public: no secrets, keys, real worker, pay or customer data, and no detail of a
security finding (name it by number and severity; the detail stays in the private report).
-->

## Goal
<!-- One sentence: who does what, and what must be true afterwards. -->

## Status
- State: Draft / In progress / Blocked / Ready for review
- Last updated: <date> by <person or agent tool>

## Done so far
<!-- What exists on this branch now, in a few lines. -->

## Next step (exact)
<!-- The file, test or command to continue from. Rewrite this before you stop. -->

## Decisions and why
<!-- Each choice that was not obvious, and the reason. Name the business-rules section followed. -->

## Not in scope / left for later

## Verification
<!-- Build once, test once (.agents/rules/build-and-test-once.md). State exact commands, filters and counts, and what was not run. -->
- [ ] Build (`dotnet build ConstructOPX.sln --configuration Release`; `npm run build --prefix web` when the client changed):
- [ ] Affected .NET tests (`--no-build`, exact `--filter`, counts, SQL Server or skipped):
- [ ] Affected web specs (`npm test --prefix web -- --watch=false --include <spec>`):
- [ ] Source guards (`check:no-gradients`, `check:no-accent-borders`, `check:server-backed-interactions`, `check:secret-hygiene`):
- [ ] Migration checks, when the model changed (`has-pending-model-changes`, idempotent script replay, clean and populated):
- [ ] Rendered check at 375 x 812, 768 x 1024 and 1440 x 900, when a screen changed:
- [ ] Not run, and why:

Performance: <!-- "no measurable path touched", or the before and after numbers, or "not measured", why, and the command to measure. -->

## Housekeeping
- [ ] `docs/business-rules.md`, `docs/api/` and the operations runbooks match the change
- [ ] `git status` accounted for: no scratch files, logs, build output, debug or dead code
- [ ] Dev servers, containers and test databases started for this work are stopped and removed

## Blockers and open questions
