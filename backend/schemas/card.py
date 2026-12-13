"""
Wire-layer DTOs.

This module owns the *shape of HTTP requests and action responses* —
delivery concerns. The persisted shape of a card (and its projections)
belongs to the domain layer; see domain/card.py for Card and
CardWithRecall.

Item 30a: CardResponse has been removed from this file. It used to
serve as both the wire shape *and* the implicit domain entity, with
the repository computing recall projections inside it. That conflation
was addressed: persistence is domain.card.Card; wire is
domain.card.CardWithRecall; projection is domain.card.project_card.

Item 34b Commit 3: CardCreate tightens to the canonical shape.

  - The `sgf` alias is removed; only `raw_content` parses.
  - Top-level `default_visits` is removed; the value must be
    nested inside `grading_parameter.data.default_visits`.

Requests that use the pre-34b shape get a 422 with a Pydantic
validation error naming the offending field. The response side's
stale-client compat (CardWithRecall's computed_field aliases) is
separate — submissions tighten, emissions stay permissive until
commit-3b.
"""
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional, Union
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class GameSourceCreate(BaseModel):
    """
    Metadata for minting a brand new root card.

    Game-source dedup: `client_game_id` is an opaque
    client-managed UUID. When set, the backend uses it as a
    get-or-create key on `(user_id, client_game_id)` so multiple
    mints from one board's lifetime resolve to a single game_source
    row (and a single forest-navigator entry). When unset, the
    backend falls through to the historical always-create behavior,
    preserving any caller that doesn't speak the new wire (curl,
    test fixtures, pre-rollout frontends).

    First-mint-wins semantic: when the client_game_id matches an
    existing row, the existing row's player_white / player_black /
    description are preserved; the incoming values on the second
    mint are ignored. This matches user intent — editing SGF root
    properties between mints from one board shouldn't retroactively
    rewrite the game's recorded metadata.

    See `docs/dispatch/backend-to-frontend-game-source-dedup-status.md`
    for the wire-shape rationale.
    """
    player_white: Optional[str] = None
    player_black: Optional[str] = None
    description: Optional[str] = None
    client_game_id: Optional[UUID] = None


class CardBase(BaseModel):
    """
    Fields shared by card-creation-related DTOs.

    Post-34b Commit 3: `default_visits` removed. Domain-specific
    grading config (including KataGo's default_visits) lives inside
    the opaque `grading_parameter` blob.
    """
    num_moves: int
    grading_parameter: Optional[Dict[str, Any]] = None


class CardCreate(CardBase):
    """
    Request body shape for POST /cards/.

    Post-34b Commit 3: only `raw_content` is accepted for the content
    field. The transitional alias for `sgf` is gone. If the frontend
    sends a legacy shape the request fails at parse time with a
    clear Pydantic error — which is the correct diagnostic, not a
    silent misbinding.

    Domain-specific grading configuration (KataGo visits, palette,
    gamma) travels inside `grading_parameter.data`. This DTO doesn't
    validate the blob's contents — it's the frontend's contract with
    the specific backend grading logic.
    """
    raw_content: str = Field(
        description=(
            "The raw domain content (SGF for Go, PGN for Chess, etc.). "
            "Normalized canonically by the configured PositionNormalizer "
            "before storage."
        ),
    )
    tags: List[str] = []

    parent_card_id: Optional[int] = None
    game_metadata: Optional[GameSourceCreate] = None

    @model_validator(mode="after")
    def check_source_mutually_exclusive(self) -> "CardCreate":
        has_parent = bool(self.parent_card_id)
        has_game = bool(self.game_metadata)
        if has_parent == has_game:
            raise ValueError(
                "Lineage violation: Must provide exactly one of "
                "'parent_card_id' (for branches) or 'game_metadata' (for roots)."
            )
        return self


class CardCreateResponse(BaseModel):
    """
    Strongly-typed response for POST /cards/. Replaces the prior
    Dict[str, Any], which provided no information to OpenAPI consumers
    (and therefore no information to any code-generated TypeScript
    client downstream — see item 30). Item 4.

    Per-user-id-enumeration design: ``card_id`` (the raw PK) is kept
    — allowlisted alongside the ``GET /cards/{card_id}`` path param,
    which the frontend addresses with this same value immediately
    after creation (`.claude/dispatch-reports/
    per-user-id-enumeration-design.md`, Decision 4). ``public_id``
    (the opaque reference handle) and ``display_ordinal`` (the
    per-user display value) are added alongside so a caller that
    wants to *display* "card N" doesn't need a follow-up round trip.
    """
    status: Literal["created"]
    card_id: int
    public_id: UUID
    display_ordinal: int


