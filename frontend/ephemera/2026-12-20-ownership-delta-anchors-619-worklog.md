# Ownership-delta palette and opacity policy — resumable worklog (#619)

## Resume here

- **Repository:** `KodBena/LengYue`.
- **Branch:** `fix/619-ownership-delta-anchors-and-opacity-gain`.
- **Base:** `main` at `989daa2450c9d5f6aea509eba723ca19ee8c99f9`.
- **Latest code-bearing HEAD:** `cafac0fc1fc2ff255365cced2875bfe5efdc6ce3`; this checkpoint adds the worklog and a whitespace-only cleanup in append-only commits.
- **PR:** [#625 — centralize ownership delta ramp and opacity gain](https://github.com/KodBena/LengYue/pull/625), open, mergeable, unmerged; base `main`. Do not merge without maintainer review/authorization.
- **Issue:** [#619](https://github.com/KodBena/LengYue/issues/619), open pending PR review/merge. Generalized-class/survey record: [issue comment #7877190301](https://github.com/KodBena/LengYue/issues/619#issuecomment-7877190301).
- **Scope:** name and type the delta palette anchors; give the shared nonlinear ownership-opacity transfer the canonical tunable gain requested in the issue follow-up; preserve existing rendering by default.
- **Preserved invariants:** negative delta remains cyan `#32cbe8`, zero/positive remains magenta `#e65bc5`; sign selection/interpolation semantics unchanged; delta ceiling remains exactly `1.0`; default gain remains `5`; absolute ownership retains its configured ceiling.
- **Contracts:** `OwnershipDeltaColor` is the union of the two named literal anchors; `OwnershipOpacityPolicy` requires `gain`; `OwnershipDeltaOpacityPolicy` carries the gain but constrains `ceiling: 1`. Gain default/range live in `frontend/src/types/analysis.ts`; the persisted field is in `frontend/src/store/schema.ts`; knob ID is `display.ownership-signal-opacity-gain`.
- **Schema:** version 85. Migration 84 → 85 validates/backfills the gain and seeds a missing registry declaration; shipped migration 82 → 83 moved unchanged into `archived-migrations.ts`, preserving the two-step active migration window.
- **Verification:** hosted [frontend-static-ci #50557146519](https://github.com/KodBena/LengYue/actions/runs/50557146519) passed on implementation HEAD `cafac0fc1fc2ff255365cced2875bfe5efdc6ce3`: VM User Timing checks 3/3 each, request-counter contract 2/2, full configured Vitest **346 files passed / 3 skipped; 4,206 tests passed / 8 skipped**, typecheck, ESLint, and production build. No local execution is claimed; this runtime had no checkout or repository shell.
- **Outstanding:** maintainer PR review/merge; leave #619 open until merge. The `./autoharn led` work-status ledger could not be invoked through the connected tool surface, so no ledger mutation is claimed. No local working tree exists in this execution; dirty/clean state cannot be asserted.
- **Resume:** inspect PR #625 and current CI head; read this log and #619 comment; review maintainer feedback; do not merge without authorization. On any source change, rerun `frontend-static-ci` and append a chronological entry.

## ADR-0000 defect-class disposition

**(a) Generalized class.** A semantic display-policy fact has multiple independently authored representations across implementation, tests, and feature documentation, while its consumer signature is too broad (for example, `string`) or its transfer policy leaves a parameter as an inline literal. Those representations can drift without the type contract identifying a single owner. This is the SSOT defect class, not merely two particular hex strings.

**Type/typing answer.** The palette is owned by `OWNERSHIP_DELTA_NEGATIVE_COLOR` and `OWNERSHIP_DELTA_POSITIVE_COLOR`; `OwnershipDeltaColor` is their closed literal union and `ownershipDeltaRamp` returns that union. The shared opacity policy requires `gain`; the delta policy carries it while its type still fixes the delta ceiling at exactly `1`. The gain is introduced through a domain-owned default/range and a schema migration that validates legacy data. Tests and `FEATURES.md` refer to named anchors instead of copying their hex values.

**(b) Operational lapse.** The implementation comment already claimed the anchors were named and replaceable, while the implementation still held both hex literals inline. Tests and `FEATURES.md` repeated those values. The shared opacity function also kept its gain as an inline `5` and exposed no policy field or persisted tuning boundary. The original implementation, test oracle, and feature documentation had not been reviewed together as one fact-ownership boundary.

## Outward source survey

Surveyed base `main` at `989daa2450c9d5f6aea509eba723ca19ee8c99f9` using repository-wide GitHub code searches:

| Search | Returned candidate paths / disposition |
|---|---|
| `#32cbe8`, `#e65bc5` | `frontend/src/engine/ownership-delta.ts`, `frontend/tests/unit/engine/ownership-delta.test.ts`, `FEATURES.md`; these were the only text copies returned. |
| `Math.tanh(5`, `tanh(5` | Engine implementation plus two expected-value calculations in the same unit test; expected values now derive from the policy gain. |
| `ownershipDeltaRamp` | Engine implementation, matching unit test, and feature paragraph; no other palette consumer found. |
| `OwnershipOpacityPolicy`, `ownershipSignalOpacity`, `ownershipOpacityPolicy` | Engine and tests; `BoardDisplay.vue` was the sole production policy-construction site, feeding both the absolute facet and delta policy. |

No additional textual palette copies, gain literals, production policy constructors, or production consumers were returned. Binary/generated/ignored artifacts and future or unindexed code are outside this search's evidence.

## Chronological record

- **2026-12-20 — issue selection and branch creation.** Inspected milestone #1's open issues and selected #619 because its reported defect was bounded and had a direct test/documentation oracle. Read the issue and maintainer follow-up requesting a canonical/tunable home for the opacity multiplier `5`. Created this branch from `main` at `989daa2450c9d5f6aea509eba723ca19ee8c99f9`.
- **2026-12-20 — orientation / process correction.** Read repository and frontend guidance, handoff, ADR synopsis, applicable ADRs including ADR-0000, ADR-0011, ADR-0012, ADR-0013, and dispatches addressed to frontend. The worklog should have been started before substantive implementation; it was not, because that instruction was fully consumed after the implementation commits. This is a retrospective checkpoint, not a claim of prior compliance. Unrelated open dispatches were left untouched; this change has no backend/proxy dependency.
- **2026-12-20 — source survey.** Searched the base branch for both palette values, the inline tanh gain, and ramp/policy symbols; the bounded candidate set is recorded above.
- **2026-12-20T00:02:39Z — implementation commit.** `c611f5d0b8acf47d2bb476bec64e9c0c3598269c` named the colour anchors, introduced the typed ramp result, added gain to the shared policy, persisted it through a knob/default/schema migration, archived the prior migration step, updated documentation/locales, and added unit/migration tests.
- **2026-12-20T00:03:24Z — review correction commit.** `cafac0fc1fc2ff255365cced2875bfe5efdc6ce3` removed a remaining duplicate `5` from another expected-value calculation and corrected the color-type comment. This was an append-only fast-forward; no force update or history rewrite was used.
- **2026-12-20T00:03:41Z–00:04:54Z — hosted verification.** [Run #50557146519](https://github.com/KodBena/LengYue/actions/runs/50557146519) passed on `cafac0f`: both focused VM tests, request-counter contract, full configured Vitest suite, typecheck, lint, and production build. Full suite: 346 passed files / 3 skipped; 4,206 passed tests / 8 skipped.
- **2026-12-20 — generalized closure record.** Added [comment #7877190301](https://github.com/KodBena/LengYue/issues/619#issuecomment-7877190301) to #619, recording both ADR-0000 questions, the confirmed class, outward source survey, and limits of the search. No generalized-defect label was applied; #619's existing labels are `frontend` and `visualization`.
- **2026-12-20 — checkpoint.** Added this worklog under `frontend/ephemera/` and removed a whitespace-only line in the migration test. The doc-graph manifest contains no `frontend/ephemera/` nodes, so this log does not add a graph node. #619 remains open pending PR review/merge.

## Documentation and scope disposition

- `FEATURES.md` was updated because the new registry control is user-adjustable capability.
- No new source module was added, so no `frontend/FILES.md` entry is needed.
- `docs/handoff-current.md` and ADR Revisit sections were not changed: the correction adds no new architecture-level integration or ADR obligation.
- `frontend/ephemera/` is absent from the committed doc-graph node set; no graph regeneration was needed for this worklog.
- No backend or proxy files were touched.

## Verification and command record

No local shell commands were run because this execution had no LengYue checkout and no repository shell/terminal or `autoharn` tool. All source inspection, Git writes, and verification evidence were retrieved through the GitHub connector. Locale JSON syntax was checked before the implementation tree was committed. Hosted job steps:

1. Locked dependency install.
2. VM User Timing regression — `vmThreads` (3/3).
3. VM User Timing regression — `vmForks` (3/3).
4. Request-counter signal contract (2/2).
5. Full configured Vitest suite (346 files passed, 3 skipped; 4,206 tests passed, 8 skipped).
6. `vue-tsc -b`.
7. `eslint .`.
8. `npm run build`.

The authoritative work-status ledger remains an administrative limitation: the connected tools did not expose a way to invoke `./autoharn led`, so no item creation/status transition is claimed. #619 remains open pending PR review/merge.

License: Public Domain (The Unlicense).
