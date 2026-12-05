## Resume here

- **Repository:** KodBena/LengYue
- **Active source branch:** `refactor/frontend-WU-01-error-message-boundary`
- **Base branch / starting SHA:** main / `165bd6d482a8f6929d2fd9633ef1ee0d2d05442a`
- **Latest verified source HEAD:** starting revision above; current branch HEAD advances with the worklog checkpoint immediately following this entry.
- **Pull request:** none yet.
- **Active work unit:** WU-01 — one error-to-message boundary. The work-order checkbox remains `[ ]` until the implementation or evidence-backed disposition is merged and all §5 proof obligations are recorded.
- **Scope and invariants:** consolidate only equivalent `unknown → message string` conversion. Preserve each caller's translation, logging, notification, retry, and domain context. Preserve existing Error/non-Error semantics unless an evidenced defect justifies a documented correction. Do not rewrite error classification, error identity, wrapping/rethrow, or deduplication-key behavior merely because it contains `instanceof Error`.
- **Authoritative work order:** [frontend simplification remediation](../../docs/notes/audit/frontend-simplification-remediation-work-order-2026-12-05.md)
- **Static-tooling dispatch:** [auditor-to-maintainer instructions](../../docs/dispatch/auditor-to-maintainer-frontend-static-tooling-2026-12-05.md)
- **Preserved static census:** [2026-12-05T00-39-31-801Z-67325](static/2026-12-05T00-39-31-801Z-67325/README.md), source revision `54df4f2b7d230e3cc80c4070dac1036e4a5b3300`; TypeScript AST rule returned 29 `instanceof Error` matches; JavaScript rule returned none. Vue SFCs are outside that AST scan, so this is not a complete migration inventory.
- **Environment limitation:** the current execution container has no repository checkout and cannot resolve `github.com`; no local frontend test, typecheck, lint, or build has been run. This remains unverified, not green.
- **Other workstream context:** PR #524 commissioned the work order and static runner. Its documentation graph refresh was previously outstanding; it is not part of WU-01 unless this unit's documentation structure changes.
- **Design status:** the helper's name/location, coercion failure semantics, call-site inventory, and both defect-reflex answers remain under investigation. No source changes have been made.

### Resume sequence

1. Read the work order, dispatch, root/frontend/test guidance, and applicable ADRs in full.
2. Inspect every candidate source file in full; distinguish pure message extraction from error classification, identity, wrapping, and deduplication.
3. Before editing, record the generalized defect class and type-level correction, then the operational lapse, and settle the pure helper contract including unusual string-conversion behavior.
4. Add unit tests for Error, subclass/empty message, non-Error primitives/objects, null, undefined, and unusual or throwing conversion behavior; use the unit tier for the pure function.
5. Migrate only equivalent call sites, update `frontend/FILES.md` if a new source file is created, and retain all contextual side effects at their current owners.
6. Obtain local targeted tests, strict typecheck, lint, and production build evidence; inspect the full diff and residual search results.
7. Update this log and open a focused PR. Leave WU-01 unchecked until the §5 exit criteria and merge are complete.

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


### 2026-12-05 — static census executed and findings adjudicated