class ParentRefCardId(BaseModel):
    """
    One shape of ``POST /cards/batch``'s ``parent_ref``: the new
    card is a branch off an EXISTING card the caller owns (or is
    minting into for the first time via this same batch's tenancy
    boundary — an existing card by definition already belongs to
    some tenant).

    Tenancy: ``card_id`` is resolved against the same tenant-aware
    read Port ``CardService.create_card``'s parent-ownership
    precheck uses (item 14). A ``card_id`` that doesn't exist, or
    belongs to a different tenant, surfaces as the same
    ``CardNotFoundError`` -> 404 collapse (docs/notes/tenancy.md).
    """
    model_config = ConfigDict(extra="forbid")

    card_id: int


class ParentRefBatchIndex(BaseModel):
    """
    The other shape of ``POST /cards/batch``'s ``parent_ref``: the
    new card is a branch off an EARLIER member of this same batch.

    ``batch_index`` must satisfy ``0 <= batch_index < <this item's
    own index>`` — a forward reference (including the self-reference
    ``batch_index == own index``) is rejected with 422
    (``BatchIndexReferenceError``) naming both indices, per the
    ratified contract (ledger rows 884/885/886): a card cannot be a
    child of a card that hasn't been minted yet by this same
    request.
    """
    model_config = ConfigDict(extra="forbid")

    batch_index: int = Field(ge=0)


ParentRef = Union[ParentRefCardId, ParentRefBatchIndex]


class BatchCardItem(CardBase):
    """
    One member of a ``POST /cards/batch`` request. Same field shape
    as ``CardCreate`` except ``parent_card_id`` is replaced by
    ``parent_ref`` — a discriminated-by-shape union of "an existing
    card" (``{"card_id": ...}``) or "an earlier batch member"
    (``{"batch_index": ...}``) — so one wire shape covers both
    lineage sources the batch needs to express. ``parent_ref: null``
    together with ``game_metadata`` set mints a root, exactly as
    ``CardCreate``'s ``parent_card_id: null`` + ``game_metadata``
    does for the single-item endpoint.
    """
    raw_content: str = Field(
        description=(
            "The raw domain content (SGF for Go, PGN for Chess, etc.). "
            "Normalized canonically by the configured PositionNormalizer "
            "before storage."
        ),
    )
    tags: List[str] = []

    parent_ref: Optional[ParentRef] = None
    game_metadata: Optional[GameSourceCreate] = None

    @model_validator(mode="after")
    def check_source_mutually_exclusive(self) -> "BatchCardItem":
        has_parent = self.parent_ref is not None
        has_game = bool(self.game_metadata)
        if has_parent == has_game:
            raise ValueError(
                "Lineage violation: Must provide exactly one of "
                "'parent_ref' (for branches) or 'game_metadata' (for roots)."
            )
        return self


class CardBatchCreateRequest(BaseModel):
    """
    Request body shape for ``POST /cards/batch``. ``cards`` is an
    ordered list; each member's ``parent_ref.batch_index`` (when
    present) refers to this list's own indices.
    """
    model_config = ConfigDict(extra="forbid")

    cards: List[BatchCardItem]


class CardBatchCreateResponse(BaseModel):
    """
    Response body shape for ``POST /cards/batch``: the minted
    ``card_id``s, in request order. Per the ratified contract, this
    is deliberately the thin ``{"card_ids": [...]}`` shape — no
    per-member ``public_id`` / ``display_ordinal`` widening (unlike
    ``CardCreateResponse``); a caller that needs those follows up
    with ``GET /cards/{card_id}`` per id, same as any other
    already-known card id.
    """
    card_ids: List[int]


class GradingParameterData(BaseModel):
    """
    The opaque-but-partially-typed `data` blob inside
    ``grading_parameter``.

    Card-metadata inline-edit arc 2 (2026-05-13): the backend's
    contract over ``grading_parameter.data`` is exactly one key:
    ``gamma`` (consumed by ``ReviewService.process_review`` for the
    discounted-sum arithmetic). Every other key — ``analysis_config``,
    ``default_visits``, future additions — is frontend-defined and
    flows through unchanged. The status dispatch's Ask 3 records the
    reasoning.

    ``extra="allow"`` keeps those frontend-owned keys present in
    ``model_dump()``; ``model_dump(exclude_unset=True)`` returns only
    the keys the caller actually sent, which is what the adapter's
    JSON-merge-patch logic needs to merge with the stored ``data``.
    """
    model_config = ConfigDict(extra="allow")

    gamma: Optional[float] = Field(
        default=None,
        gt=0.0,
        lt=1.0,
        description=(
            "Discount factor for the geometric-sum review aggregation. "
            "Constrained to the open unit interval (0, 1). When absent, "
            "the service falls back to `config.SR_DEFAULT_GAMMA`."
        ),
    )


