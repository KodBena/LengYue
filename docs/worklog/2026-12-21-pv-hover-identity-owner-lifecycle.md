# Worklog — PV hover target identity and activation-owner lifecycle (#611)

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `fix/611-pv-hover-identity-and-owner-lifecycle`
- **Base branch / starting revision:** `main` at `aeffb51524415603fcaa9bb445b82effc2b26a8b` (the exact revision inspected by the investigators).
- **Branch head at review-ready checkpoint:** `635711555ada4eec5d3c27fd0961a5d79d710b0e` (the commit after the last source/test change is documentation-only).
- **Last code-change commit:** `aab2a67e7c810f61c9a60f47a2bc87deb084301f` (preview-panel consumer contract clarification).
- **Issue:** [#611 — PV preview remains visible after its activation region is left](https://github.com/KodBena/LengYue/issues/611).
- **Investigation records:** [first concordance](https://github.com/KodBena/LengYue/issues/611#issuecomment-7893899750); [post-concordance addendum](https://github.com/KodBena/LengYue/issues/611#issuecomment-7900345911).
- **Scope:** implement the investigators' settled contract in the frontend only. The defect-class investigation and its ADR-0000 disposition are accepted as discharged; this work does not repeat or revise them.
- **Implementation contract:** suggestion hover is held by stable target identity scoped to its exact board-analysis context, node, and board coordinates. A single composable-owned resolver determines current membership and current packet position. Packet position remains private to that resolver. Every hover/PV consumer uses the same resolution. Missing targets synchronously run full teardown, including retained PV state and manual-preview resumption; child unmount emits the inactive state so the parent-owned suppression mirror cannot remain set.
- **Preserve:** instant-mode PV refresh when the same target remains present; packet-local indices must not escape the resolver; do not add generation tokens absent falsifying evidence; retain pointer-event gating; don't change proxy/backend.
- **Required regression witnesses:** normal leave; removal without a leave event; reorder without target aliasing; a post-leave packet after animation-frame delivery cannot resurrect the preview; manual Shift-preview exit leaves no resumed scheduled action; entering a different suggestion after teardown works; child unmount clears the parent mirror.
- **Verification constraints:** GitHub connector is the only repository write/read path available in this execution. The container has no working network route to GitHub. Frontend package engine requires Node `^26.0.0`, while the available Node is `v22.16.0`; no local frontend dependency installation or local build/test is claimed. The repository's hosted `.github/workflows/frontend-static-ci.yml` is the authoritative verification path (per `frontend/tests/CLAUDE.md`).
- **PR:** [#643 — Fix PV hover identity and lifecycle teardown](https://github.com/KodBena/LengYue/pull/643), ready for review, targeting `main`; GitHub reports it mergeable.
- **Hosted CI:** [frontend-static-ci run #477](https://github.com/KodBena/LengYue/actions/runs/50722180644), run ID `50722180644`, completed successfully on code-bearing head `aab2a67e7c810f61c9a60f47a2bc87deb084301f`. The current head above adds only this worklog checkpoint.

## Chronological

### 2026-12-21 — implementation session opened

- Read issue #611, the first concordance, the post-concordance addendum, and the linked follow-up issue context (#557 and #639–#642).
- Confirmed `main` is at `aeffb51524415603fcaa9bb445b82effc2b26a8b`, matching the investigators' source revision; created this feature branch from that exact commit.
- Read the umbrella contributor instructions, frontend contributor instructions, frontend test-authoring instructions, README/handoff/ADR synopsis, and the applicable ADR-0000 / ADR-0012 material. Also checked frontend-directed dispatch records relevant to the analysis path; the retrieved proxy and backend status dispatches are already shipped/acknowledged, with no cross-project change in this scope.
- Type-level direction: reuse the existing `ReadyBoardAnalysisViewContext` as the complete analysis-view identity rather than inventing a parallel hand-maintained key. The target will carry that exact context object, `NodeId`, and coordinates; resolution will require the current context object and node to match before resolving the target against current suggestions.
- No implementation or tests have been authored at this checkpoint.

## Current status / next steps

- [x] Read the investigation concordances and applicable ADRs; defect-class analysis remains accepted as discharged.
- [x] Implement the typed target resolver and migrate every `useMoveSuggestions` caller.
- [x] Add targeted SFC integration regressions for identity, removal, leave/rAF, manual-preview scheduling, recovery, and owner teardown.
- [x] Inspect the full PR diff and open draft PR #643 against the exact investigator base.
- [x] Hosted frontend static CI run #477 completed successfully: 348 test files passed / 3 skipped; 4,247 tests passed / 8 skipped; new PV-hover suite 6/6 passed; both VM User Timing pool checks, request-counter contract, typecheck, lint, and production build passed.
- [x] Mark PR #643 ready for review after the successful hosted checks; GitHub reports it mergeable.
- [ ] Address any subsequent reviewer findings before merge.

### 2026-12-21 — implementation and regression coverage

- Added `SuggestionTarget`, carrying the exact `ReadyBoardAnalysisViewContext` object, branded `NodeId`, and board coordinates. The board identity is checked against the context at the composable boundary; unavailable or mismatched contexts refuse to produce suggestions.
- Reworked `useMoveSuggestions` so its indexed projection is private. The single resolver returns the target's current suggestion and private current-packet position together. Public PV construction now accepts only `SuggestionTarget`; no consumer receives or retains `moveIndex`.
- Migrated all call sites: `MoveSuggestions.vue`, `BoardVariationsOverlay.vue`, `PreviewBoardPanel.vue`, and the board-context integration test. The preview panel now mints a validated target before building the best-move PV.
- `MoveSuggestions.vue` stores the target in a `shallowRef` so the exact context reference is preserved. Its synchronous resolution watcher tears down on target loss or node/context change. Teardown exits manual mode before `stopPv` clears the resumed scheduler. The child emits `pv-preview-active: false` from `onBeforeUnmount`, discharging the parent-mirror lifecycle.
- Added SFC integration regressions for packet reorder without aliasing, node/context invalidation, removal without `mouseleave`, normal leave followed by a later packet, manual-preview exit plus timer cancellation and fresh-target recovery, and parent mirror cleanup on child unmount.
- Updated the BoardWidget and preview-panel comments to reflect the new target identity and owner-lifecycle contract.
- **No local executable checks are claimed.** The environment lacks a local repository checkout/dependency install, and the available Node v22.16.0 does not satisfy the frontend's declared Node `^26.0.0` engine. The draft PR's hosted frontend static CI is the verification gate; report its exact result before treating the work as validated.
- Commit sequence on this branch:
  - `2d407489463302e29399ca4ae3bc42d520b40325` — initial worklog / branch start.
  - `b5ddd73a6a0c9001895b4a6e54f0cfbe6d8fe4dd` — typed target resolver and all production/test caller migrations.
  - `eb30ea1033935d127d66435576229721efe25fc6` — primary SFC regression suite.
  - `fea13639802423d3758bf5fe6da547fc97061f80` — node/context invalidation witness and lifecycle/ownership comment updates.
  - `aab2a67e7c810f61c9a60f47a2bc87deb084301f` — preview-panel contract comment and checkpoint worklog; draft PR #643 opened from this head.

### 2026-12-21 — hosted verification and review handoff

- Hosted workflow run `50722180644` (`.github/workflows/frontend-static-ci.yml`) completed with conclusion `success` on code-bearing commit `aab2a67e7c810f61c9a60f47a2bc87deb084301f`.
- Full configured Vitest: **348 files passed, 3 skipped; 4,247 tests passed, 8 skipped**. The new `MoveSuggestions-pv-hover-strand.test.ts` passed all 6 tests; the existing `useMoveDeltaAnnotation.test.ts` passed all 11.
- VM User Timing checks (`vmThreads` and `vmForks`), request-counter signal contract, `vue-tsc -b`, `eslint .`, and `npm run build` all passed. Production build emitted the configured large-chunk advisory (>500 kB); it did not fail the build.
- The PR head advanced from `aab2a67e7c810f61c9a60f47a2bc87deb084301f` to `635711555ada4eec5d3c27fd0961a5d79d710b0e` with a documentation-only worklog checkpoint. No production or test source changed after the SHA tested by run #477.
- PR #643 was marked ready for review; GitHub reports `mergeable: true`. It remains unmerged pending review.


### 2026-12-21 — reviewer remediation verified

- Reviewer verdicts converged on a concrete lifecycle defect: `MoveSuggestions` previously cleared only the parent activation mirror on unmount, while the composables' later `onUnmounted` hooks could clear the scheduler and then resume paused manual-preview deadlines. A cycling window action could perpetually reschedule after component destruction.
- **Type-level contract:** added `DisposedPvAnimation` to `PvPlaybackState`, exposed terminal `dispose()` on `PvAnimationController`, and added terminal `dispose()` to `PvAnimationScheduler`. Once disposed, the playback state has no manual snapshot, the controller refuses later start/stop/manual commands, and the scheduler refuses schedule/resume.
- **Operational lapse:** the initial unmount regression asserted the parent-owned boolean only. It did not destroy the component while manual preview held paused actions, so the hook-order failure was unobserved.
- `MoveSuggestions.vue` now calls the terminal disposal from `onBeforeUnmount`, before composable `onUnmounted` hooks, detaches manual-navigation listeners, clears the retained hover target and hint, and publishes inactive.
- Regression witnesses added:
  - SFC unmount while Shift/manual preview is active in window mode with `cycle: true`, followed by 5 seconds of fake time; no timers remain or reappear.
  - Controller disposal while cycling deadlines are paused; subsequent `endManualPreview`, `startPv`, and `beginManualPreview` cannot revive state or schedule callbacks.
  - Dedicated middle-click PV paste coverage through the stable target.
- Also documented why `hoverResolution`'s fresh discriminated-union values require the `previewActive` transition latch.
- Hosted [frontend-static-ci run #480](https://github.com/KodBena/LengYue/actions/runs/50730255869) completed successfully on code-bearing commit `8658229746a00afda7628c636819cbf9cfc3344c`: **348 test files passed / 3 skipped; 4,250 tests passed / 8 skipped**. The PV-hover SFC suite passed 8/8; the manual-animation suite passed 6/6; VM User Timing (both pools), request-counter contract, typecheck, lint, and production build all passed.
- The inline review finding was answered and its GitHub review thread resolved. PR #643 remains open, ready for review, mergeable, and unmerged.
- The #639 three-way packet/leave/scheduler interleaving obligation remains parked at #639; this PR does not claim to discharge it.
- Restored the existing compact-visit formatter rationale in `use-move-suggestions.ts`; the formatter implementation and behaviour are unchanged.


### 2026-12-21 — current-head verification and reviewer disposition

- Hosted [frontend-static-ci run #481](https://github.com/KodBena/LengYue/actions/runs/50730511617) completed successfully against source/comment head `e343f47b868e3d10a8c0702e2fddee340f4ae1d6`.
- Full configured Vitest: **348 files passed, 3 skipped; 4,250 tests passed, 8 skipped**. The PV-hover SFC suite passed **8/8**; the manual-animation suite passed **6/6**.
- Both VM User Timing pool checks, request-counter contract, typecheck, ESLint, and production build passed on run #481.
- The compact-visit formatter rationale was restored without changing executable behaviour. The current-head CI run #481 validates this final source tree, including the comment restoration.
- Both reviewer verdicts have been answered. The inline lifecycle finding (review comment `4996875109`) received a detailed reply and its review thread is resolved. The comprehensive review's top-level verdict also received a follow-up with the implementation, tests, and current-head CI evidence.
- PR #643 remains open, ready for review, mergeable, and unmerged. The branch is append-only; no force update or history rewrite was used.
- Outstanding scope boundary: the #639 interleaving witness remains parked on #639, as instructed by the concordance. This PR does not claim to discharge it.
