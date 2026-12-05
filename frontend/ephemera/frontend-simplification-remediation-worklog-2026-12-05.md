## Resume here

- Repository: KodBena/LengYue
- Active source branch: `refactor/frontend-WU-03-promise-modal-lifecycle`; WU-03 is complete and merged. The retained source branch contains the independently reviewable implementation history.
- Work-unit status: WU-01, WU-02, and WU-03 are complete and merged (PRs #525, #526, and #527). The authoritative work-order checkboxes are marked complete.
- WU-03 merge: PR [#527](https://github.com/KodBena/LengYue/pull/527), merged 2026-12-05 using GitHub's normal merge method. Merge commit: `e4399452353a9983f081190a78262562987591b2`. All 12 PR commits are retained; no squash, rebase, or force update was used.
- Merged component lifecycle owner: `frontend/src/lib/promise-modal-lifecycle.ts` exports `createPromiseModalLifecycle<Input, Result>()`, with a resolver-free `closed | pending` public state, typed re-entry rejection, and single-shot settlement that clears ownership before resolving.
- Migrated components: `ConfirmCloseBoardModal.vue`, `ConfirmLoadModal.vue`, `ResetAllKeybindingsModal.vue`, and `HyperparamPromptModal.vue`. Their domain-specific inputs/results, validation, focus, Teleport, templates, and styles remain local; component templates/styles were byte-compared against baseline and unchanged.
- Application-wide dialog owner: `useAppDialogs.ts` uses a distinct typed FIFO queue for independent confirm/alert/prompt callers. Renderer state is immutable and resolver-free; branded request identity is carried into settlement so stale/double actions cannot settle a successor.
- Witnesses cover lifecycle transitions, all four component contracts, both FIFO orderings, stale request settlement, and queue-idle teardown for global dialog-owning integration suites. Existing mint and workspace-recovery tests discharge their exact dialog requests.
- `frontend/FILES.md` describes the shared component lifecycle and separate app-wide FIFO owner.
- Final exact merged-head hosted CI: run [47573109046](https://github.com/KodBena/LengYue/actions/runs/47573109046), completed successfully on PR head `638a2a4466aedf7e0267e6a3d97cef2e3e0f954b`. Full configured suite: 310 test files passed, 3 skipped; 3,761 tests passed, 8 skipped. Both VM User Timing regressions, request-counter contract, strict Vue typecheck, ESLint, and production build passed.
- The user additionally reported a separate local `npm run test:run` with no regression. This is recorded as the maintainer's manual report, not as independently captured local output.
- Latest `main` head immediately after merge: `e4399452353a9983f081190a78262562987591b2`. The WU-03 checkbox was changed to `[x]` only after GitHub confirmed `merged: true`.
- Environment note: this session had no mounted LengYue checkout; no local npm commands are claimed. Verification evidence is the hosted workflow above.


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
- This is not permission to flatten distinct error semantics. Error identity/classification, wrapping/rethrow, deduplication keys, and pure message extraction are different *candidate contracts*; inspect their consumers and witnesses. Any distinct contract that is correct and required may remain, but only after its necessity is demonstrated (c.f. [ADR-0008](../../docs/adr/0008-classification-discipline.md)). An accidental difference in message conversion is to be corrected, not enshrined as an exception.
- No implementation change is made by this clarification. WU-01 remains in progress and its completion checkbox remains unchecked.



### 2026-12-05 — WU-01 defect reflex answered before implementation

**(a) Type/typing discipline that forecloses the class.** The generalized defect is duplicated interpretation of an unknown thrown value as plain message text. Each caller has independently re-authored the same distinction between native `Error` instances and all other thrown values. The one contract is `errorToMessage(error: unknown): string`: it owns the `Error.message` / `String(error)` decision and returns a string. This is a pure Band-1 boundary, independent of translation or UI/service context. It deliberately does not catch an exception thrown by an `Error.message` accessor or by JavaScript string coercion; swallowing either would create a second failure policy. Callers continue to own error classification, domain context, localization, logging, notification, retry, and any identity-preserving rethrow/wrapping. A structural lint over the repeated source shape is required as the prevention mechanism because a TypeScript function signature alone cannot prohibit a caller from re-authoring its body inline.

**(b) Operational lapse (executive/maintainer-owned).** The 2026-06-01 stringly-typed-contract audit filtered this expression as benign display extraction while targeting the separate failure class of encoding structured error data in `.message` and parsing it later. That was a legitimate scope distinction, but it left the display-conversion mechanism without an SSOT owner. Later feature work repeated the idiom at new catch sites. The later static AST census made some instances visible but is a report-only collector; neither it nor review vigilance was a preventive gate. The executive gap was the absence of (1) a shared typed conversion boundary and (2) a class-wide build-time guard against the repeated idiom. WU-01 will install both rather than relying on future authors to remember the convention.

- **Contract edge semantics:** `Error` and subclasses return their `.message` unchanged; non-Error values, including `null` and `undefined`, use the language's `String(value)` conversion. Custom primitive conversion is honored. If `.message` access or non-Error string coercion throws, the exception propagates unchanged. The helper is not a sanitizer and does not invent a fallback message.
- **Retained variations are proof obligations, not exemptions.** The rejection backstop's `Error:` prefix distinguishes Error instances from string reasons in its deduplication key; its text extraction can still use the common helper. `LearnPathModal` intentionally presents expected `LearnPathError` messages without a class prefix but retains `String(err)` for unexpected errors so their runtime type remains visible; the distinction will be documented at the call site and the expected branch will use the shared helper. `useQeubo` / `usePlayFromPosition` convert unknown values into Error instances while preserving existing Error identity, a different output contract. `RootErrorBoundary` separately normalizes its stored value to an Error. The Vitest reporter's `ErrorSummary` includes the error name and JSON serialization for non-Errors, so it is a separate structured-summary contract. No other special-purpose difference is accepted without source evidence.
- **No source implementation was authored before these two answers were recorded.** The work-order checkbox remains unchecked.


### 2026-12-05 — WU-01 implementation, residual consistency repair, and verification boundary

- Completed the call-site review before authoring the source changes. The generalized type and operational answers above were recorded before implementation, as required by ADR-0000.
- Added src/lib/error-message.ts with errorToMessage(error: unknown): string. The conversion contract is exact: native Error values return .message; all other values use String(value); exceptions from accessors or coercion are not swallowed.
- Added Tier-1 tests for Error/subclass/empty message, strings/numbers/booleans/bigints/symbols/null/undefined, a custom Symbol.toPrimitive, and propagation of throwing message access/coercion.
- Migrated the repeated extraction sites across main.ts, API client, state parsing, setup/auth/SGF/library/review/board composables, sync service, analysis-bundle encoder, qEUBO/editor/tree components, RootErrorBoundary, and scripts. Preserved each caller's own translation, logging, notification, state transition, and retry behavior.
- Reviewed the non-equivalent cases against consumers and tests. The rejection backstop's Error: prefix remains part of its deduplication key only; human-facing reasonText now delegates to the helper. LearnPathError remains a typed expected-error discriminator; expected failures use message text, while unexpected failures retain the runtime type in their presentation. Error identity is preserved in the qEUBO/play-from-position wrappers and RootErrorBoundary storage path. The Vitest reporter retains its structured {name, message} result and JSON-first non-Error serialization.
- The full frontend/docs/i18n.md guide was read. Its backend-error section says translated wrappers pass the English message through (err.message), not the Error.toString class prefix. On that evidence, corrected the previously inconsistent direct String(err) UI paths in MintCardModal.vue and AnalysisService.clearCache(); these were not accepted as special-purpose variants.
- Added explicit witnesses for the retained rejection-backstop key distinction and Learn Path error rendering, plus assertions for the corrected MintCardModal and AnalysisService user-visible text.
- Added eslint-rules/error-message-boundary.js and a RuleTester suite. The rule catches the repeated ternary and adjacent if/return forms while admitting the explicitly distinct classification/identity/dedup/structured-output examples. It is enabled as an error over src/**/*.ts, src/**/*.vue, and frontend scripts; the helper itself is excluded because it is the one authoritative implementation. The rule documents its syntactic coverage limits rather than claiming arbitrary semantic equivalence detection.
- Updated frontend/FILES.md for the new Band-1 helper.
- A review of the ESLint 10 RuleTester API found that afterAll is not a declared static hook. Removed the unsupported RuleTester.afterAll assignment; Vitest describe, it, and it.only remain wired through the supported static hooks. This correction was committed as bfcdf5bbe878233a7f67c071afe6e957784f3f85.
- Implementation commits: 7f99128768bc0618b55543dc00f3a9749cd17c5d and 5e8451a317396271f2152dbb852d140461a60983; the RuleTester hook correction is bfcdf5bbe878233a7f67c071afe6e957784f3f85.
- The implementation spans 41 source/config/test/file-map paths in those two implementation commits. No work-order checkbox was changed.
- Not run: local unit/integration tests, strict TypeScript check, ESLint, production build, and the full Vitest suite. This environment has no LengYue checkout and cannot resolve github.com, so no local execution result is available. The branch has not yet been validated by hosted CI. These remain mandatory proof obligations; no claim of completion is made.
- Next: open a draft PR against main, inspect its diff, obtain hosted static CI evidence, and arrange the maintainer's Node-26 local targeted and full-suite verification before any merge decision.



### 2026-12-05 — WU-01 draft PR opened

- Opened draft [PR #525](https://github.com/KodBena/LengYue/pull/525) from `refactor/frontend-WU-01-error-message-boundary` to `main`. GitHub reported 42 changed files (41 implementation/config/test/file-map paths plus this append-only worklog), 495 additions, and 75 deletions at the time of opening.
- Verified `main` was still exactly `165bd6d482a8f6929d2fd9633ef1ee0d2d05442a`; the PR base SHA matches the branch's starting SHA, so no unrelated main advance needs integration.
- Hosted `frontend-static-ci` run `47564100148` appeared in progress on PR head `31631b31b7180443f90deae50d0b0d8a313c6103`. This was before the worklog-only provenance checkpoint commit; verify the new head's run separately.
- PR is deliberately draft. No test, typecheck, lint, or build result is claimed from the execution container. No merge is requested or performed; WU-01 remains unchecked.



### 2026-12-05 — hosted CI failure diagnosis and correction

- The first two hosted `frontend-static-ci` runs, `47564100148` and `47564151692`, failed at typecheck with `TS7016` for `@sabaki/sgf` in `src/composables/sgf/useSgfLoader.ts`; lint and production build were skipped by the fail-fast job.
- Compared the file against the exact PR base `165bd6d482a8f6929d2fd9633ef1ee0d2d05442a`. The base had `// @ts-ignore — @sabaki/sgf has no type declarations` immediately above the `@sabaki/sgf` import. Our import insertion placed `errorToMessage` between the directive and its intended import, so the directive suppressed the wrong line. This was an implementation regression, not a pre-existing base failure.
- **(a) Type/typing discipline.** The durable way to make reliance on a positional suppression unnecessary is a real declaration for the SGF module (the upstream DefinitelyTyped tree contains an `@types/sabaki__sgf` definition with typed parse results). That package/dependency and import-style migration is an independent typing cleanup; it is not needed to correct this WU-01 regression and would require a lockfile update plus local API/type verification. No untyped ambient `any` declaration was introduced.
- **(b) Operational lapse.** The mechanical import insertion anchored at the first import declaration and failed to preserve the preceding diagnostic directive's attachment to the following import. The corrective operation moved the existing `@ts-ignore` back immediately above `import sgf`, leaving the helper import before it. Commit: `482de16eaafc15ce9111379472c3bd2e4f875eeb`.
- Hosted `frontend-static-ci` run `47564420132` then passed: locked install, VM User Timing vmThreads and vmForks regression checks, `vue-tsc -b`, ESLint, and production build. This verifies the static PR gate at that exact implementation SHA. It does not run the full configured Vitest suite.
- No local Vitest test or full-suite result is claimed. WU-01 remains unchecked and PR #525 remains draft pending the maintainer's Node-26 targeted and full-suite verification.



### 2026-12-05 — WU-01 merged and completion recorded

- Marked PR [#525](https://github.com/KodBena/LengYue/pull/525) ready for review after the maintainer reported that the full configured frontend test suite passed and the completed change behaved as expected in browser testing.
- Updated the PR verification record to distinguish the hosted static gate from maintainer-run local test/browser verification. No local test log or browser recording was attached; the latter remains explicitly maintainer-reported.
- Verified that `main` had not advanced from the PR's base and that the branch head was still `8271643de90ec0aeefa822c8e7021aadda7e99aa`. Merged with a merge commit, not squash/rebase: `5cb9bcc7c46d26f81220815f80e1fe752b3800a3`. This preserves all twelve branch commits and makes the reviewed PR head the second parent.
- Confirmed hosted static run [47564543519](https://github.com/KodBena/LengYue/actions/runs/47564543519) completed successfully on the PR head, including locked install, VM User Timing regression checks, TypeScript typecheck, ESLint, and production build.
- Performed the final candidate-source census at the immutable merge commit rather than trusting GitHub's still-stale code-search index: inspected all 28 entries in the preserved TypeScript AST report across 19 files, all nine Vue SFCs changed by this PR, both changed frontend scripts, and `analysis-service.ts`. The only remaining conversion-shaped branches are the documented classification/identity/diagnostic/structured-summary contracts listed in the Resume section; no duplicate plain-message extraction remains in the reviewed candidates.
- The SGF import suppression regression from the first static CI attempts was corrected before the final passing run. No unrelated source migration was added.
- Marked WU-01 complete in the authoritative work order only after merge and this completion record. The next unit remains WU-02.


### 2026-12-05 — WU-02 started: request-counter signal factory

- Created source branch `refactor/frontend-WU-02-request-counter-signal` from the exact latest `main` head `69126c28bbb1922e9f5707d9d943c748b9fcdca0` (the WU-01 completion merge). WU-02 has no predecessor dependency and no branch with the exact `WU-02` token existed at branch creation. No history was rewritten.
- Read the current full WU-02 scope and exit criteria, root contributor instructions, frontend architecture/test guidance, ADR-0000, ADR-0001, ADR-0002, ADR-0011, ADR-0012, ADR-0013, the relevant dispatch/status records, and both source modules plus their existing consumers/tests.
- Baseline source contracts:
  - `useMintDialogSignal.ts` exports `mintDialogRequestCount` and `requestMintDialog()`; App.vue watches the counter and the keybinding catalog calls the operation.
  - `board/usePassSignal.ts` exports `passRequestCount` and `requestPass()`; App.vue and the pass-mid-game integration test watch the ref, while the keybinding catalog calls the operation.
  - Both current refs are initialized independently, but their public `Readonly<Ref<number>>` annotations alias the underlying mutable refs. TypeScript prevents writes through that static view; it does not prevent JavaScript/runtime mutation. The modules also duplicate the same counter-and-increment mechanism.
  - `useSetupWizardSignal.ts` is a boolean level-state with open/close semantics. It is not a request counter and stays separate.
- **(a) Type/typing discipline that forecloses the class.** The generalized defect is duplicated request-counter implementations with an exposed reference whose claimed read-only contract is only a TypeScript annotation, leaving the underlying Vue ref writable at runtime. The shared type is `RequestCounterSignal`: a per-instance factory result with a `count: Readonly<Ref<number>>` view and a named `increment(): void` operation. The factory privately owns a new mutable `Ref<number>` for each call and exposes only Vue's `readonly()` proxy. This makes consumer writes unrepresentable through the TypeScript API and refuses them at the runtime proxy; independent construction makes cross-instance state sharing impossible by construction. The module-level adapters retain their existing exported names and observable ref identities.
- **(b) Operational lapse (executive/maintainer-owned).** There was no shared owner for the repeated counter mechanism, and the original review/test contract treated `Readonly<Ref<number>>` as sufficient without testing Vue's runtime write barrier. Existing tests proved that the two public operations increment their counters, but did not prove factory-instance independence or that the published read view actually rejects writes. The executive correction is one shared typed owner plus behavior tests over the general factory and both exported module adapters; a source census confirms the two callers contain no remaining counter implementation.
- **Verification tier.** The factory contract is explicitly about Vue reactivity and Vue's runtime readonly proxy, so a Tier-1 test (which excludes Vue reactivity) is the wrong tier. The new behavior test belongs in `tests/integration/`, where it will witness independence, read-only runtime behavior, observation through `watch()`, and both existing module exports. Existing keybinding-catalog and pass-mid-game tests remain relevant witnesses.
- **Implementation contract to preserve:** one private mutable counter per factory invocation; `count` starts at zero; only `increment()` mutates it; `count` remains a genuine Vue observable ref and is runtime-readonly; calling one instance does not affect another. `mintDialogRequestCount`, `requestMintDialog()`, `passRequestCount`, and `requestPass()` keep their names and behavior. No shared singleton is introduced by the factory.
- **Environment boundary:** this session has no LengYue checkout mounted and the prior worklog records that this environment cannot resolve GitHub for a local clone. No local Node/npm commands can be run here. The hosted `frontend-static-ci` workflow runs two other VM User Timing integration regressions, typecheck, lint, and build; it does not execute this new behavior test or the full configured suite. Those test results remain open proof obligations; no green result is inferred from static CI.
- No WU-02 source implementation or test has been authored before these two answers were recorded. The work-order checkbox remains unchecked.
- Next: add the Band-1 factory and `frontend/FILES.md` entry; adapt both modules without changing their public exports; add Tier-3 behavior tests; inspect the full changed-file diff and source search; use hosted CI for static checks and require a maintainer-run targeted/full suite before merge.


### 2026-12-05 — WU-02 implementation committed; verification outstanding

- Implemented `frontend/src/lib/request-counter-signal.ts` as the sole common owner. Its `RequestCounterSignal` interface exposes a readonly reactive count plus an explicit `increment(): void`; each factory call creates a new private `ref(0)`, exposes `readonly(count)`, and freezes the returned capability object.
- Replaced the duplicated counter construction and mutation in `useMintDialogSignal.ts` and `board/usePassSignal.ts` with two independent factory instances. Preserved all four existing public export names and left the boolean `useSetupWizardSignal` outside this abstraction.
- Added Tier-3 integration coverage for two independent instances, Vue's runtime-readonly proxy, observer delivery across increments, and independent mint/pass module adapters. Watchers are explicitly stopped in `finally`.
- Updated `frontend/FILES.md` in the same commit, recording the shared [B1] helper and both adapters' ownership.
- Implementation commit: `f53fd2774e0b63e49055813c971152704f3fa445`. The diff was fetched and inspected; it contains the five intended paths only. The new helper contains the only new `ref(0)` implementation; both old modules now delegate through `increment()`.
- Baseline duplicate census: the preserved ast-grep TypeScript report and pre-change source search found the two and only two live `requestCount: Ref<number> = ref(0)` initializations, in these modules. The post-commit GitHub code-search index continued to return links at the old `main` SHA and was not misrepresented as a search of the feature branch.
- **Not run:** targeted Vitest, full configured Vitest suite, `vue-tsc -b`, ESLint, and production build. This session has no mounted repository checkout. The hosted static workflow does not execute the new integration test or the full suite. No test/build pass is claimed.
- The WU-02 checkbox remains unchecked. Next: open a draft PR, inspect CI at the exact PR head, obtain the maintainer's Node-26 targeted integration-test and full-suite results, correct any demonstrated defects, and only then consider merge/closure.



### 2026-12-05 — WU-02 adds its Tier-3 contract test to the frontend CI gate

- The first `frontend-static-ci` run on PR #526, `47568214804`, passed the locked dependency install, both existing VM User Timing regressions, `vue-tsc -b`, ESLint, and production build. It did not execute the new request-counter integration test because the workflow did not yet name that test.
- That left the central WU-02 behavior witness dependent on manual execution. Since the existing workflow already runs targeted integration regressions, the same work unit now adds an explicit `Request-counter signal contract` step:
  `npx vitest run --project integration tests/integration/request-counter-signal.test.ts --reporter=verbose`.
- Workflow change commit: `8d19aa0fec97ef60287d93149489b2b79332338b`. This remains within the permitted frontend CI surface (ordinary targeted Vitest test); no browser/layout, GUI, documentation, classifier, token, or scheduled job was added.
- This change triggers a new hosted workflow run at the updated PR head. Its targeted-test result is pending and must be inspected before any claim of behavior-test success.
- The full configured `npm run test:run` suite remains required for the unit's final closure and is not added as a broad per-PR workflow job. No local test run is claimed.


### 2026-12-05 — updated WU-02 PR gate passed

- The expanded workflow run [47568374245](https://github.com/KodBena/LengYue/actions/runs/47568374245) completed successfully on PR head `542a1089f1406ace2da5cbbe43c882905c102b60`.
- Its per-step results are all successful: locked dependency install; VM User Timing regression under `vmThreads`; VM User Timing regression under `vmForks`; the new `Request-counter signal contract` integration test; `npx vue-tsc -b`; `npx eslint .`; and `npm run build`.
- This is the first run that actually executes the new Tier-3 request-counter test. The step result is green. The job-log download endpoint returned a 404 in this session, so no test count or detailed test stdout is claimed; the recorded evidence is GitHub's successful step and workflow conclusion.
- The implementation and workflow changes are therefore covered by a passing hosted typecheck/lint/build gate and by a passing hosted execution of the new targeted integration test.
- The full configured Vitest suite (`npm run test:run`) has not been run in this session and remains an explicit pre-merge requirement. No local test result is claimed.
- PR #526 remains draft; WU-02 remains unchecked and unmerged.


### 2026-12-05 — WU-02 full configured suite and final code gate passed

- Added `npm run test:run` to the existing `frontend-static-ci` workflow after the focused request-counter witness. This is an ordinary frontend test command, not a browser/layout, GUI, audit, classifier, token, or scheduled job.
- CI workflow change commit: `c69faa87c93e006814c370045950937cdc13f2fd`.
- Final code/workflow run: [47568548783](https://github.com/KodBena/LengYue/actions/runs/47568548783), completed `success` on PR head `c69faa87c93e006814c370045950937cdc13f2fd`. Runtime: Node `v26.13.1`, npm `11.20.0`.
- Focused request-counter witness command: `npx vitest run --project integration tests/integration/request-counter-signal.test.ts --reporter=verbose`. Result: 1 test file passed, 2 tests passed, duration 729ms. Both the factory-level independence/runtime-readonly/watch-delivery test and the public mint/pass adapter test passed. The intentional attempted readonly write emitted Vue's expected `target is readonly` warning; the counter value remained unchanged.
- Full configured suite command: `npm run test:run`. Result: 308 test files passed, 3 skipped (311 total); 3,750 tests passed, 8 skipped (3,758 total); 24.36s duration. This is the complete configured suite, not a subset.
- The two existing VM User Timing regressions passed in both `vmThreads` and `vmForks`. `npx vue-tsc -b`, `npx eslint .`, and `npm run build` all completed successfully. Production build emitted the repository's existing chunk-size and browser-externalization warnings, but succeeded.
- `npm ci` reported one low-severity vulnerability in the unchanged dependency tree. No dependency or lockfile change belongs to WU-02; this observation is recorded as baseline information and was not folded into this remediation unit.
- The first full run's detailed job log was retrieved and inspected, including the focused test output and full-suite summary. This supersedes the earlier log-download 404 encountered on the prior targeted-only run.
- PR #526 is 7 commits ahead of its original `main` base and 0 behind. The WU-02 checkbox remains unchecked because the unit is not merged. The PR remains open; final disposition awaits maintainer review/merge.



### 2026-12-05 — WU-02 merged and closed

- Final pre-merge state was rechecked: PR #526 was open, non-draft, mergeable, based on `main` SHA `69126c28bbb1922e9f5707d9d943c748b9fcdca0`, and pointed at `50c552f2395c7b4526daab140eedf2a5cce6540f`. The final PR-head workflow [47568793259](https://github.com/KodBena/LengYue/actions/runs/47568793259) completed successfully on that exact head. It included the focused request-counter test, full configured suite, both VM User Timing regressions, typecheck, lint, and production build.
- The full configured-suite evidence is detailed in the preceding entry: 308 test files passed, 3 skipped; 3,750 individual tests passed, 8 skipped; 24.36s. The user additionally reported a separate local `npm run test:run` with no regression and browser exercising of both pass and mint flows without observed regression. This is recorded as the maintainer's manual report, not as an independently captured browser artifact.
- Merged PR #526 using GitHub's normal `merge` method with expected PR head `50c552f2395c7b4526daab140eedf2a5cce6540f`. GitHub returned `merged: true`, merge commit `e53fa6ec8bce833ca5dbac27a510b35a84902c78`. The original eight PR commits remain in history; no squash, rebase, or force operation occurred.
- Updated the authoritative work order on `main`: `- [x] WU-02 complete`. That record update is commit `b445257e6c1f1c7c67c35b768600e1e6ffc8d461`.
- WU-02 is complete. The retained branch name is `refactor/frontend-WU-02-request-counter-signal`; PR #526 is closed/merged. The work-order checkbox was changed only after the successful merge.


### 2026-12-05 — WU-03 started: typed promise-modal lifecycle

- Created `refactor/frontend-WU-03-promise-modal-lifecycle` from the exact latest `main` head `d4770a1dc1a3b62db7e808b806dd38572739a95b`. Branch search found no pre-existing branch containing the exact `WU-03` token. No other branch was touched and no history was rewritten.
- Read the complete WU-03 mandate and exit criteria, root `AGENTS.md`, frontend authoring and test instructions, and the complete ADR-0000, ADR-0012, and ADR-0013 texts. Inspected the four in-scope component modals, both application-level dialog renderers, `useAppDialogs.ts`, the existing board guards, and the existing real-component integration suites.
- Baseline defect evidence:
  - The four component modals independently own `isOpen` plus a nullable resolver. Each `open()` overwrites that resolver when called while already pending, orphaning the first caller's promise. `ConfirmLoadModal.vue` additionally fails to clear its resolver after settlement, so the component's closed state does not match the resolver's lifetime.
  - `useAppDialogs.ts` similarly assigns every new request to one active slot. Its module comment explicitly assumes that no second request can arrive while one is pending; a second caller replaces the first resolver. The current public `Readonly<Ref<DialogRequest>>` also exposes the underlying mutable ref at runtime and puts resolver callbacks in the UI-facing request view.
  - Existing tests cover ordinary modal decisions and several end-to-end paths, but do not cover the shared lifecycle transitions, re-entry, repeated settlement, resolver clearing, or concurrent application-dialog requests.
- **(a) Type/typing discipline that forecloses the class.** The generalized defect is a promise-backed state machine whose state and resolver lifetime are represented by unrelated booleans/nullables, allowing the implementation to hold contradictory states and allowing re-entry to replace a continuation that still owns an unresolved promise. The component-level prevention is a generic `PromiseModalLifecycle<Input, Result>` with a closed/pending discriminated union; only the pending variant owns the typed resolver and input. Its `open(input)` returns `Promise<Result>`, rejects a re-entrant open with a typed pending error without mutating the current state, and `settle(result)` atomically transitions to closed (thereby clearing the resolver) before resolving exactly once. The application dialog is not the same contract: it serves multiple independent callers through one globally mounted surface. Its prevention is a separate typed FIFO queue whose active and queued entries each own their own discriminated request/resolver pair, with request identity carried into the renderer and checked at settlement. The public renderer view excludes resolver functions; stale or duplicate settlement cannot consume the next request.
- **(b) Operational lapse (executive/maintainer-owned).** There was no shared lifecycle owner or declared re-entry policy, and review treated the informal assumption of one outstanding request as if it were an enforced invariant. The existing integration tests exercised only serial happy paths, so the resolver-overwrite and resolver-retention cases remained representable and unwitnessed. In `useAppDialogs.ts`, the assumption was explicitly documented as acceptable rather than proven by ownership or enforced at the request boundary. The correction is a shared typed owner for the four identical component-local lifecycle contracts, a separately owned FIFO arbitration mechanism for app-wide dialogs, and real Vue integration tests that exercise the entire transition set and concurrent callers.
- **Contract distinctions retained by evidence:** modal result/input semantics remain distinct (board name → boolean; dirty-board decision → `LoadResult`; keybinding reset → boolean; hyperparameters → values or null). Their lifecycle is common, not their domain data or validation. The app-wide request queue is deliberately not forced through the single-pending modal factory: its FIFO contract exists specifically because it must preserve multiple independent callers rather than reject the second.
- **Verification tier:** lifecycle observability, component setup state, Teleport, watchers, and modal settlement are Vue behaviors; witnesses belong in `frontend/tests/integration/`, not a Vue-free Tier-1 test. Existing close-board, dirty-board, and app-dialog integration suites are the direct extension points. A dedicated real-component test will be added for `ResetAllKeybindingsModal.vue`, which currently has no specific public-behavior test.
- No source implementation has been authored before these two answers were recorded. The WU-03 checkbox remains unchecked.
- Next: add and directly test the typed lifecycle owner; migrate all four modal consumers without changing their public `open()` input/result signatures or presentation; replace the app-wide overwrite slot with typed FIFO arbitration and request-correlated settlement; update `frontend/FILES.md`; run the complete verification gate on the exact PR head.



### Full-suite finding — integration-test dialog ownership leak (2026-12-05)

- The first hosted full-suite run at `d2e5a4a88be0220d3fcbbf88e8a1dcef7ba250ee` exposed one SFC template parse error and a separate cross-suite app-dialog leak. The template syntax defect was corrected in the next append commit; the subsequent run at `1b0c0de2c9c3bdf185e72e3838c886cf28c3df68` confirms the parse error is gone (309 files / 3,759 tests passed), but two workspace-recovery assertions still fail because an older integration suite leaves an alert request active.
- Evidence: `frontend/tests/integration/MintCardModal-batch-mint.test.ts` had a failed-batch test whose `onTestFinished` cleanup called the old `settleConfirm(true)` signature. That is now an invalid call because settlement requires the exact branded `DialogRequestId`. The same suite's all-carded test asserted that an alert request existed but never settled it. With an overwrite slot, the later request happened to replace the first; under FIFO arbitration the active alert correctly remains ahead of later requests.
- **(a) Type/typing discipline that forecloses the class.** The generalized test defect is an asynchronous, module-scoped owner whose test creates pending work but does not discharge its ownership before teardown. Its test-only prevention is a dialog-session witness with an explicit postcondition: the shared request queue must be idle at every test boundary. The settlement API's branded `DialogRequestId` makes stale/unidentified settlement unrepresentable to the TypeScript checker; tests must obtain the active discriminated request and pass its own id. The suite teardown will assert the queue is empty, while tests that intentionally inspect a pending dialog must settle that exact request before returning.
- **(b) Operational lapse.** The earlier test fixture encoded cleanup against the old API and had no queue-idle teardown assertion. The full Vitest runner transpiles TypeScript without necessarily type-checking every test at execution, and the workflow's typecheck step was skipped after the full suite failed, so the stale signature had not yet been caught by that gate. The operational correction is to migrate the old cleanup call, explicitly settle the alert witness, and assert queue emptiness in each integration suite that owns the global dialog request state.
- This is a test-ownership defect, not grounds to weaken FIFO, fall back to request replacement, or add a production reset hook. Existing pending-dialog assertions remain; their cleanup will now be explicit and identity-correlated.



### 2026-12-05 — WU-03 implemented; hosted verification green

- Implemented `frontend/src/lib/promise-modal-lifecycle.ts` as a typed single-instance owner. The public state is a resolver-free `closed | pending` discriminated union; the private pending variant owns the typed resolver. Re-entry returns a rejected promise with `PromiseModalAlreadyPendingError` without mutating the active request. Settlement changes the state to closed before resolving exactly once, and duplicate settlement returns false.
- Migrated `ConfirmCloseBoardModal.vue`, `ConfirmLoadModal.vue`, `ResetAllKeybindingsModal.vue`, and `HyperparamPromptModal.vue` to that owner. Their existing typed domain results, validation and input parsing, remember behavior, keyboard focus handling, Teleport, templates, and scoped styles remain in their component owners. The four template/style suffixes were compared with the baseline and are unchanged.
- Replaced the application-wide single overwrite slot in `useAppDialogs.ts` with a separate typed FIFO arbitration owner. The active renderer model is immutable and contains no resolver. Its opaque branded `DialogRequestId` is carried by confirm/prompt renderer handlers and required by settlement. Queue advancement precedes resolver invocation; stale ids, wrong-kind settlement, and duplicate actions cannot consume a later request. Confirm, alert, and prompt outcomes remain unchanged.
- Added real Vue integration witnesses for the lifecycle helper, all four component modal APIs, ConfirmLoad remember reset and resolver clearing, both FIFO request orderings, and stale-id settlement. Added idle postconditions to integration suites owning the module-scoped app dialog queue.
- Two pre-existing test-ownership defects became visible once replacement semantics were removed: the mint-modal integration suite left an alert unresolved and its cleanup used the obsolete uncorrelated settlement signature; the workspace-recovery suite left a confirmation unresolved after merely asserting that it was visible. The test-specific reflex and evidence are recorded in the preceding chronology entry. Both suites now discharge their exact requests through the real dialog path, and the app-dialog test suite also asserts its queue is idle after each test.
- The first CI attempt also caught a missing closing quote in the AppPrompt Enter-key template handler. It was corrected before the final green run. Failed intermediate CI runs remain in chronology as evidence; they are not represented as passing.
- Updated `frontend/FILES.md` to document the common component lifecycle contract, the distinct FIFO app-dialog owner, and each component's typed lifecycle input/result.
- Exact code/test gate passed in [run 47572659012](https://github.com/KodBena/LengYue/actions/runs/47572659012) on `b79ca15ae91dfe78936a534031c46a64e1565cc5`. It completed both VM User Timing regression variants, the WU-02 request-counter signal contract, all configured Vitest tests (310 files passed, 3 skipped; 3,761 tests passed, 8 skipped), `vue-tsc -b`, `eslint .`, and the production build.
- The subsequent ownership-map documentation update is included in [run 47572799146](https://github.com/KodBena/LengYue/actions/runs/47572799146), which also completed successfully on `20fcf42a75aa54d1ddf6c832744df9140c91bfa2` with all the same workflow steps passing.
- PR #527 is open against `main`, 10 commits ahead and 0 behind at the time of this record. It has not been merged. WU-03 remains unchecked pending review and explicit merge authorization.



### 2026-12-05 — PR #527 marked ready for review; merge withheld

- Rechecked the final source/documentation head `9afa2ee21e02978f2bf0dbb4dd8368d9a0e3cf5a` against `main`: 11 commits ahead, 0 behind. The latest exact-head `frontend-static-ci` run [47572956037](https://github.com/KodBena/LengYue/actions/runs/47572956037) completed successfully, including all 310 passing test files, the three configured skips, all 3,761 passing tests, eight configured skips, both VM User Timing variants, the request-counter witness, Vue typecheck, ESLint, and production build.
- Updated PR #527's description to cite that exact-head evidence, then marked it ready for review. GitHub confirmed `draft: false`, `state: open`, `mergeable: true`, `merged: false`, base `main`, and the same source head.
- No merge was performed. The WU-03 work-order checkbox remains `[ ]` pending review and explicit merge authorization.



### 2026-12-05 — WU-03 merged and closed

- Before merge, rechecked PR #527: open, ready for review, mergeable, base `main` at `d4770a1dc1a3b62db7e808b806dd38572739a95b`, head `638a2a4466aedf7e0267e6a3d97cef2e3e0f954b), 12 commits ahead and 0 behind. No review comments or review threads were outstanding.
- The exact PR-head workflow [47573109046](https://github.com/KodBena/LengYue/actions/runs/47573109046) was completed successfully before merge. It passed the full configured suite (310 files passed, 3 skipped; 3,761 tests passed, 8 skipped), both VM User Timing modes, the request-counter witness, Vue typecheck, ESLint, and production build. The maintainer separately reported running `npm run test:run` locally with no regression.
- Merged PR #527 using GitHub's normal `merge` method with expected PR head `638a2a4466aedf7e0267e6a3d97cef2e3e0f954b`. GitHub returned `merged: true`, merge commit `e4399452353a9983f081190a78262562987591b2`. All 12 PR commits remain in history; no squash, rebase, force update, or unrelated branch operation occurred.
- GitHub confirmed PR #527 closed/merged at `2026-12-05T21:53:58Z`; `main` advanced to merge commit `e4399452353a9983f081190a78262562987591b2`.
- Updated the authoritative work order on `main`: `- [x] WU-03 complete`. This checkbox update is commit `58183c5214d54a012e941e6c9d75416c968eaa99`.
- WU-03 is complete. Its implementation branch `refactor/frontend-WU-03-promise-modal-lifecycle` and all commits are retained.



### 2026-12-05 — WU-04 implementation recorded: shared modal shell and typed presentation policy

- Source branch: `refactor/frontend-WU-04-modal-shell-policy`, created from main at `2e8ca19dd3d7537fb6c0e8dc3f58327a28db030c`. The branch name carries the exact required `WU-04` token. No unrelated branch was changed and no history was rewritten.
- The implementation is split into reviewable commits: the first establishes the shared shell and stack-aware keyboard owner; the second migrates the twelve dialog/wizard consumers; subsequent commits add the shell/scroll/placement witnesses, typed inactive/active stack position, and preserve the consumers' action-specific styles.
- **(a) Type/typing discipline that forecloses the stacked-keyboard defect class.** The generalized defect is independently registered modal instances all claiming the same global Escape/Tab event, despite only one being topmost. A module-level count can represent only “some modal is open”; it cannot identify which modal owns keyboard input. The composable now owns an ordered stack of unique instance tokens and returns a discriminated `ModalStackPosition` (`inactive` or `active { index }`) rather than a numeric sentinel. Only the last registered modal can consume Escape or Tab; the stack index also determines visual layering. When a child closes, focus returns to its opener inside the still-active parent. `anyModalOpen` remains the global-hotkey suppression projection of the same stack.
- **(b) Operational lapse (executive/maintainer-owned).** The former `useModalKeyboard` registered one independent window listener per modal and used an open counter only for global-hotkey suppression. No owner arbitrated keyboard delivery between stacked dialogs, and the integration witness exercised only one modal at a time. Nested dialogs are a real application behavior (for example, Mint can surface an app-wide alert while its own modal remains open). The correction is a single ordered ownership model and a real two-modal integration witness, not a local event.stopPropagation patch.
- Added `ModalShell.vue` and the closed `modal-shell-policy.ts` vocabulary. The shell owns backdrop, dialog role and accessible naming, header/body/footer ordering, dismiss routing, stack-aware focus/keyboard, viewport bounds, and the sole scroll region. Domain validation, result contracts, action semantics, action-button styling, and body content stay with each consumer. The footer slot is runtime-required so a shell cannot be mounted without an explicitly authored action region.
- Migrated all eleven actual modal SFCs and the separate setup wizard. The eleven consumers keep their WU-03 typed promise lifecycles or their existing app-wide FIFO/request identity; this work does not combine promise ownership with presentation.
- Standardized backdrop paint to transparent (commission row 748 prohibits diffuse tint at any opacity), surface tokens, title treatment, shell spacing, viewport width/height bounds, and one contained body scroll owner. The wizard keeps its documented multi-step presentation: step indicator after header and before the scroll region, navigation footer in normal flow.
- **Evidence-backed placement variants.** Most dialogs remain local because their actual mounts are in the App-root/modal branch or toolbar cluster without a transform-containing ancestor. HyperparamPrompt declares body placement because ForestDirectory mounts it deep inside the LYT leaf chain; the existing `HyperparamPromptModal-teleport.test.ts` witnesses the fixed-position containing-block defect. ConfirmCloseBoardModal also declares body placement because SidebarWidget is reused inside BoardRailPopoverTrigger's `.board-rail-popover`, whose inline `transform: translateX(...)` establishes a containing block. Its guard tests now query the actual body-teleported surface. These are placement contracts, not ad hoc CSS workarounds.
- **Typed presentation inventory:**
  | Consumer | Size / placement / presentation | Close policy and retained reason |
  |---|---|---|
  | AppConfirmDialog | standard / local / dialog | Footer cancel when confirm; primary-action-only for `alert()`; dynamic title or accessible message label |
  | AppPromptDialog | standard / local / dialog | Footer cancel/submit; input label remains request-derived |
  | ConfirmCloseBoardModal | standard / body / dialog | Footer cancel/confirm; body placement covers the translated rail-popover host |
  | ConfirmLoadModal | standard / local / dialog | Footer cancel/overwrite/open; remember flag stays local |
  | EngineMatchModal | standard / local / dialog | Header close plus caller-owned footer actions |
  | HyperparamPromptModal | standard / body / dialog | Footer cancel/run; body placement covers the witnessed ForestDirectory containing block |
  | LearnPathModal | standard / local / dialog | Header close plus footer actions; header close is disabled while exploration is in flight |
  | LoginModal | compact / local / dialog | Footer actions; compact width retained for the narrower auth form |
  | MintCardModal | standard / local / dialog | Header close plus footer actions; domain preparation slot stays local |
  | PlayEngineModal | standard / local / dialog | Header close plus footer actions |
  | ResetAllKeybindingsModal | standard / local / dialog | Footer cancel/confirm |
  | SetupWizardModal | wide / local / wizard | Header × plus navigation footer; distinct step-indicator placement and flow are the documented wizard contract |
- Scroll ownership decision: no document/body scroll lock is installed. The app is itself a viewport-locked shell (`#app` and `#main-area` already own `overflow: hidden`); each dialog is bounded to the viewport and its body owns contained vertical scrolling. The fixed footer remains a normal-flow sibling.
- Added shell structure/CSS/placement tests, redirected the existing wizard scroll-contract witness to ModalShell's CSS, added a two-modal keyboard/focus stack witness, and extended the LearnPath witness to cover the disabled header close during exploration.
- Verification status: this session has no mounted LengYue checkout, so no local test/typecheck/lint/build command has been run. The branch has not yet been validated by hosted CI. WU-04 remains unchecked; the work-order checkbox will remain `[ ]` until all §5 witnesses pass, the PR is reviewed and merged, and the final record is committed.
