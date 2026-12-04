# Backlog: layer edges and DI seams (2026-12-04)

Status: backlog / triage. Not a mandate. Captures findings from a
rudimentary layer dependency diagram of `frontend/src` (tests excluded)
and a re-read of open PR #459, so later work does not conflate three
different shapes of “structure.”

Related artifact (branch only, not yet on `main`):
`feat/frontend-dependency-diagram` → `frontend/docs/architecture/dependency-layers.md`
(`npm run deps:diagram`).

---

## 1. What the diagram reported

At folder collapse, the diagram showed **four** edges from
`src/composables/` into `src/components/`:

| From | Into | Kind on inspection |
|------|------|--------------------|
| `composables/board/useCloseBoardGuard.ts` | `components/modals/ConfirmCloseBoardModal.vue` | **Value import** for `InstanceType<typeof …>` on a caller-supplied ref |
| `composables/board/useDirtyBoardGuard.ts` | `components/modals/ConfirmLoadModal.vue` | Same |
| `composables/analysis/useAnalysisContext.ts` | `components/charts/DistributionChart.vue` | **`import type` only** (`DistributionSeries`) |
| `composables/analysis/useEChartsForestRender.ts` | `components/charts/card-tree-echarts.ts` | **`import type` only** (`EChartsTreeNode`) |

The crude edge counter does not distinguish type-only imports from
runtime imports. After that split, the picture is not “composables
depend on components as a layer” in four places; it is two deliberate
modal-ref typings and two chart types that live under `components/`.

---

## 2. Verdict on those edges (what belongs on a backlog)

### 2.1 Guard → modal (keep as mild smell, not a crisis)

`useCloseBoardGuard` / `useDirtyBoardGuard` own **policy** (when to
confirm, what counts as dirty / non-trivial). The template owns the
**modal mount**. The composable takes a ref to the mounted instance and
types that ref as `InstanceType<typeof ConcreteModal>`.

That is documented in-file and matches ADR-0002 “throw on contract
break” rather than silently no-op. It is still a **presentation type
in the policy module**: changing the modal’s public instance API is a
composable change, and the dependency arrow still points
composable → component.

**Remediation (small, optional):** introduce a narrow confirm-dialog
port (e.g. `{ open(payload): Promise<'confirm' \| 'cancel' \| …> }`)
defined next to the guards or under `lib/`, implement it in the modal
(or a thin wrapper), and type the ref against the port. Policy stops
importing SFCs; the diagram edge disappears. Priority: low unless a
second confirm surface appears or modal instance APIs start drifting.

**Not** the same problem as “logic imports a modal and mounts it.” The
mount stays in the template.

### 2.2 Analysis → chart types (folder placement, not layer inversion)

Both analysis edges are **type-only**. Runtime chart/ECharts work does
not pull Vue SFCs through those imports. The oddity is that
`DistributionSeries` and `EChartsTreeNode` live under
`components/charts/` while consumers are composables.

**Remediation (optional hygiene):** move pure chart **types** (and any
pure tree→ECharts mappers that are not SFCs) to something like
`src/types/charts.ts` or `src/lib/charts/`, leave SFCs under
`components/charts/`. Priority: low; do it when touching those modules
anyway so type-only edges stop looking like layer violations in crude
diagrams.

### 2.3 What was deliberately *not* elevated

- No claim that these four edges block test isolation, vitest Doctor
  pool experiments, or environment-cost work. A separate failure mode
  (`performance.mark` missing under `vmThreads` / `vmForks` on the
  DebugMenu popover-stress path) is environment/API surface, not layer
  direction.
- No mandate to “invert everything composable→component” as a program.
  After the type/runtime split, the residual is two mild ports and two
  type homes.

---

## 3. Open PR #459 — scope and disposition