class GradingParameterPatch(BaseModel):
    """
    The ``grading_parameter`` wrapper sent on a PATCH body.

    Card-metadata inline-edit arc 2: ``data`` is the only key the
    wrapper admits at the wire level (``extra="forbid"`` rejects
    unknowns at the same level the API contracts about). The merge
    semantic is JSON-merge-patch at one level of nesting — see the
    status dispatch's "`grading_parameter` merge semantics" section
    and the adapter's ``update_card_metadata`` for the worked
    behaviour.
    """
    model_config = ConfigDict(extra="forbid")

    data: GradingParameterData


class CardPatch(BaseModel):
    """
    Request body shape for ``PATCH /cards/{card_id}``.

    Card-metadata inline-edit arc 2 (2026-05-13). The mutable subset
    is recorded in
    ``docs/dispatch/backend-to-frontend-card-metadata-inline-edit-status.md``
    (Ask 2 table). All fields are optional; ``extra="forbid"`` rejects
    unknown top-level keys with a structured 422 (ADR-0002 — no silent
    coercion at the wire boundary).

    Semantics per field:

    - ``tags``: full replacement when present. ``[]`` wipes all tags;
      ``None`` (or absent) leaves them untouched.
    - ``num_moves``: direct overwrite. The Ebisu prior is NOT
      automatically reset — the caller pairs this with
      ``reset_prior=True`` when starting over is intended.
    - ``suspended``: direct overwrite.
    - ``grading_parameter``: JSON-merge-patch at the ``data`` key
      level. Keys present in the patch's ``data`` overwrite the
      stored same-named keys; absent keys are preserved.
    - ``reset_prior``: explicit opt-in to reset ``(α, β, t)`` to
      ``config.EBISU_DEFAULT_MODEL``, set ``last_reviewed_at`` to
      NULL, and ``num_reviews`` to 0. Independent of ``num_moves``
      — settable on its own when the user decides the prior is
      corrupted. Default false.
    """
    model_config = ConfigDict(extra="forbid")

    tags: Optional[List[str]] = None
    num_moves: Optional[int] = Field(default=None, gt=0)
    suspended: Optional[bool] = None
    grading_parameter: Optional[GradingParameterPatch] = None
    reset_prior: bool = False


class CardHashEntry(BaseModel):
    """
    One row of ``GET /cards/hashes``'s response: the pairing between
    a position's content hash and the caller's card id at that
    position.

    Card-position-annotations boot-time hydrate (see
    ``.claude/dispatch-reports/card-position-annotations-design.md``
    §3, "Recommend (b)"): the SPA's `known-positions` state module
    fills incidentally today, via `mapToReviewCard` on every card
    fetch (`content_hash` alone, widened onto `CardWithRecall` in
    Stage A). This DTO adds the ``card_id`` leg so a single bulk
    fetch at boot/login can populate the full
    `ContentHash -> CardId` map without waiting on incidental
    navigation — the completeness guarantee §3 calls out as
    ``GET /cards/hashes``'s reason to exist over relying on what's
    already loaded.

    ``content_hash`` is the lowercase-hex SHA-256 digest, same
    representation and equality contract as
    `PositionHashResponse.content_hash` (schemas/positions.py) and
    `CardWithRecall.content_hash` — a client can compare all three
    with plain string equality. ``card_id`` is the raw PK, matching
    `CardCreateResponse.card_id` and every other route that
    addresses a card by its internal id (per-user-id-enumeration
    Decision 4 allowlists this value).
    """

    content_hash: str = Field(
        description="Lowercase-hex SHA-256 digest of the position's normalized content.",
    )
    card_id: int = Field(
        description="The internal id of the caller's card at this position.",
    )


class ReviewRequest(BaseModel):
    scores: List[float] = Field(
        ..., description="Float scores for each move [0.0 - 1.0]"
    )
    # datetime.utcnow() is deprecated in Python 3.12 and returns a naive
    # datetime, which the rest of the codebase has to special-case via
    # tzinfo checks. Producing tz-aware UTC at the boundary eliminates
    # that ritual. Item 3.
    timestamp: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc)
    )


class ReviewScoreResponse(BaseModel):
    """
    Aggregate for one completed review attempt. The threshold-bearing
    quantity is visit_ratio = discounted / n_eff; both terms are
    emitted so the client can display the actual weighted total and its
    effective maximum rather than a context-free percentage.
    """

    finished: Literal[True]
    acc: float = Field(ge=0.0, le=1.0)
    discounted: float = Field(ge=0.0)
    visit_ratio: float = Field(ge=0.0, le=1.0)
    n_eff: float = Field(gt=0.0)
