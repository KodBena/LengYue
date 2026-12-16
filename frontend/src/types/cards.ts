/**
 * src/types/cards.ts
 *
 * SR-card domain types: the `ReviewCard` domain projection and its
 * Ebisu model, the metadata patch shape, the deck vocabulary
 * (`CardSet`, the typed pipeline stages and the hyperparameter-hole
 * harness), the review-session state (`ReviewSessionData` /
 * `ReviewStatus` / `ReviewFeedback`), and the card-create wire-type
 * aliases the ACL forwards (`CardCreatePayload` /
 * `GameMetadataPayload`). Carved from the single-file `src/types.ts`
 * (2026-06-10, history-lessons audit §3.15); bodies are verbatim
 * from the pre-split file.
 *
 * License: Public Domain (The Unlicense)
 */

// Generated wire schemas — the single source of truth for the wire
// boundary; aliased here under domain-friendly names so consumers
// stay free of `components['schemas'][…]` boilerplate.
import type { components } from './backend';
import type { CardId, CardDisplayOrdinal, CardPublicId, ContentHash } from './ids';
import type { NodeId } from './game';

// ── Value Objects (readonly preserved) — SR domain ────────────────────────────

export interface EbisuModel {
  readonly alpha: number;
  readonly beta: number;
  readonly t: number;
}

/**
 * A card surfaced to the SR session. Backend sources (`CardWithRecall` on
 * the wire) are translated through `BackendService::mapToReviewCard` into
 * this shape; everything that consumes a card downstream — the SR
 * composable, the lineage tree, the chart panels — sees only this type,
 * never the wire shape.
 *
 * ─── `gradingParameter` field (Item 18) ──────────────────────────────────────
 * The opaque grading-parameter blob carries domain-specific configuration
 * for how the card's recall is graded — for KataGo cards, this includes
 * `default_visits`, `analysis_config` (the palette payload), and
 * `gamma`. The wire shape is `Record<string, any> | null`, intentionally
 * untyped on the OpenAPI boundary because the inner shape is application-
 * defined and changes more often than the schema. Surfacing it on the
 * domain type lets the SR composable read `currentCard.gradingParameter
 * ?.data?.analysis_config` (`useReviewSession.ts:235`) to override the
 * active palette per card, without re-fetching the wire shape from
 * anywhere downstream.
 *
 * The ACL routes the wire blob through `engine/analysis-config-curation.ts
 * ::rewriteGradingParameterAnalysisConfig` before surfacing — pre-v1.0.3
 * cards carry baked configs with `np.<fn>` references that the proxy
 * v1.0.3 stdlib rejects at call time, and the bit-equivalent rewrite is
 * what keeps those cards reviewable. Residue (bodies referencing fns
 * outside the curated stdlib, attribute walks like `np.linalg.<fn>`)
 * passes through unchanged for the proxy's call-time NameError to
 * surface as a SystemMessage at review time per ADR-0002.
 *
 * `current_recall` and `halflife_units` (also part of item 18): the
 * backend computes these on every `CardWithRecall` response; surfacing
 * them lets the UI display "this card will be at 50% recall in N hours"
 * style diagnostics. Both are optional because they're snapshots at
 * read-time, not core card identity, and a card may be constructed
 * without them in test contexts.
 *
 * ─── `canonicalContent` (34b supersession, 2026-06-10) ──────────────────────
 * The card's content envelope, verbatim from the wire's
 * `canonical_content` — an opaque string from this type's point of
 * view (an SGF document for Go cards; the Go *interpretation* lives
 * at the consumers that parse it: `sgf.parse` in
 * `useReviewSession.loadCard`, `loadSgfIntoBoard` behind
 * `useDirtyBoardGuard` — engine-band calls). Until 2026-06-10 the
 * field was named `sgf`: the 34b wire rename deliberately retained
 * the Go-instance name on the domain type as recorded design
 * (`docs/archive/34b-frontend-brief.md`, "Internal TypeScript type
 * names … **stay the same**"; `docs/archive/34b-complete-status.md`,
 * "unchanged, as intended"), premised on the frontend having no
 * second-domain consumer. That premise was invalidated when
 * ADR-0003's Revisit-when #1 fired (2026-06-10 amendment: the
 * `chess-clone` work-status item plus the maintainer's generic
 * flash-card fork), so the field now carries the wire's
 * domain-neutral vocabulary. History-lessons audit §3.20;
 * work-status item `reviewcard-canonical-content-rename`.
 */
