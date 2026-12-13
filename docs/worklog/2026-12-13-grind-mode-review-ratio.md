# Grind mode — per-review ratio endpoint

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `feat/grind-mode-review-ratio`
- **Base:** `main` at `b01b2dfa01b3fd00c9adc6a348ad1c5ffae0d921`
- **Latest verified HEAD:** `fdae38a2dd2ce705dc2bd67fbf2b3c9c27971112` (12 commits ahead of `main`, 0 behind at last compare).
- **Issue:** [#565 — frontend: add grind mode](https://github.com/KodBena/LengYue/issues/565)
- **Current scope:** complete issue #565 end to end: the backend's read-only per-review discounted-score operation; the grind-mode controls and retry-until-threshold queue; and display of the aggregate discounted score after EVERY completed review, including ordinary non-grind reviews.
- **Wire contract:** `POST /cards/{card_id}/review-ratio`, body `ReviewRequest` (raw per-move `scores`), response `ReviewRatioResponse` (`ratio ∈ [0,1]`). `card_id` is the source of the card's persisted grading configuration; callers do not send `gamma` or `num_moves`.
- **Tenancy:** derive `user_id` from the authenticated request; resolve the card through `CardRepositoryPort.get_card_by_id(card_id, user_id=...)`. Missing and cross-tenant cards remain indistinguishable (404).
- **Purity:** the ratio operation performs no writes and must not increment `num_reviews`, alter the Ebisu prior, or update `last_reviewed_at`.
- **SSOT:** extract the geometric-discount aggregation once and use it in both `ReviewService.process_review` and the read-only ratio operation. Do not copy the arithmetic into the route or frontend.
- **Validation:** score count must equal the card's persisted `num_moves`; each score is in `[0,1]`; gamma is sourced from `grading_parameter.data.gamma` or the service's established default.
- **Execution limitation:** this session has GitHub API access but no checked-out working tree and outbound GitHub DNS resolution failed from the container. Source edits can be committed through GitHub's git database API; local pytest / type-check execution is therefore unavailable. CI evidence must be inspected after a PR is opened; any unrun checks must be named explicitly.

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

## Next steps

1. Extract the existing discount/denominator arithmetic into a typed domain operation with validated scoring parameters and a result whose ratio is derived from numerator and denominator.
2. Refactor `process_review` to consume that result without changing its posterior update semantics.
3. Add a read-only service method and typed route/response using the authenticated tenant's `card_id` lookup.
4. Add domain/service/route tests, including per-card gamma selection, mismatch/range errors, 404-not-403, and a no-mutation assertion.
5. Update this worklog with commit/CI evidence and explicitly record any tests that could not be run locally.


### 2026-12-13 — frontend grind flow, score display, and validation boundaries

- Added `ReviewSessionMode` as a standard/grind discriminated union and a branded `ReviewThreshold`; `parseReviewSessionMode(unknown)` reconstructs the brand from persisted JSON, preserves legacy rows as standard, and refuses malformed/unknown variants.
- Added the pure `POST /cards/{card_id}/review-score` operation (raw scores only), with the tenant-owned card as the source for `gamma` and `num_moves`. The same domain aggregation feeds the mutating Ebisu update.
- Added the all-reviews intermission aggregate display above the move-score graph: normalized percentage plus the weighted numerator and effective denominator. It is unconditional on session mode.
- Grind mode performs shuffled rounds over cards that missed threshold or were skipped/unscored. The first card encounter alone submits an Ebisu review update; subsequent primed attempts only request the pure score. An attempt token fences stale async responses after navigation/session teardown.
- Added backend domain/service/route coverage; frontend composable coverage for ordinary score feedback, below-threshold retry, once-only update, skipped-card requeue; pure policy decoder tests; locale parity and score-summary component tests.
- All changed locale JSON files parsed successfully via the GitHub file API. No local test/typecheck/build commands could be run in this environment (no working tree; prior clone blocked by GitHub DNS). CI result is not yet available.
- Current verified branch/head: `feat/grind-mode-review-ratio @ fdae38a2dd2ce705dc2bd67fbf2b3c9c27971112`. Working tree cannot be observed remotely. Next: review final diff, open PR against `main`, inspect GitHub Actions, fix any failures, then refresh this section with immutable CI run links.