- The maintainer ran `frontend/scripts/run-static-remediation-audit.mjs` under Node v26.13.1 / npm 11.20.0 against source revision `54df4f2b7d230e3cc80c4070dac1036e4a5b3300`. Run ID: `2026-12-05T00-39-31-801Z-67325`. All 33 steps completed; zero failed steps. Pinned versions were jscpd 5.4.3, Knip 6.50.0, and ast-grep 0.51.3.
- The preserved jscpd exact pass reported 659 clone pairs / 8,422 duplicated lines / 4.83%; the identifier-normalized pass reported 887 pairs / 11,513 lines / 6.61%. These are not refactoring quotas. Many findings are same-file or test-fixture repetition; the cross-file modal/editor CSS and selected repeated mechanisms are source-review leads.
- Knip reported 94 issue-file groups, including unused files, exports/types, duplicates, and unlisted dependencies. Its Vue compiler limitations remain relevant. ast-grep scanned TypeScript under `src/` and `tests/`; Vue SFC script/template/style blocks were not parsed, and the scan's JavaScript sub-runs found no JavaScript files in those roots. Absence of an AST match in a Vue SFC is not evidence that the SFC lacks the construct.
- The run's `git status --short` recorded untracked `../.jwt_secret`, `../research/lyt/__pycache__/`, `../research/lyt/tests/__pycache__/`, and the intended `ephemera/static/` report directory. The report artifacts were committed; the secret and Python cache paths are not part of PR #524's changed-file list and must remain uncommitted.
- Verified `filters.ts` path history: only the repository's initial commit `e5c857bc1402d9de987980fc7598a4131dab8150` (2026-04-26). Its predicate exports have no apparent consumers in the inspected source; treat it as a strong, low-priority deletion candidate after one final work-branch reference check and build.
- Verified `contract.ts` history includes `48cf78b423bac313772bcd09e5477edefa562853` (2026-06-12), which explicitly says it mirrors the new generic `subscribe` API. The adjacent typed-dispatch worklog describes the interface as orphaned and documents signature drift. It is retained pending a deliberate contract-owner decision, not deleted from Knip output. Distinguish upstream `KataGo/docs/Analysis_Engine.md` wire protocol, frontend `types.ts` wire shapes, and `contract.ts` frontend transport/client API.
- Added the adjacent `useAppDialogs.ts` active-request overwrite case to WU-03's lifecycle review. Added the direct `@codemirror/view` dependency gap to the editor work (WU-18). Recorded the similar requestAnimationFrame batching in `analysis-ledger.ts` and `stability-trajectory-store.ts` for typed-mechanism review, explicitly preserving the ledger's synchronous first-packet/purge and change-set notification semantics.
- Updated WU-21 to prioritize hidden duplicate behavior and ownership/lifecycle defects over conspicuous dead-code cleanup, and to retain `contract.ts` until its scope and enforcement role are decided. No application source was changed.
- Verified `frontend-static-ci` run 47456080275 / run 133 completed successfully on PR head `878cba51e188ddc9c663d6cae6959387950341d1`. The current work-order/worklog commits occur after that checked head and will receive their own CI run.
- Documentation graph generation remains outstanding. This PR remains draft until the graph is regenerated and reviewed.

### 2026-12-05 — correction: `contract.ts` is not protocol SSOT

- Corrected the earlier census disposition. `contract.ts` is an unused frontend `IKataGoClient` interface, not the KataGo wire protocol, not a transcription of `Analysis_Engine.md`, and not the frontend's machine-readable wire schema. The wire-protocol reference and the frontend's `types.ts` are separate concerns.
- GitHub code search found no `IKataGoClient` consumers outside `contract.ts` and the historical worklog. Its interface is stale against `KataGoClient`: `connect()` omits the concrete `url` and callbacks parameters, while `subscribe` admits a wider query type than the implementation. The 2026-06-12 change updated one signature but did not make this interface an enforced port.
- Supersedes the preceding addendum's “retained pending contract-owner decision” line. WU-21 now treats `contract.ts` as a probable obsolete parallel sketch: repeat exact reference and history checks on the work-bearing branch, then delete it if no importer, implementation, generated consumer, or external public contract appears. Do not repair a dead interface solely to justify retaining it.
- WU-03's witness now explicitly includes `useAppDialogs` re-entrancy: tests must prove a second request cannot silently orphan a pending promise.
- No application source was changed in this documentation revision.


### 2026-12-05 — WU-21 behavioral candidates, completion ledger, and branch identity