export interface ReviewCard {
  readonly id: CardId;
  // Per-user-id-enumeration design: the per-user display value —
  // "this is the Nth card you created" — never round-tripped as a
  // reference. Display sites (card-tree labels, library rows) use
  // this instead of `id`/raw PK. See
  // `.claude/dispatch-reports/per-user-id-enumeration-design.md`.
  readonly displayOrdinal: CardDisplayOrdinal;
  // The reference-role opaque handle (`card.public_id` on the
  // wire). Not yet consumed as a request-addressing value anywhere
  // in the SPA (`id` stays the addressing value per the design's
  // named path-param exception) — carried for forward use.
  readonly publicId: CardPublicId;
  readonly canonicalContent: string;
  // card-position-annotations Stage A: the backend's dedup hash for
  // this card's position (`Card.content_hash` on the wire — lowercase
  // hex SHA-256). Powers the known-positions state module
  // (`src/state/known-positions.ts`) and the mint-dialog duplicate
  // warning; see `.claude/dispatch-reports/card-position-annotations-design.md`.
  readonly contentHash: ContentHash;
  readonly numMoves: number;
  readonly parentId?: CardId;
  readonly model: EbisuModel;
  readonly lastReviewedAt: Date | null;
  readonly numReviews: number;
  readonly suspended: boolean;
  readonly defaultVisits: number;
  readonly gamma: number;
  // ─── Item 18 surfacing ───────────────────────────────────────────────────
  readonly gradingParameter?: Record<string, any> | null;
  readonly currentRecall?: number;
  readonly halflifeUnits?: number;
  // ─── Card-metadata inline-edit arc 1 (backend tag, 2026-05-13) ───────────
  // Plain tags attached to this card (virtual `$tag` macros are a
  // deck-DSL construct, not per-card metadata; they don't appear
  // here). The wire schema marks the field optional (Pydantic
  // serialises the default `[]` when the card has no tags but
  // declares the field as having a default — which OpenAPI maps to
  // optional), so the ACL coerces `undefined → []` at the
  // boundary. Domain-side the field is always present.
  readonly tags: readonly string[];
}

/**
 * Patch shape consumed by `BackendService::updateCardMetadata`.
 * CamelCase domain projection of the wire `CardPatch`
 * (card-metadata inline-edit arc 2; see
 * `docs/dispatch/backend-to-frontend-card-metadata-inline-edit-arc2-shipped.md`).
 *
 * Every field is optional. The ACL projects each present field
 * to its snake_case wire counterpart; absent fields stay absent
 * on the wire so the backend's "absent → preserve" semantics
 * apply. Senders compose only what they intend to change.
 *
 * Semantics mirror the wire contract:
 *
 *   - `tags` — full replacement. `[]` wipes; absent preserves.
 *   - `numMoves` — direct overwrite.
 *   - `suspended` — direct overwrite.
 *   - `gradingParameterData` — JSON-merge-patch at one level
 *     against the stored `grading_parameter.data`. Keys
 *     present overwrite same-named stored keys; absent keys
 *     are preserved. The backend reads exactly `gamma`;
 *     every other key is frontend-defined pass-through.
 *   - `resetPrior` — atomic Ebisu-prior reset
 *     (`(α, β, t)` to defaults, `lastReviewedAt → null`,
 *     `numReviews → 0`). Independent of `numMoves` —
 *     settable on its own when the user decides the prior
 *     is corrupted.
 */
export interface CardMetadataPatch {
  readonly tags?:                 readonly string[];
  readonly numMoves?:             number;
  readonly suspended?:            boolean;
  readonly gradingParameterData?: Readonly<Record<string, unknown>>;
  readonly resetPrior?:           boolean;
}

// ── State Container (readonly removed) — SR domain ────────────────────────────

