# Frontend simplification remediation — workstream log

## Resume here

- **Repository:** KodBena/LengYue
- **Documentation / tooling branch:** docs/frontend-simplification-remediation-2026-12-05
- **Base branch / SHA:** main / 6e4499ba176ff3d8891d847a6d494ff3e7d62d6b
- **Scope:** commission the frontend simplification remediation, provide a local static-tooling runner, and partition later source changes into WU-01 through WU-21.
- **Authoritative work order:** [frontend simplification remediation](../../docs/notes/audit/frontend-simplification-remediation-work-order-2026-12-05.md)
- **Static-tooling dispatch:** [auditor-to-maintainer instructions](../../docs/dispatch/auditor-to-maintainer-frontend-static-tooling-2026-12-05.md)
- **Local runner:** [run-static-remediation-audit.mjs](../scripts/run-static-remediation-audit.mjs)
- **Branch revision:** read the current PR #524 head before resuming; this log is append-only execution context, not a branch-ref authority.
- **Application source state:** no application source changed; the new runner is a read-only collection script.
- **Not run:** the static census, source tests, typecheck, lint, production build, and performance captures. This session had no local repository checkout; the available container has Node 22, while the frontend requires Node 26.x.
- **Outstanding documentation proof:** the canonical documentation graph generator must be run from a full checkout using node tools/doc-graph/generate.mjs. The graph was not refreshed by this session.
- **Execution environment limitation:** this context lacks the resources needed to run the project under autoharn discipline; no ledger operation is claimed.

### Resume sequence

1. Inspect PR #524 and check out its branch in a full local repository clone.
2. With Node 26.x active, run cd frontend && node scripts/run-static-remediation-audit.mjs.
3. Review frontend/ephemera/static/<run-id>/README.md and summary.json first; inspect every failed step and preserve the reports.
4. Run node tools/doc-graph/generate.mjs from the repository root, inspect generated artifacts, and commit the graph refresh if it differs.
5. Begin WU-01 on a source branch based on then-current main. Re-read all touched source and test guidance; answer the two defect-reflex questions before code; append execution evidence here on the work-bearing branch.

## Chronology

### 2026-12-05 — audit disposition, work-order revision, and tooling runner

- Confirmed main baseline: 6e4499ba176ff3d8891d847a6d494ff3e7d62d6b.
- Read the repository orientation and frontend contributor contract, current ADR synopsis, governing execution-integrity and structural-hygiene texts, file-size/performance/mechanization guidance, and the open frontend ADR-0013 rebuke/response dispatch pair.
- The simplification audit was treated as reconnaissance. Its strongest direct candidates were split from large-file responsibility decomposition and possible dead-code removals.
- Revised the work order to distinguish rationale from mandate. Existing UI variation is now treated as potentially inconsistent behavior to investigate, not as justification by itself. The work order gives engineers explicit latitude to resolve clear adjacent defects in-passing, and requires evidence-backed escalation when the issue is broader or ambiguous.
- Added frontend/scripts/run-static-remediation-audit.mjs. It pins jscpd 5.4.3, Knip 6.50.0, and ast-grep 0.51.3; fetches tools through npm exec without modifying project dependencies; captures full command/stdout/stderr/result records; continues after individual collector failures; and writes a timestamped report under frontend/ephemera/static/.
- Updated the static-tooling dispatch to use the runner and explain its SFC, Knip, and ast-grep coverage boundaries.
- Hardened the runner so a per-step directory or log-write failure is recorded as that step's failure without stopping later collectors. Interim summaries report running until the full collection completes.
- Added explicit Knip version capture and ast-grep `--inspect summary` on each rule/language scan so the stderr report records file-discovery/skip counts alongside the structured matches.
- Re-read the current official CLI references for jscpd 5.4.3, Knip's reporter/output/no-exit-code flags and Vue compiler limitations, and ast-grep's rule/JSON/inspection flags before finalizing those invocations.
- Parsed the final runner source successfully after the last changes. This is a syntax check only; the runner and collectors remain unexecuted in this environment.
- GitHub Actions `frontend-static-ci` was observed in `in_progress` on PR #524 head `30ea49e63bec2ed156a9b3fe018c8727d21adf23`; no passing conclusion is recorded.
- Anchored the in-passing correction rule explicitly in ADR-0000 and ADR-0013: contract-first correction is allowed at the same verification boundary; broader or ambiguous matters are surfaced rather than silently treated as out of scope.
- Checked the runner's JavaScript syntax; did not execute the collectors because this context has no repository checkout and only Node 22.
- No source tests, typecheck, lint, build, performance captures, or static tooling were run. The runner is committed but awaits maintainer execution under Node 26.x.
- Attempted to obtain a local repository checkout for the canonical doc-graph generator; the environment could not resolve github.com. The graph refresh remains outstanding rather than claimed complete.