- Re-opened the preserved census and the current `main` source at the work-order baseline to explicate three higher-value behavioral-duplication candidates before lower-priority dead-code cleanup.
- **qEUBO pin-current workflow:** the jscpd report identifies the same 11-line prompt/cancel/`q.pinCurrent`/success/error flow in `PboPopover.vue::onPin` and `QeuboBookmarks.vue::onNewFromCurrent`. Confirmed both call sites and `useQeubo.ts::pinCurrent`: the duplicate is the UI orchestration, not the domain mutation. The work order now pins cancellation, name forwarding/trimmed success display, and error-reporting semantics as witnesses; rename/delete flows remain distinct.
- **Engine-model mode interpretation:** confirmed the SELECTOR-capability and `availableModels` derivations in `EngineModelSelect.vue`, `EngineMatchModal.vue`, and `PlayEngineModal.vue`, plus the modal-only single-engine label fallback. Also inspected `types/engine.ts`, `useEngineModelSelection.ts`, `keybindings-catalog.ts`, and the service-side probe/routing context. The existing composable owns cycle/swap actions, not presentation derivation; the work order requires that ownership decision before creating a competing helper and preserves the context-specific connection/probe gates.
- **Board overlay geometry:** confirmed `BoardHeatmapOverlay.vue` and `BoardVariationsOverlay.vue` independently compute pad/cell and point-to-SVG projection while `engine/board-geometry.ts::boardGeometry` already owns pad, cell, stone radius, and `toSVG(Point)`, and has consumers in other renderers. The work order makes overlay styling/ring policy local, coordinate projection shared, and calls out the raw `size: number` / `size - 1` denominator as a precondition/type question rather than assuming the current API rejects invalid sizes.
- Added one Markdown completion checkbox under each of WU-01 through WU-21. `[ ]` means not done and `[x]` means done; a unit is checked only after its §5 exit criteria, proof, log, and merge/disposition are complete. Added the mandatory exact `WU-NN` token to source branch names, with `refactor/frontend-WU-01-error-message-boundary` as the canonical example and one-WU-per-branch/PR as the default. The documentation/commissioning branch is explicitly exempt.
- Reconciled the earlier §4 statement that `contract.ts` should be retained pending a contract-owner decision. That statement was stale after the later owner clarification; §4 and WU-21 now consistently treat it as a probable obsolete frontend interface whose deletion is expected after final branch-local history and reference checks.
- Updated the baseline observations to include the board-geometry finding. These are source-review candidates only; no application source was changed.
- Work-order update commits: `ca87856c787512b332fd597b81ce8a6995188a77` (candidate detail, checkboxes, branch rule) and `79fffdd318b45a5a8af33ead258f6b6d10c63c79` (baseline/contract-disposition consistency).
- Documentation graph generation remains outstanding; no graph artifact is claimed regenerated by this documentation update.



### 2026-12-05 — WU-01 started: error-to-message boundary

- Created source branch `refactor/frontend-WU-01-error-message-boundary` from current `main` at `165bd6d482a8f6929d2fd9633ef1ee0d2d05442a`. This is the latest main, whose first parent is the work order's stated audit baseline `6e4499ba176ff3d8891d847a6d494ff3e7d62d6b`; the documentation commissioning merge is therefore included without changing the historical audit snapshot.
- No WU-01 implementation code has been authored yet. The work-order checkbox remains unchecked.
- Initial reconnaissance: the preserved static-tooling run is pinned to source revision `54df4f2b7d230e3cc80c4070dac1036e4a5b3300`; its TypeScript `instanceof Error` AST report contains 29 matches and its JavaScript report is empty. The dispatch says Vue SFCs are not covered by that AST scan. GitHub source search additionally surfaces SFC and script matches; a call-site-by-call-site review is still required.
- The AST matches include non-equivalent behaviors (for example, error identity rethrow/wrapping and the unhandled-rejection deduplication key); these are not presumed to belong to the message-formatting boundary. The migration set will be decided from full source context, not by mechanically rewriting every `instanceof Error` expression.
- The execution container has no LengYue checkout and cannot resolve `github.com`; local npm commands and repository tests cannot currently be run here. This is an environment limitation, not test evidence. The branch can still be inspected and changed through the GitHub repository interface; local verification remains an explicit proof obligation before merge.
- **Type question — pending source review:** identify the generalized duplicate-conversion defect and the exact typed boundary, including the treatment of non-Error values and hostile/throwing string coercion. No implementation contract is claimed settled yet.
- **Operational question — pending history/source review:** establish why multiple owners each authored the conversion rather than importing a common pure boundary. No causal account is claimed settled yet.
- Next: finish end-to-end reading of governing frontend/test guidance and applicable ADRs; inspect full source for each in-scope candidate and existing test conventions; settle and record the two reflex answers and contract before editing code.


### 2026-12-05 — scope interpretation: no presumption in favor of legacy special cases

- The maintainer reinforced the work order's consistency rule: a caller-specific or historically existing variation is not, by itself, justification for leaving it unrefactored. The default is to investigate and remediate accidental inconsistency.
- For WU-01, each candidate that remains outside the shared message-extraction contract needs an explicit, evidence-backed disposition: identify its genuinely distinct contract/behavior, the reason that distinction is necessary, and the source/test/history evidence supporting it. “Different call site,” “special purpose,” or “pre-existing” is not sufficient.
- This is not permission to flatten distinct error semantics. Error identity/classification, wrapping/rethrow, deduplication keys, and pure message extraction are different *candidate contracts*; inspect their consumers and witnesses. Any distinct contract that is correct and required may remain, but only after its necessity is demonstrated. An accidental difference in message conversion is to be corrected, not enshrined as an exception.
- No implementation change is made by this clarification. WU-01 remains in progress and its completion checkbox remains unchecked.