**PR:** [#459](https://github.com/KodBena/LengYue/pull/459) —
*frontend: extract Go-specific seams behind ports (dependency-injection
hygiene)*  
**Base (as of this note):** `next` ← `frontend/di-seams-domain-boundaries`  
**State at original triage:** open; aged relative to current `main`. **Status update (2026-12-04):** closed, unmerged.

### 3.1 What it actually is

Behavioral extraction of **Go-specific** policy from more generic
shells, offered upstream after a fork validated that about half of
fork entanglement was behavioral rather than type-parameter work:

- Injectable filter on library import
- Named slots / extracted Go field components on mint and card metadata
- `DeltaApplier` port in `engine/navigator.ts`
- `ReviewDomainAdapter` for review load/move/path/score
- Keybinding catalog split generic vs Go (data reorganization)

That is **domain-boundary / seam** work: “generic shell must not own
Go policy.” It is real structure work for a real class of
mis-structuring (domain policy inlined in shared UI/engine paths).

### 3.2 What it is not

- It is **not** a remediation of the composable → component edges above.
  Its file list does not clear the guard/modal or chart-type imports.
- It is **not** a fix for vitest environment / pool interaction cost.
- Landing or closing it neither creates nor removes the four diagram
  edges.

Treat #459 as **historical evidence of the intended DI style** for
domain splits, not as the backlog item for layer-arrow cleanup.

### 3.3 Disposition (recommendation)

Do **not** trash the PR as a failed idea. The diagnosis (Go policy
inlined in generic paths) and the seam pattern (defaulted factory
parameter, named slot, small port interface) remain valid hygiene even
if a second domain never lands in this repo.

Do **re-triage age and merge cost** separately:

1. If the branch still applies cleanly to current `next`/`main` and the
   seams are still desired as pure hygiene — review and land (or
   re-land as smaller PRs per seam).
2. If the branch is hopelessly stale or the fork-driven motivation is
   abandoned — **close with a short comment** pointing here: closed for
   maintenance cost / lack of upstream adopter for generics, **not**
   because port-at-domain-boundary was wrong. Optionally cherry-pick any
   single seam that still pays for itself in this repo alone (e.g.
   navigator `DeltaApplier` if undo/redo tests benefit).

Either outcome should state explicitly that domain-seam work and
layer-edge work are different backlogs.

---

## 4. Suggested backlog tickets (when someone picks this up)

| ID | Item | Priority |
|----|------|----------|
| L1 | Optional confirm-dialog port for close/dirty guards (drop SFC `InstanceType` imports) | Low |
| L2 | Move pure chart types/helpers out of `components/charts/` if touched | Low / drive-by |
| D1 | Re-triage PR #459: merge, split, or close-with-rationale | **Complete — keep closed/unmerged; no re-land planned without a concrete adopter** |
| — | Do **not** block env-cost / Doctor work on L1–L2 or D1 | — |

---

## 5. Non-goals of this note

- Not an ADR.
- Not a rebuke of existing guard design (the ref-at-caller contract is
  intentional).
- Not a request to expand the dependency diagram into CI before the
  generator lives on `main`.


---

## 6. Implementation disposition — 2026-12-04

**L1 and L2 implemented** on branch
`refactor/frontend-layer-ports-2026-12-04`. This closes the four
specific composables-to-components edges identified in §1 without
introducing a general inversion rule.

### L1 — confirmation ports

- Added `src/lib/ports/board-confirmation.ts` with
  `CloseBoardConfirmationPort` and `LoadBoardConfirmationPort`;
  `LoadBoardConfirmationResult` owns the shared decision shape.
- Both guards now consume only those structural capabilities through a
  read-only `value` slot. The policy composables no longer import modal
  SFCs or Vue's `Ref` type. They cannot replace the caller-owned modal
  instance through that parameter.
- `App.vue` and `SidebarWidget.vue` retain their existing template
  refs and modal mounts. The component public type name
  `ConfirmLoadModal.LoadResult` remains available as an alias to the
  port result type.
- The fail-loud null-ref checks, error messages, prompt order, async
  resolution, and close/load policy logic are unchanged.

### L2 — chart type homes

- Added `src/types/charts.ts` for `DistributionSeries`,
  `NodePayload`, and `EChartsTreeNode`. Its only dependencies are the
  relevant branded IDs from `types/ids.ts`.
- Analysis composables import those types from the shared type module,
  not from component/adapter files.
- `DistributionChart.vue` retains its existing exported
  `DistributionSeries` type alias, and `card-tree-echarts.ts` retains
  type re-exports for `EChartsTreeNode` and `NodePayload`, preserving
  the prior type-facing module surfaces.
- ECharts conversion, tooltips, chart lifecycle, rendering, and runtime
  imports remain where they were; no runtime algorithm was moved.

### Verification and remaining disposition

- Source-level diff review confirms the four identified imports are
  removed or re-homed as intended. No runtime behavior change is intended.
- Strict frontend build and the focused guard integration tests have
  not yet been run by this session; those remain the acceptance gates.
- The available Chromium sample is a limited navigation/component-render
  baseline, not a loaded streaming-analysis baseline; see the linked
  execution worklog for exact evidence and limitations. These changes
  are type-only/contract-only and do not touch the measured hot paths.
- PR #459 is **not** included, changed, or re-triaged by this work.


---

## 7. D1 re-triage — 2026-12-04

**Decision: leave PR #459 closed and unmerged. Do not reopen, merge,
rebase, or cherry-pick its six-commit branch as a unit.** The branch and
PR were left unchanged during this review.

### Current repository state

- PR #459 was created on 2026-07-20, targets `next`, and is now
  closed/unmerged (closed 2026-12-04). It contains six commits and
  changes 13 files (+772 / −432).
- Its base was `next` at
  `95e85b0d47a38642c7bde8383540ce5fcf06c4c6`. The `next` branch no
  longer exists. Current `main` is
  `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`; relative to the PR
  head, the comparison is diverged with six PR-side commits and 1,027
  main-side commits since the common base.
- The PR branch still exists at
  `0b4a9dce613198b7599d5d38d5cb21ecd391248a`, but several affected
  files have subsequently evolved substantially on `main`. A fresh
  integration would require current-base rework, not a routine merge.
- The PR has no submitted reviews, inline review threads, or conversation
  comments. Its body records a source-level line-by-line comparison, but
  also says the frontend dependencies were absent and neither
  `vue-tsc` nor Vitest was run. No test files were changed in the PR.

### Seam-by-seam assessment

1. **`useLibraryImport(extensionFilter)`: do not re-land as a domain port.**
   The predicate only controls which filenames enter the pipeline.
   `useLibraryImport` still constructs `LibraryImportInput` and sends
   it to the same `libraryService.importGames` / `POST
   /library/games/import` SGF endpoint. A generic import boundary would
   need a typed parser/translator and a corresponding service contract;
   a replaceable filename predicate alone is an incomplete boundary.
2. **`KomiCalibrationControls` and `GoCardMetadataFields`: no
   independent DI value established.** These are presentational
   extractions behind named slots. In particular,
   `GoCardMetadataFields` still consumes Go-domain `ReviewCard` and
   `CardMetadataPatch`; moving the fields does not make
   `CardMetadataPanel` a domain-neutral typed shell. The calibration
   policy and mint workflow also remain in `MintCardModal`. A future
   concrete second domain may justify this separation, but the current
   app has no alternate implementation.
3. **`DeltaApplier`: generic-looking port, concrete navigation
   contract.** Although the interface has `TState` and `TDelta`
   parameters, `navigateTo` still accepts `BoardState` and
   `NodeId`, fixes the applier to
   `DeltaApplier<BoardState, NodeDelta>`, and the interface receives
   the Go/game-tree `GameNode`. This is a strategy seam within the
   existing Go board-state contract, not yet a domain-generic navigator.
4. **`ReviewDomainAdapter`: injection point without a generic host.**
   The interface is parameterised, but `useReviewSession` instantiates
   it as `ReviewDomainAdapter<BoardState, GoMoveInput>`; its orchestration,
   store mutations, card/result vocabulary, and analysis path remain
   concrete. The PR's own header explicitly defers genericising the
   composable. The type parameters therefore do not yet establish a
   second domain's legal state space. Existing tests cover the default
   Go path, but the PR adds no test that supplies an alternative adapter
   or demonstrates that the advertised boundary is substitutable.
5. **Keybinding catalog split: low-risk data motion, no present consumer.**
   The generic dispatch/validation substrate already lives in
   `src/lib/keybindings.ts`; the composable catalog is the current
   app's concrete action catalog. Splitting its entries into two arrays
   changes organization, not behavior or a consumer-facing boundary.
   The persisted action-id contract also requires exact preservation.
   Without a second catalog consumer, the split does not repay its
   maintenance cost.

### Disposition

The PR's architectural direction is not rejected: Go policy should not
be embedded in a genuinely reusable shell. But the current proposal is
a partly extracted, partly genericised intermediate state, with no
second domain adopter and no executable verification at the time it was
proposed. Given the vanished base branch and 1,027-commit divergence,
there is no sound reason to pay the whole-branch integration cost now.

**Keep #459 closed.** Revisit only when there is a concrete second-domain
consumer or a separately identified single-repository benefit. At that
point, author a fresh, narrowly-scoped change against current `main`,
begin with the complete typed boundary (including the host's type
parameters, not just a generic adapter interface), and test both the
default Go implementation and a structurally different test adapter.
Do not treat the current six-commit branch as a merge candidate.

This completes D1. It is separate from L1/L2: those four folder edges
have now been corrected, and their local validation was subsequently
reported by the maintainer as apparently successful.


---

## 8. Correction to D1 adopter evidence — 2026-12-04

This addendum supersedes the statements in §7 (and earlier worklog entries) that no second-domain adopter existed or that no second consumer had validated these seams.

That premise was incorrect. PR #459's own description identifies a downstream generalized-knowledge-domain SPA as the first adopter and records that its implementers validated the extractions before they were offered upstream. ADR-0003's Revisit-when #1 also records the generic flashcard fork as a real second-domain consumer. The downstream adopter is not an inference from the shape of the code; it is documented adoption evidence.

Accordingly, **the absence of a second consumer is withdrawn as a rationale** for the earlier D1 disposition. The seam-by-seam comments in §7 remain a review of the particular July 2026 patch as it stood at that time; they must not be read as disproving the downstream adoption or as establishing that domain-boundary work has no consumer.

PR #459 nevertheless remains closed and unmerged. That decision is about the staleness and incompleteness of that exact patch as an integration candidate: it targeted the now-vanished `next` base, current source contracts had materially evolved, and a fresh implementation against current `main` was the sound path. The six current domain ports were implemented afresh in PR #523, preserving present Go behavior and adding non-game contract witnesses, and PR #523 was merged to `main` at `c21aff7ea527e8949d820594702c35af3e9a77b0`.

This correction does not change the L1/L2 disposition in §6. The confirmation-port and shared-chart-type work in this branch remains independent and is being integrated with the current `main` history. The correct conclusion is: the adopter exists; the old PR remains unsuitable for direct integration; the current port work is retained.


---

## 9. Integration complete — 2026-12-04

- L1/L2 are merged to `main` through PR #522. The six current domain-port extractions are merged through PR #523. Both PRs are closed/merged; PR #459 remains closed/unmerged as a stale integration patch, not for lack of a downstream adopter.
- The layer-ports branch was integrated with a two-parent merge commit `e24629482319b65eba645690003b3835649b307b` (first parent: original branch head `06165edda8e8b233aca25e9cb2b253ed8e592729`; second parent: then-current `main` `c21aff7ea527e8949d820594702c35af3e9a77b0`). PR #522 was then merged with a merge commit `0e3587dff2d5c29b4c59d43ef16624b92840ea00`.
- Current `main` at this entry is `0e3587dff2d5c29b4c59d43ef16624b92840ea00`. The layer-ports feature branch is an ancestor of `main`; comparison reports 0 commits ahead and 1 behind (the final PR merge commit). Its implementation history remains reachable in full.
- Static PR workflow #113 passed on integrated branch head `e24629482319b65eba645690003b3835649b307b`: `vue-tsc -b`, ESLint, production build, and the `vmThreads` / `vmForks` User Timing checks.
- The PR description records the maintainer's earlier local-validation report. Exact local command output and pass counts were not supplied in this session; no additional test count or independent local Vitest execution is claimed.
- The overlapping file catalogue and type barrel retain both branches' declarations: shared card metadata and chart contracts are exported, `types/charts.ts` is indexed under `types/`, and `lib/ports/board-confirmation.ts` is indexed under `lib/`.
- The append-only adopter correction in §8 stands: the downstream generalized-knowledge-domain SPA is a documented second consumer. The "no second consumer" premise is withdrawn.