// Pipeline-stage discriminated union, sourced from the generated
// wire schema. Backend item 31 closed the typed-pipeline arc on
// the server side (`SelectStage | TakeStage | ShuffleStage |
// OrderStage` over `domain/pipeline_dsl.py`); this alias projects
// that union into the frontend domain so `CardSet.pipeline` is no
// longer `any[]`. The discriminant is the `stage` field
// (`"select" | "take" | "shuffle" | "order"`); each variant carries
// its own typed payload (selection + ordering for `select`, `n` for
// `take`, ordering for `order`, nothing for `shuffle`). Inner
// selection / ordering strategies are themselves wire-typed
// discriminated unions — see `types/backend.ts` for the full leaf
// vocabulary (DescendantSelection, EbisuRecallKey, BfsOrder, …).
//
// The CardSetEditor remains a free-form JSON authoring surface; the
// boundary cast there carries an ADR-0002 justification naming the
// backend's pipeline executor as the loud-failure surface for
// malformed pipelines.
export type PipelineStage =
  | components['schemas']['SelectStage']
  | components['schemas']['TakeStage']
  | components['schemas']['ShuffleStage']
  | components['schemas']['OrderStage'];

// ── Hyperparameter harness — schema-version 33 ──────────────────────
//
// Decks carry hyperparameters by nature (the n a `take` pulls, the
// expression a tag-DSL filter uses). The harness exposes chosen leaf
// values as named handles bound at pipeline-run time, leaving the
// deck declaration untouched. The disambiguator is syntactic: every
// legitimate DSL atom is either quoted or numeric, so a bare
// identifier in value position unambiguously marks a hole. See
// `docs/archive/notes/dsl-hyperparameter-harness-plan.md` for the design.

// Hole marker: a bare identifier in the authoring dialect parses to
// this shape. The `$param` field is the declared hyperparameter name
// the leaf binds to at run time.
export interface Hole {
  readonly $param: string;
}

// `Holed<T>` lifts a wire-typed value into the holey-AST shape: every
// open-primitive leaf may be replaced by a Hole, while literal types
// (the `stage` and `type` discriminators in particular) pass through
// unchanged so the union still narrows on the wire shape. Optional
// fields stay optional; arrays recurse element-wise; objects recurse
// on each value. After `substitute()` walks the AST and resolves
// holes, the result type-narrows back to `PipelineStage`.
export type Holed<T> =
  string extends T ? T | Hole :
  number extends T ? T | Hole :
  boolean extends T ? T | Hole :
  T extends ReadonlyArray<infer U> ? Holed<U>[] :
  T extends object ? { [K in keyof T]: Holed<T[K]> } :
  T;

export type PipelineStageWithHoles = Holed<PipelineStage>;

// HyperparamDecl: one entry in a deck's harness. The discriminated
// union over `type` selects which inline editor the prompt modal and
// the harness panel render. `enum` is the tag-DSL case (a fixed list
// of named filters the user maintains for that deck); `number` and
// `string` are the general cases.
export type HyperparamDecl =
  | {
      name: string;
      type: 'number';
      default: number;
      range?: [number, number];
      label?: string;
    }
  | {
      name: string;
      type: 'string';
      default: string;
      options?: string[];
      label?: string;
    }
  | {
      name: string;
      type: 'enum';
      default: string;
      options: string[];
      label?: string;
    };

// CardSet is mutated through the CardSetEditor. Decks are pure
// strategies (the DSL pipeline) — context (root card-id list) is
// supplied by the caller at execution time, lifted out of the deck
// declaration in schema-version 11. SR and Database tabs each carry
// their own context in `UISession.{sr,database}ContextIds`. Schema-
// version 33 added `hyperparameters` for the bind-time harness; the
// pipeline shape generalised from `PipelineStage[]` to the holey
// variant — decks without holes type-check identically.
export interface CardSet {
  id: string;
  name: string;
  description: string;
  pipeline: PipelineStageWithHoles[];
  hyperparameters: HyperparamDecl[];
}

// REVIEWED (deck-repeat arc): a restored per-visit snapshot of a
// previously-FINISHED card (useReviewSession's goBack/goForward). It
// is deliberately distinct from live FINISHED — a FINISHED intermission
// still allows free play (see useBoardMoveRouting), but a REVIEWED
// restore is strictly view-only: submitReview has no idempotency guard
// (deck-repeat design doc §1d), so nothing may route back into
// finishCard from here without an explicit "Retry" that discards the
// snapshot and re-enters via loadCard. See useReviewSession.ts's
// visitSnapshots block comment for the capture/restore contract.
//
// Persisted state is restricted to settled facts. LOADING and ANALYZING
// describe live operations and exist only in the runtime projection; they
// are not legal members of a persisted ReviewSessionData row.
export type PersistedReviewStatus =
  | 'IDLE'
  | 'AWAITING_MOVE'
  | 'FINISHED'
  | 'REVIEWED'
  | 'INTERRUPTED';
