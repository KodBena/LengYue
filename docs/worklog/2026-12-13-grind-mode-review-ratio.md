# Grind mode — per-review ratio endpoint

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `feat/grind-mode-review-ratio`
- **Base:** `main` at `b01b2dfa01b3fd00c9adc6a348ad1c5ffae0d921`
- **Latest code-bearing HEAD:** `590a3713927aa875eb9bb808f0140a9d732db34f` (native unit-interval ratio contract, default threshold `1`, and exact perfect-score endpoint). Frontend CI for this change is in progress; backend pytest follow-up is pending.
- **Issue:** [#565 — frontend: add grind mode](https://github.com/KodBena/LengYue/issues/565)
- **Current scope:** complete issue #565 end to end: the backend's read-only per-review discounted-score operation; the grind-mode controls and retry-until-threshold queue; and display of the aggregate discounted score after EVERY completed review, including ordinary non-grind reviews.
- **Wire contracts:** `POST /cards/{card_id}/review-score` accepts raw `scores` and returns `ReviewScoreResponse`; `card_id` selects the tenant-owned card whose persisted `gamma` and `num_moves` are authoritative. `POST /cards/{card_id}/review` returns `CardWithReviewScore`, pairing the updated card with the exact aggregate used by its Ebisu update.
- **Tenancy:** derive `user_id` from the authenticated request; resolve the card through `CardRepositoryPort.get_card_by_id(card_id, user_id=...)`. Missing and cross-tenant cards remain indistinguishable (404).
- **Purity:** `ReviewService.score_review` / `POST /cards/{card_id}/review-score` perform no writes and do not increment `num_reviews`, alter the Ebisu prior, or update `last_reviewed_at`. The mutating review response includes the score it actually consumed, avoiding a second read of potentially changed grading metadata.
- **SSOT:** extract the geometric-discount aggregation once and use it in both `ReviewService.process_review` and the read-only ratio operation. Do not copy the arithmetic into the route or frontend.
- **Validation:** score count must equal the card's persisted `num_moves`; each score is in `[0,1]`; gamma is sourced from `grading_parameter.data.gamma` or the service's established default.
- **Execution limitation (this session):** GitHub API access is available, but there is no checked-out working tree and outbound GitHub DNS resolution failed from the container. Source edits can be committed through GitHub's git database API; local pytest / type-check execution is unavailable here. The maintainer subsequently ran backend pytest externally; that result and its follow-up are recorded below.

## Chronological record

### 2026-12-13 18:12 CET — issue and architecture investigation

- Read issue #565 and both comments. The threshold quantity is the **per-review discounted success ratio**, not long-term projected `current_recall`.
- Confirmed the review service currently owns the only live backend implementation of the arithmetic: `discounted_successes = Σ(sᵢ·γⁱ)`, `n_eff = (1-γⁿ)/(1-γ)`, with the success sum capped at `n_eff`.
- Confirmed `CardRepositoryPort.get_card_by_id` and its SQL adapter already enforce card ownership in one fused `id AND user_id` lookup. No new repository Port or persistence change is required.
- Confirmed the route layer maps `NotFoundError` to 404 and `InvalidInputError` to 422; the proposed endpoint is a query operation and needs no write transaction.
- Read the applicable root/backend/test authoring guidance and the existing card/review service, schema, route, fake, and route-test structures.
- Initial implementation now spans the backend pure scorer/endpoint, frontend policy and round scheduler, intermission summary, grind controls, and backend/frontend regression tests.
- The branch has not had local pytest, typecheck, frontend tests, or build run: this execution environment has GitHub API access but no checked-out working tree and the earlier container clone failed at GitHub DNS. Static JSON parsing has succeeded for all four frontend locale catalogs; GitHub Actions remains the executable verification gate.

### 2026-12-13 — scope extension: score visibility for every review

- Maintainer clarified that the aggregate discounted score is also a long-standing product gap: it must be displayed above the intermission graph for every completed card, not only when grind mode is enabled. This is now part of the same feature scope.
- The backend score response will expose the raw weighted successes, effective maximum, normalized ratio, and unweighted accuracy using the existing frontend `ReviewFeedback` domain type's vocabulary. The displayed threshold value is the normalized ratio `discounted / n_eff`; showing the numerator and denominator alongside it makes the arithmetic inspectable.
- The frontend will request this pure score for every completed attempt. Grind mode consumes the same result for its threshold decision; ordinary reviews display it but otherwise retain their existing one-update-per-completion behaviour.
- Grind attempts will persist the Ebisu update only on a card's first encounter in that review session. Subsequent attempts only re-score; they do not submit another mutating review.

## Current disposition

- Implementation is on `feat/grind-mode-review-ratio`; PR [#568](https://github.com/KodBena/LengYue/pull/568) is open against `main` and has not been merged.
- Frontend CI on the original code head `e93d5aebbc878082db5ce1927d07d73581c73638` passed the full configured Vitest suite, typecheck, lint, and production build: [run 49145244947](https://github.com/KodBena/LengYue/actions/runs/49145244947). The native-unit correction at code head `590a3713927aa875eb9bb808f0140a9d732db34f` also passed [run 49149904251](https://github.com/KodBena/LengYue/actions/runs/49149904251): 338 test files passed (3 skipped), 4,065 tests passed (8 skipped), Vue type-check, ESLint, and production build.
- This repository currently has no backend pytest workflow in `.github/workflows/` (the listed workflows are CodeQL, frontend-static-ci, and research-lyt-ci). The maintainer's backend pytest run against the preceding PR head reported **806 passed, 1 xfailed, 1 failed**. The sole failure was `test_no_unlisted_global_sequence_field_on_the_wire`: `CardWithReviewScore` inherited the already-approved addressing-only `id` from `CardWithRecall`, but the schema-name-keyed allowlist lacked the corresponding subclass row. Added the explicit `CardWithReviewScore.id` exception, with its addressing-only reason, in commit `80f7b15befdc7d51df8c73d2cd2cba8d930cdb9f`. **A backend pytest rerun after the later unit-ratio and perfect-score changes remains pending.**
- Current branch head is `590a3713927aa875eb9bb808f0140a9d732db34f`, 29 commits ahead / 0 behind `main`; PR reports mergeable. The worklog update that follows is documentation-only. No history was rewritten.

## Remaining verification

1. Re-run `cd backend && pytest` against the current branch head to verify the allowlist correction.
2. Review the backend results and PR #568 checks; address any remaining failure before merge.
3. Do not merge this PR as part of this work session.


### 2026-12-13 — frontend grind flow, score display, and validation boundaries

- Added `ReviewSessionMode` as a standard/grind discriminated union and a branded `ReviewThreshold`; `parseReviewSessionMode(unknown)` reconstructs the brand from persisted JSON, preserves legacy rows as standard, and refuses malformed/unknown variants.
- Added the pure `POST /cards/{card_id}/review-score` operation (raw scores only), with the tenant-owned card as the source for `gamma` and `num_moves`. The same domain aggregation feeds the mutating Ebisu update.
- Added the all-reviews intermission aggregate display above the move-score graph: normalized percentage plus the weighted numerator and effective denominator. It is unconditional on session mode.
- Grind mode performs shuffled rounds over cards that missed threshold or were skipped/unscored. The first card encounter alone submits an Ebisu review update; subsequent primed attempts only request the pure score. An attempt token fences stale async responses after navigation/session teardown.
- Added backend domain/service/route coverage; frontend composable coverage for ordinary score feedback, below-threshold retry, once-only update, skipped-card requeue; pure policy decoder tests; locale parity and score-summary component tests.
- All changed locale JSON files parsed successfully via the GitHub file API. No local test/typecheck/build commands could be run in this environment (no working tree; prior clone blocked by GitHub DNS). CI result is not yet available.
- Current verified branch/head: `feat/grind-mode-review-ratio @ fdae38a2dd2ce705dc2bd67fbf2b3c9c27971112`. Working tree cannot be observed remotely. Next: review final diff, open PR against `main`, inspect GitHub Actions, fix any failures, then refresh this section with immutable CI run links.


### 2026-12-13 — paired score response and final CI evidence

- **Corrected design after inspection:** an earlier frontend sketch called the pure scorer and the mutating review endpoint sequentially for the same first attempt. That re-read the card independently and admitted a TOCTOU discrepancy if `grading_parameter.data.gamma` or `num_moves` changed between requests.
- **Final result contract:** `ReviewService.process_review` returns `CardWithReviewScore`, which pairs the re-projected updated card with the exact immutable `ReviewScore` used for `update_recall_float`. The score's `ratio` is a Pydantic computed field derived from `discounted_successes / effective_total`; callers cannot supply an inconsistent ratio.
- **Frontend call discipline:** ordinary reviews and the first grind encounter consume the paired result from `POST /cards/{card_id}/review`. Later primed grind attempts call only the pure `POST /cards/{card_id}/review-score`. The latter continues to resolve gamma from the authenticated tenant's card_id lookup; no gamma is sent by the frontend.
- Updated the fake and review/deck-repeat integration tests to the typed `ReviewSubmission { card, feedback }` contract. The composable tests assert that standard reviews use the paired result without a second score request, while later grind attempts use only the pure endpoint and do not mutate history again.
- Frontend Actions on commit `e93d5aebbc878082db5ce1927d07d73581c73638`: [run 49145244947](https://github.com/KodBena/LengYue/actions/runs/49145244947) — full configured Vitest suite, typecheck, ESLint, and production build all passed.
- Backend pytest remains unexecuted: the repository currently has no backend pytest workflow, and this session has no local checkout. This is disclosed in the PR and the Current disposition section above.
- Final branch comparison: 19 commits ahead / 0 behind `main`; PR #568 open, unmerged, and mergeable at this checkpoint.


### 2026-12-13 — backend pytest schema-allowlist follow-up

- The maintainer ran the backend suite against the preceding PR head: **806 passed, 1 xfailed, 1 failed**. The only failure was the response-reachable schema walker reporting `CardWithReviewScore.id`.
- Defect review: (1) this is not a new identifier use or a new value leak; `CardWithReviewScore` inherits the same card-addressing `id` already allowed on `CardWithRecall`, and the added `review_score` field does not change that role. The enforcement policy is keyed by concrete OpenAPI schema name, so each reachable schema needs its own explicit disposition. (2) The implementation added the response subclass without adding that corresponding allowlist row, and backend pytest was not part of the available CI workflow.
- Added the named `CardWithReviewScore.id` entry in `backend/tests/enforcement/global_sequence_allowlist.py`, explicitly tying it to the same tenant-scoped addressing role as `CardWithRecall.id`. The schema-walk detector itself was not weakened or bypassed.
- Correction commit: `80f7b15befdc7d51df8c73d2cd2cba8d930cdb9f`. The PR description records the observed suite result and the pending rerun.
- **Next required verification:** rerun `cd backend && pytest` against this branch head. The expected outcome is that the one reported schema-walk failure is cleared; this has not yet been observed.


### 2026-12-13 — native score-ratio unit and exact maximum threshold

- Removed percentage scaling from the review-score and grind-threshold UI. `ReviewScoreSummary.vue` now renders `visitRatio` directly in the unit interval (four decimal places); the grind input accepts the same `[0, 1]` value without division; the round label shows the stored threshold unchanged.
- Introduced one branded `ReviewScoreRatio` type and one validating constructor, `reviewScoreRatio`. Both `ReviewFeedback.visitRatio` and `ReviewSessionMode.threshold` use this exact type. The BackendService ACL validates the backend-provided ratio when constructing frontend feedback; persisted grind thresholds re-enter through the same validator. Removed the separate `ReviewThreshold` brand/constructor so these values cannot drift into distinct scales.
- Established `DEFAULT_GRIND_THRESHOLD = reviewScoreRatio(1)` as the single source for the default input. A perfect discounted-score ratio is now the default completion criterion.
- Updated en/ja/ko/zh-CN labels and validation messages to specify `0–1`; removed percentage suffixes from score and round summaries. Locale tests assert the affected messages never contain a percent sign.
- Updated the score-summary presentation test to assert `0.7419` rather than `74.2%`. Updated review-session test fixtures to construct branded ratios, and added unit tests for the shared type boundary and default value.
- **Floating-point endpoint defect found while making 1 the default:** the geometric closed-form `effective_total` and the separately summed numerator can differ by a few ulps for an all-ones score vector (e.g. `gamma=0.925, n=3`). This made a mathematically perfect ratio evaluate just below 1. `compute_review_score` now assigns the numerator to the exact denominator when every score is exactly `1.0`, preserving the mathematically exact endpoint without introducing a tolerance for merely near-perfect scores. The backend unit test asserts exact equality for this case.
- Code commit: `70bac19f0b14327ce9adb6b7d37a82d014601c98` (shared ratio type and UI); `01a01ac15f1864c0ed02cd2ca8deb2d6484b5459` (locale and presentation tests); `e9e821f24cde3134090bd70ac01b511ddaf12e59` (review-session fixtures and locale invariant); `590a3713927aa875eb9bb808f0140a9d732db34f` (exact perfect-score endpoint and backend regression test).
- Static verification from GitHub source: all four locale JSON files parse; scanning the changed files finds no remaining review-ratio or threshold percentage conversions or old `reviewThreshold`/ `grindThresholdPercent` identifiers. Frontend Actions run 49149904251 passed as detailed in Current disposition. Backend pytest cannot be run in this session's remote-only checkout; rerun `cd backend && pytest` before merge.
- PR #568 description was updated to state the new native-unit contract and default. Issue [#569](https://github.com/KodBena/LengYue/issues/569) received a progress comment: symptom corrected, broader duplicated-style ownership audit remains open.
