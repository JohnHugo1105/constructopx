---
trigger: always_on
description: "Build once, test once, rerun only what failed; no GitHub Actions dispatch or rerun unless the owner asks."
---

# Build and test once

Owner standing rule (2026-12-15, from CounterOPX; restated for ConstructOPX on 2026-12-15: "avoid repetitive build and test runs")
for every agent and IDE. It tightens the [test posture](../../AGENTS.md#test-posture-run-the-minimum-affected-tests) and the
[one-pass delivery flow](../../AGENTS.md#one-pass-delivery-flow). It never removes a gate that correctness needs.

1. **Write the full change before the first build.** Finish every planned edit across source, web, tests and docs (or merge every
   worker's part first), then run one build per tree: `dotnet build ConstructOPX.sln --configuration Release` and, when the client
   changed, `npm run build --prefix web`.
2. **Test with `--no-build`.** When only test files change after a clean solution build, build only that test project
   (`dotnet build <TestProject.csproj> --no-dependencies`), never the solution. Reuse the built API and web output for local smoke
   checks and audits instead of rebuilding.
3. **Rerun only what failed, by name.** A passing result stays valid until a file it covers changes. Do not rerun a green suite to
   be sure, to refresh a number, after an unrelated fix, or because another agent took over.
4. **Run the full gate once.** The full applicable gate runs once at the end of the work and again only after merging `main` or
   another branch. A fix made after the full gate gets its targeted check only; list in the PR which commits the full gate did not
   cover.
5. **Workers do not each build.** With parallel workers or subagents, each writes its part and runs at most one focused pass. The
   lead merges the parts, builds once and runs the gate once. Never run two builds in one tree at the same time.
6. **No GitHub Actions dispatch or rerun unless the owner asks.** Do not start or rerun a workflow (`gh workflow run`,
   `gh run rerun`, an API dispatch), do not push only to trigger CI, and do not use CI in place of a local check, unless the owner
   asks for that in the current request. Reading the logs of a past run is fine. The repository's own triggers are unchanged: CI
   still runs by itself when a pull request is marked ready for review ([CI rules](../../docs/development/testing.md#github-actions)).
7. **Say what did not run.** This rule is never a reason to claim a check that was not run. Name every reused, skipped or unrun
   scope in the report and the PR, with the exact commands, filters and counts of what did run.