export type ReviewRuntimeStatus = 'LOADING' | 'ANALYZING';
export type ReviewStatus = PersistedReviewStatus | ReviewRuntimeStatus;

export interface ReviewCardLoadFailure {
  readonly kind: 'hydration' | 'invalid-content';
  readonly index: number;
  readonly cardId: CardId;
  readonly detail: string;
}

// ReviewSessionData is mutated through `mutateReviewSession` in store/index.ts;
// the SR session writes back queue progression, scores, override values.
export interface ReviewSessionData {
  status: PersistedReviewStatus;
  // Persist identities only. Current card records are resolved through
  // the workspace-scoped canonical owner (`state/card-records.ts`), so
  // separate boards and delayed review responses cannot create snapshots.
  queue: CardId[];
  currentIndex: number;
  startingNodeId: NodeId | null;
  userMovesCount: number;
  userMoveScores: number[];
  reviewMode: ReviewSessionMode;
  feedback: ReviewFeedback | null;
  persistence: PersistedReviewPersistence;
  // Queue slots for which an attempt has been entered. This survives reload
  // so navigation cannot silently create a new gradeable attempt after the
  // in-memory board snapshot has been lost.
  visitedQueueIndices: number[];
  // A failed target-card transition remains explicit and typed; hydration
  // retry and skipping a permanently invalid document are distinct actions.
  loadFailure: ReviewCardLoadFailure | null;
  // Card IDs whose first encounter has already issued its one Ebisu update
  // request in this grind session. Primed retry attempts never write again.
  grindReviewedCardIds: CardId[];
  // The subset whose latest finished attempt has not met the threshold.
  grindPendingCardIds: CardId[];
  grindRound: number;
  // Monotone per-process fence against stale async completion after navigation.
  reviewAttemptId: number;
  // Per-card sticky visits override. `null` means "no override, use the
  // card's defaultVisits." Set by the UI; reset to `null` by loadCard
  // when a new card becomes active (each card gets its own starting
  // point). Bang-bang semantics: once set, it persists across every
  // subsequent move within the same card until the user either changes
  // it again or advances to the next card.
  visitsOverride: number | null;
}

// ── Value Object (readonly preserved) — ReviewFeedback ────────────────────────

export interface ReviewFeedback {
  readonly finished: true;
  readonly acc: number;
  readonly discounted: number;
  readonly visitRatio: ReviewScoreRatio;
  readonly nEff: number;
}

/**
 * The fields changed by the mutating review operation. This is deliberately
 * not a ReviewCard: metadata is independently mutable through PATCH and a
 * delayed review response must not acquire authority over those fields.
 */
export interface ReviewStateChange {
  readonly model: EbisuModel;
  readonly lastReviewedAt: Date | null;
  readonly numReviews: number;
}

/**
 * The review result pairs its typed review-state delta with the exact
 * aggregate used by the same Ebisu update. The values must not be fetched
 * independently because grading metadata could change between requests.
 */
export interface ReviewSubmission {
  readonly reviewState: ReviewStateChange;
  readonly feedback: ReviewFeedback;
}

/**
 * The native unit-interval representation of a completed review's
 * normalized discounted score. Both observed scores and grind thresholds
 * use this exact type; there is no percentage-scaled sibling representation.
 */
declare const reviewScoreRatioBrand: unique symbol;
export type ReviewScoreRatio = number & {
  readonly [reviewScoreRatioBrand]: true;
};

export function reviewScoreRatio(value: number): ReviewScoreRatio {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`Review score ratio must be finite and in [0, 1]; got ${value}.`);
  }
  // The preceding runtime predicate is the sole constructor for this branded value.
  return value as ReviewScoreRatio;
}

/** A perfect discounted-score ratio is the default grind completion criterion. */
export const DEFAULT_GRIND_THRESHOLD = reviewScoreRatio(1);

export type ReviewSessionMode =
  | { readonly kind: 'standard' }
  | { readonly kind: 'grind'; readonly threshold: ReviewScoreRatio };

