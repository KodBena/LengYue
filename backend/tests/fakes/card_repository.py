"""
tests/fakes/card_repository.py

In-memory fake satisfying both ``CardRepositoryPort`` (read) and
``CardWriteRepositoryPort`` (write). Mirrors the production
``CardRepository`` adapter's responsibility: one object backs both
Port surfaces because the underlying persistence resource (the card
table family) is one resource.

State held in plain Python:

  - ``cards``: ``{card_id: Card}``.
  - ``positions``: ``{content_hash: position_id}``.
  - ``game_sources``: ``{game_source_id: dict}`` keyed by id;
    plus a side-index ``client_id_to_gs`` keyed on
    ``(user_id, client_game_id)`` for the dedup path.
  - ``card_sources``: ``{card_id: (parent_card_id, game_source_id)}``.
  - ``tags``: ``{card_id: list[str]}``. ``attach_tags`` writes here;
    ``get_card_by_id`` reads from here to populate ``Card.tags``
    (card-metadata inline-edit arc 1, 2026-05-13).
  - ``user_id_by_card``: ``{card_id: user_id}`` so the read path
    enforces the tenancy filter without a SQL JOIN.

Tenancy is honored: ``get_card_by_id`` returns ``None`` for
cross-tenant ids, ``update_card_model`` is a no-op for cross-tenant
updates. Both behaviours match the production adapter's fused-WHERE
filter.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID, uuid4

from core.config import config
from domain.auth import UserId
from domain.card import Card
from domain.normalizer import CanonicalPosition
from domain.card_source import (
    BranchCardSourceLink,
    CardSourceLink,
    DetachedCardSourceLink,
    LibraryCardSourceLink,
)
from schemas.card import CardPatch


class FakeCardRepository:
    """
    Structural match for ``CardRepositoryPort`` ∪ ``CardWriteRepositoryPort``.

    A test wires it into a service like:

        repo = FakeCardRepository()
        svc = CardService(repository=repo, normalizer=..., read_repository=repo)

    To pre-seed cards (e.g. so a parent-ownership precheck succeeds),
    use ``seed_card`` — the dedicated test helper avoids replicating
    the full insert dance every time.
    """

    def __init__(self) -> None:
        self.cards: Dict[int, Card] = {}
        self.user_id_by_card: Dict[int, int] = {}
        self.positions: Dict[bytes, int] = {}
        self.canonical_by_position: Dict[int, str] = {}
        # content_hash Stage A: mirrors canonical_by_position, keyed the
        # other direction, so insert_card can populate Card.content_hash
        # without a reverse scan of self.positions.
        self.hash_by_position: Dict[int, bytes] = {}
        self.game_sources: Dict[int, Dict[str, Any]] = {}
        self.client_id_to_gs: Dict[Tuple[int, UUID], int] = {}
        self.card_sources: Dict[int, Tuple[Optional[int], Optional[int]]] = {}
        self.tags: Dict[int, List[str]] = {}

        self._next_card_id = 1
        self._next_position_id = 1
        self._next_game_source_id = 1
        # Per-user-id-enumeration design: fake stand-in for the
        # production `user_display_counters` atomic increment, keyed
        # per user_id since a service test may seed cards/game_sources
        # across more than one tenant.
        self._next_card_ordinal: Dict[int, int] = {}
        self._next_game_ordinal: Dict[int, int] = {}

    def _next_ordinal(self, counters: Dict[int, int], user_id: int) -> int:
        n = counters.get(user_id, 0) + 1
        counters[user_id] = n
        return n

    # ─── Test helpers ──────────────────────────────────────────────────────

    def seed_card(
        self,
        *,
        user_id: int,
        canonical_content: str = "(;FF[4]SZ[19])",
        content_hash: Optional[bytes] = None,
        parent_card_id: Optional[int] = None,
        alpha: float = 3.0,
        beta: float = 3.0,
        t: float = 1.0,
        num_moves: int = 5,
        num_reviews: int = 0,
        suspended: bool = False,
        last_reviewed_at: Optional[datetime] = None,
        creation_date: Optional[datetime] = None,
        grading_parameter: Optional[Dict[str, Any]] = None,
    ) -> int:
        """
        Insert a card directly. Returns the new card id. Useful for
        preconditions in service tests (e.g. seeding a parent that
        ``CardService.create_card`` checks ownership against).

        ``content_hash`` defaults to the SHA-256 digest of
        ``canonical_content`` — the same dedup-hash shape the real
        ``SgfNormalizer`` produces — so callers that don't care about
        the hash's exact value still get a Card that round-trips
        through the (now-required) field.
        """
        card_id = self._next_card_id
        self._next_card_id += 1
        resolved_hash = content_hash or hashlib.sha256(
            canonical_content.encode()
        ).digest()
        self.cards[card_id] = Card(
            id=card_id,
            num_moves=num_moves,
            alpha=alpha,
            beta=beta,
            t=t,
            last_reviewed_at=last_reviewed_at,
            creation_date=creation_date or datetime.now(timezone.utc),
            num_reviews=num_reviews,
            suspended=suspended,
            grading_parameter=grading_parameter,
            canonical_content=canonical_content,
            content_hash=resolved_hash,
            card_source_id=parent_card_id,
            public_id=uuid4(),
            display_ordinal=self._next_ordinal(self._next_card_ordinal, user_id),
        )
        self.user_id_by_card[card_id] = user_id
        self.card_sources[card_id] = (parent_card_id, None)
        return card_id

    # ─── CardRepositoryPort (read) ─────────────────────────────────────────

    async def get_card_by_id(
        self, card_id: int, *, user_id: UserId
    ) -> Optional[Card]:
        card = self.cards.get(card_id)
        if card is None:
            return None
        if self.user_id_by_card.get(card_id) != int(user_id):
            return None
        # Card-metadata inline-edit arc 1: surface tags via the side
        # store. Production adapter does this via a second SELECT; the
        # fake hangs the same projection off attach_tags' bookkeeping.
        # `attach_tags` already maintains a sorted list, so the fake's
        # alphabetical-order invariant matches the adapter's
        # ORDER BY tag.name shape.
        return card.model_copy(update={"tags": list(self.tags.get(card_id, []))})

    async def update_card_model(
        self,
        card_id: int,
        new_model: Tuple[float, float, float],
        *,
        user_id: UserId,
    ) -> None:
        card = self.cards.get(card_id)
        if card is None:
            return
        if self.user_id_by_card.get(card_id) != int(user_id):
            # Cross-tenant: no-op, matching the adapter's WHERE filter.
            return
        alpha, beta, t = new_model
        # Card is frozen — reconstruct.
        self.cards[card_id] = card.model_copy(
            update={
                "alpha": alpha,
                "beta": beta,
                "t": t,
                "last_reviewed_at": datetime.now(timezone.utc),
                "num_reviews": card.num_reviews + 1,
            }
        )

    # ─── CardWriteRepositoryPort (write) ───────────────────────────────────

    async def get_or_create_position(self, *, position: CanonicalPosition) -> int:
        if position.content_hash in self.positions:
            return self.positions[position.content_hash]
        pid = self._next_position_id
        self._next_position_id += 1
        self.positions[position.content_hash] = pid
        self.canonical_by_position[pid] = position.canonical_content
        self.hash_by_position[pid] = position.content_hash
        return pid

    async def insert_card(
        self,
        *,
        num_moves: int,
        model: Tuple[float, float, float],
        user_id: int,
        grading_parameter: Optional[Dict[str, Any]],
        position_id: int,
    ) -> int:
        alpha, beta, t = model
        card_id = self._next_card_id
        self._next_card_id += 1
        self.cards[card_id] = Card(
            id=card_id,
            num_moves=num_moves,
            alpha=alpha,
            beta=beta,
            t=t,
            last_reviewed_at=None,
            creation_date=datetime.now(timezone.utc),
            num_reviews=0,
            suspended=False,
            grading_parameter=grading_parameter,
            canonical_content=self.canonical_by_position[position_id],
            content_hash=self.hash_by_position[position_id],
            card_source_id=None,
            public_id=uuid4(),
            display_ordinal=self._next_ordinal(self._next_card_ordinal, int(user_id)),
        )
        self.user_id_by_card[card_id] = int(user_id)
        return card_id

    async def insert_game_source(
        self,
        *,
        position_id: int,
        user_id: UserId,
        player_white: Optional[str],
        player_black: Optional[str],
        description: Optional[str],
        raw_content: str,
    ) -> int:
        gs_id = self._next_game_source_id
        self._next_game_source_id += 1
        self.game_sources[gs_id] = {
            "position_id": position_id,
            "user_id": int(user_id),
            "player_white": player_white,
            "player_black": player_black,
            "description": description,
            "raw_content": raw_content,
            # Per-user-id-enumeration design: always minted now (the
            # "may be None" exception is closed).
            "client_game_id": uuid4(),
            "display_ordinal": self._next_ordinal(self._next_game_ordinal, int(user_id)),
        }
        return gs_id

    async def get_or_create_game_source_by_client_id(
        self,
        *,
        client_game_id: UUID,
        position_id: int,
        user_id: UserId,
        player_white: Optional[str],
        player_black: Optional[str],
        description: Optional[str],
        raw_content: str,
    ) -> int:
        key = (int(user_id), client_game_id)
        if key in self.client_id_to_gs:
            # First-mint-wins: existing metadata preserved.
            return self.client_id_to_gs[key]
        gs_id = self._next_game_source_id
        self._next_game_source_id += 1
        self.game_sources[gs_id] = {
            "position_id": position_id,
            "user_id": int(user_id),
            "player_white": player_white,
            "player_black": player_black,
            "description": description,
            "raw_content": raw_content,
            "client_game_id": client_game_id,
            "display_ordinal": self._next_ordinal(self._next_game_ordinal, int(user_id)),
        }
        self.client_id_to_gs[key] = gs_id
        return gs_id

    async def link_source(
        self,
        *,
        card_id: int,
        source: CardSourceLink,
    ) -> None:
        if isinstance(source, BranchCardSourceLink):
            parent_card_id, game_source_id = source.parent_card_id, None
        elif isinstance(source, LibraryCardSourceLink):
            parent_card_id, game_source_id = None, source.game_source_id
        elif isinstance(source, DetachedCardSourceLink):
            parent_card_id, game_source_id = None, None
        else:
            raise TypeError(f"unhandled card source link: {type(source).__name__}")
        self.card_sources[card_id] = (parent_card_id, game_source_id)
        if parent_card_id is not None:
            existing = self.cards[card_id]
            self.cards[card_id] = existing.model_copy(
                update={"card_source_id": parent_card_id}
            )

    async def attach_tags(
        self,
        card_id: int,
        tag_names: List[str],
    ) -> None:
        if not tag_names:
            return
        existing = set(self.tags.get(card_id, []))
        for name in tag_names:
            existing.add(name)
        self.tags[card_id] = sorted(existing)

    async def update_card_metadata(
        self,
        card_id: int,
        patch: CardPatch,
        *,
        user_id: UserId,
    ) -> Optional[Card]:
        """
        Card-metadata inline-edit arc 2 (2026-05-13). Behavioural
        mirror of ``CardRepository.update_card_metadata`` over the
        fake's in-memory state.

        Same five-step shape as the adapter — existence check, field
        updates, grading_parameter merge, tag replacement, return
        the post-mutation Card. ``None`` on cross-tenant /
        non-existent so the service's ``CardNotFoundError``
        translation fires symmetrically against fake or real.
        """
        if card_id not in self.cards:
            return None
        if self.user_id_by_card.get(card_id) != int(user_id):
            return None

        existing = self.cards[card_id]
        updates: Dict[str, Any] = {}

        if patch.num_moves is not None:
            updates["num_moves"] = patch.num_moves
        if patch.suspended is not None:
            updates["suspended"] = patch.suspended
        if patch.reset_prior:
            a, b, t = config.EBISU_DEFAULT_MODEL
            updates["alpha"] = a
            updates["beta"] = b
            updates["t"] = t
            updates["last_reviewed_at"] = None
            updates["num_reviews"] = 0

        if patch.grading_parameter is not None:
            patch_data = patch.grading_parameter.data.model_dump(
                exclude_unset=True
            )
            stored_gp = existing.grading_parameter or {}
            stored_data = stored_gp.get("data", {}) or {}
            merged_data = {**stored_data, **patch_data}
            updates["grading_parameter"] = {**stored_gp, "data": merged_data}

        if updates:
            self.cards[card_id] = existing.model_copy(update=updates)

        if patch.tags is not None:
            if patch.tags:
                self.tags[card_id] = sorted(set(patch.tags))
            else:
                self.tags.pop(card_id, None)

        return await self.get_card_by_id(card_id, user_id=user_id)
