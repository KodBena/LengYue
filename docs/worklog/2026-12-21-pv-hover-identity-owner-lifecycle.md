# Worklog — PV hover target identity and activation-owner lifecycle (#611)

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `fix/611-pv-hover-identity-and-owner-lifecycle`
- **Base branch / starting revision:** `main` at `aeffb51524415603fcaa9bb445b82effc2b26a8b` (the exact revision inspected by the investigators).
- **Current implementation revision:** `aeffb51524415603fcaa9bb445b82effc2b26a8b` (no implementation changes yet; the branch currently points at the base).
- **Issue:** [#611 — PV preview remains visible after its activation region is left](https://github.com/KodBena/LengYue/issues/611).
- **Investigation records:** [first concordance](https://github.com/KodBena/LengYue/issues/611#issuecomment-7893899750); [post-concordance addendum](https://github.com/KodBena/LengYue/issues/611#issuecomment-7900345911).
- **Scope:** implement the investigators' settled contract in the frontend only. The defect-class investigation and its ADR-0000 disposition are accepted as discharged; this work does not repeat or revise them.
- **Implementation contract:** suggestion hover is held by stable target identity scoped to its exact board-analysis context, node, and board coordinates. A single composable-owned resolver determines current membership and current packet position. Packet position remains private to that resolver. Every hover/PV consumer uses the same resolution. Missing targets synchronously run full teardown, including retained PV state and manual-preview resumption; child unmount emits the inactive state so the parent-owned suppression mirror cannot remain set.
- **Preserve:** instant-mode PV refresh when the same target remains present; packet-local indices must not escape the resolver; do not add generation tokens absent falsifying evidence; retain pointer-event gating; don't change proxy/backend.
- **Required regression witnesses:** normal leave; removal without a leave event; reorder without target aliasing; a post-leave packet after animation-frame delivery cannot resurrect the preview; manual Shift-preview exit leaves no resumed scheduled action; entering a different suggestion after teardown works; child unmount clears the parent mirror.
- **Verification constraints:** GitHub connector is the only repository write/read path available in this execution. The container has no working network route to GitHub. Frontend package engine requires Node `^26.0.0`, while the available Node is `v22.16.0`; no local frontend dependency installation or local build/test is claimed. The repository's hosted `.github/workflows/frontend-static-ci.yml` is the authoritative verification path (per `frontend/tests/CLAUDE.md`).
- **PR:** not opened yet.

## Chronological

### 2026-12-21 — implementation session opened

- Read issue #611, the first concordance, the post-concordance addendum, and the linked follow-up issue context (#557 and #639–#642).
- Confirmed `main` is at `aeffb51524415603fcaa9bb445b82effc2b26a8b`, matching the investigators' source revision; created this feature branch from that exact commit.
- Read the umbrella contributor instructions, frontend contributor instructions, frontend test-authoring instructions, README/handoff/ADR synopsis, and the applicable ADR-0000 / ADR-0012 material. Also checked frontend-directed dispatch records relevant to the analysis path; the retrieved proxy and backend status dispatches are already shipped/acknowledged, with no cross-project change in this scope.
- Type-level direction: reuse the existing `ReadyBoardAnalysisViewContext` as the complete analysis-view identity rather than inventing a parallel hand-maintained key. The target will carry that exact context object, `NodeId`, and coordinates; resolution will require the current context object and node to match before resolving the target against current suggestions.
- No implementation or tests have been authored at this checkpoint.

## Next steps

1. Re-read the complete current `MoveSuggestions.vue`, `use-move-suggestions.ts`, `BoardWidget.vue`, and their directly relevant composables.
2. Implement the typed target and single current-packet resolver; migrate all PV and presentation consumers away from packet-local `moveIndex`.
3. Make target disappearance trigger the existing full leave path synchronously and emit `pv-preview-active: false` on component unmount.
4. Add targeted integration regressions for the obligations above, then inspect the full diff and update this worklog.
5. Push by fast-forward ref update only, open a PR, and report hosted CI status without claiming unrun local checks.