export const STANDARD_REVIEW_MODE: ReviewSessionMode = Object.freeze({
  kind: 'standard' as const,
});

/**
 * Translate persisted/untrusted state into a lawful review mode. Older
 * session rows have no mode and are standard reviews; unknown variants or
 * malformed thresholds are refused rather than silently downgraded.
 */
export function parseReviewSessionMode(value: unknown): ReviewSessionMode {
  if (value === undefined || value === null) return STANDARD_REVIEW_MODE;
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Persisted review mode must be an object.');
  }

  // The object/non-array guard above narrows the container; its property
  // values remain unknown until the selected discriminator is validated.
  const fields = value as Record<string, unknown>;
  if (fields.kind === 'standard') return STANDARD_REVIEW_MODE;
  if (fields.kind === 'grind') {
    if (typeof fields.threshold !== 'number') {
      throw new TypeError('Persisted grind mode threshold must be numeric.');
    }
    return Object.freeze({
      kind: 'grind',
      threshold: reviewScoreRatio(fields.threshold),
    });
  }
  throw new TypeError(`Unknown persisted review mode: ${String(fields.kind)}.`);
}

export type ReviewPersistence =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pending' }
  | { readonly kind: 'complete' }
  | { readonly kind: 'failed'; readonly detail: string };

// The persisted owner cannot represent an operation that is still in flight.
// Runtime consumers may project `pending`, but it is never written to SyncService.
export type PersistedReviewPersistence =
  Exclude<ReviewPersistence, { readonly kind: 'pending' }>;

// ── Wire types (going outbound) — no readonly, mutable construction ───────────

// ─── Card-create wire shapes ──────────────────────────────────────────────────
//
// Aliases for the generated wire types from `types/backend.ts`. The
// handwritten interfaces that previously sat here (one per shape)
// retired in favour of the codegen-sourced declarations to close a
// drift hazard — they were the same shape as the generated schemas,
// declared twice. The fields are snake_case because these are wire
// shapes, not camelCase domain projections; there is no inverse-mapper
// for the create flow analogous to `mapToReviewCard`. The composable
// (`composables/useMinting.ts::prepareDraft`) constructs the payload
// literally and the ACL (`services/backend-service.ts::createCard`)
// forwards it.
//
// 34b note: `default_visits` lives inside `grading_parameter.data`,
// not at the top level. See `composables/useMinting.ts::prepareDraft`
// for the construction site that places it there.
export type CardCreatePayload = components['schemas']['CardCreate'];
export type GameMetadataPayload = components['schemas']['GameSourceCreate'];

// ─── Batch card-create wire shapes (POST /cards/batch) ─────────────────────────
//
// TEMPORARY hand-written wire types, not `components['schemas'][...]`
// aliases like `CardCreatePayload` above — `npm run gen:api` requires a
// live backend on port 8764 (off-limits for this build's scratch
// session; see `backend-service.ts`'s own `PositionHashResponseWire`
// comment for the identical precedent/blocker). Hand-verified
// field-for-field against `backend/schemas/card.py`
// (`ParentRefCardId` / `ParentRefBatchIndex` / `BatchCardItem` /
// `CardBatchCreateRequest` / `CardBatchCreateResponse`). Replace with
// generated aliases (deleting these) the next time `gen:api` runs
// successfully.
export interface CardBatchParentRefCardId {
  readonly card_id: number;
}
export interface CardBatchParentRefIndex {
  /** Refers to an EARLIER member's own index in the same `cards` array — a forward or self reference is rejected 422 backend-side. */
  readonly batch_index: number;
}
export type CardBatchParentRef = CardBatchParentRefCardId | CardBatchParentRefIndex;

/** One member of a `POST /cards/batch` request — `CardCreate`'s shape with `parent_card_id` replaced by `parent_ref`. */
export interface BatchCardItemPayload {
  raw_content: string;
  num_moves: number;
  grading_parameter: Record<string, unknown> | null;
  tags: string[];
  parent_ref: CardBatchParentRef | null;
  game_metadata?: GameMetadataPayload;
}

export interface CardBatchCreateRequestPayload {
  cards: BatchCardItemPayload[];
}

/** `card_ids` are returned in the SAME order as the request's `cards` array. */
export interface CardBatchCreateResponsePayload {
  card_ids: number[];
}
