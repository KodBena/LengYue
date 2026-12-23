"""repositories/backup_restore_roots.py

Own Library-root relationship classification, planning, and tenant preflights.
The closed plan and mode types are the proof consumed by Cards/Library adapters.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from enum import Enum
from types import MappingProxyType
from typing import Literal
from uuid import UUID

from sqlalchemy import select

from db.schema import card, card_source, game_source
from domain.backup_archive import LibraryRootSource
from domain.backup_restore import ValidatedArchiveUnits
from repositories.backup_restore_support import library_id_map
from repositories.backup_restore_transaction import RestoreTransactionSession


__all__ = [
    "ExplicitlyDetachedLibraryRoot",
    "LibraryRestoreCardMode",
    "LibraryRootDisposition",
    "LibraryRootReference",
    "LibraryRootRestorePlan",
    "LibraryRootRestorePolicy",
    "MatchedLibraryRoot",
    "PreserveExistingCards",
    "ReplaceCardsFromArchive",
    "archive_library_root_references",
    "assert_library_root_plan_matches",
    "assert_library_root_plan_targets",
    "build_library_root_restore_plan",
    "existing_library_root_rows",
    "preflight_archived_library_roots",
    "preflight_existing_library_roots",
]


class LibraryRootRestorePolicy(Enum):
    """Policy when a Library-root reference has no target game in the restore set."""

    REQUIRE_MATCHING_LIBRARY = "require-matching-library"
    ALLOW_DETACHMENT = "allow-detachment"


@dataclass(frozen=True)
class LibraryRootReference:
    card_public_id: UUID
    client_game_id: UUID


@dataclass(frozen=True)
class MatchedLibraryRoot:
    card_public_id: UUID
    client_game_id: UUID
    kind: Literal["matched"] = field(default="matched", init=False)


@dataclass(frozen=True)
class ExplicitlyDetachedLibraryRoot:
    card_public_id: UUID
    client_game_id: UUID
    kind: Literal["explicitly_detached"] = field(
        default="explicitly_detached", init=False,
    )


LibraryRootDisposition = MatchedLibraryRoot | ExplicitlyDetachedLibraryRoot


@dataclass(frozen=True, init=False)
class LibraryRootRestorePlan:
    """Closed classification of every Library root considered by one restore."""

    dispositions: Mapping[UUID, LibraryRootDisposition]

    @classmethod
    def _from_validated(
        cls, dispositions: Mapping[UUID, LibraryRootDisposition],
    ) -> LibraryRootRestorePlan:
        plan = object.__new__(cls)
        object.__setattr__(
            plan, "dispositions", MappingProxyType(dict(dispositions)),
        )
        return plan

    @property
    def permitted_detachments(self) -> tuple[ExplicitlyDetachedLibraryRoot, ...]:
        return tuple(
            disposition
            for disposition in self.dispositions.values()
            if isinstance(disposition, ExplicitlyDetachedLibraryRoot)
        )


@dataclass(frozen=True)
class ReplaceCardsFromArchive:
    """The selected restore will replace the target tenant's Cards unit."""

    kind: Literal["replace_cards_from_archive"] = field(
        default="replace_cards_from_archive", init=False,
    )


@dataclass(frozen=True)
class PreserveExistingCards:
    """Cards stay in place; their Library roots must be reattached by this plan."""

    library_root_plan: LibraryRootRestorePlan
    kind: Literal["preserve_existing_cards"] = field(
        default="preserve_existing_cards", init=False,
    )


LibraryRestoreCardMode = ReplaceCardsFromArchive | PreserveExistingCards


def archive_library_root_references(
    archive_units: ValidatedArchiveUnits,
) -> tuple[LibraryRootReference, ...]:
    return tuple(
        LibraryRootReference(item.public_id, item.source.client_game_id)
        for item in archive_units.require_cards().snapshots
        if isinstance(item.source, LibraryRootSource)
    )

def build_library_root_restore_plan(
    references: Iterable[LibraryRootReference],
    available_client_game_ids: Iterable[UUID],
    *,
    policy: LibraryRootRestorePolicy,
) -> LibraryRootRestorePlan:
    """Classify every root before replacement writes; no implicit detachment."""
    if not isinstance(policy, LibraryRootRestorePolicy):
        raise TypeError(
            f"unhandled Library-root restore policy: {type(policy).__name__}"
        )

    candidates = tuple(references)
    if len({item.card_public_id for item in candidates}) != len(candidates):
        raise ValueError(
            "Library-root restore candidates contain duplicate card public IDs"
        )

    available = frozenset(available_client_game_ids)
    missing = tuple(
        item for item in candidates if item.client_game_id not in available
    )
    if missing and policy is LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY:
        sample = [
            f"card {item.card_public_id} -> game {item.client_game_id}"
            for item in missing[:5]
        ]
        raise ValueError(
            "restore would detach card Library roots because their game sources "
            "are absent from the selected or target Library; sample references: "
            f"{sample}. Re-run with --allow-detached-library-roots only when "
            "that detachment is intentional."
        )

    dispositions: dict[UUID, LibraryRootDisposition] = {}
    missing_card_ids = {item.card_public_id for item in missing}
    for item in candidates:
        disposition: LibraryRootDisposition
        if item.card_public_id in missing_card_ids:
            disposition = ExplicitlyDetachedLibraryRoot(
                item.card_public_id, item.client_game_id,
            )
        else:
            disposition = MatchedLibraryRoot(
                item.card_public_id, item.client_game_id,
            )
        dispositions[item.card_public_id] = disposition
    return LibraryRootRestorePlan._from_validated(dispositions)


def assert_library_root_plan_matches(
    plan: LibraryRootRestorePlan,
    references: Iterable[LibraryRootReference],
) -> None:
    expected = tuple(references)
    planned = tuple(
        LibraryRootReference(item.card_public_id, item.client_game_id)
        for item in plan.dispositions.values()
    )
    if (
        len(expected) != len(planned)
        or set(expected) != set(planned)
        or set(plan.dispositions) != {item.card_public_id for item in planned}
        or len(plan.dispositions) != len(planned)
    ):
        raise ValueError(
            "Library-root restore plan does not describe the exact roots "
            "that are about to be replaced"
        )


def assert_library_root_plan_targets(
    plan: LibraryRootRestorePlan,
    available_client_game_ids: Iterable[UUID],
) -> None:
    available = frozenset(available_client_game_ids)
    mismatched: list[str] = []
    for disposition in plan.dispositions.values():
        is_available = disposition.client_game_id in available
        is_matched = isinstance(disposition, MatchedLibraryRoot)
        if is_available != is_matched:
            mismatched.append(
                f"card {disposition.card_public_id} -> game "
                f"{disposition.client_game_id}"
            )
    if mismatched:
        raise ValueError(
            "Library-root restore preflight no longer matches the replacement "
            f"Library identity set; sample references: {mismatched[:5]}"
        )


async def existing_library_root_rows(
    session: RestoreTransactionSession, user_id: int,
) -> list[tuple[int, UUID, UUID, bool]]:
    rows = (await session.execute(
        select(
            card_source.c.card_id,
            card.c.public_id,
            game_source.c.client_game_id,
            card_source.c.is_primary_source,
        )
        .select_from(
            card_source.join(card, card_source.c.card_id == card.c.id)
            .join(game_source, card_source.c.game_source_id == game_source.c.id)
        )
        .where(card.c.user_id == user_id)
    )).all()
    return [
        (
            int(row.card_id), row.public_id, row.client_game_id,
            row.is_primary_source,
        )
        for row in rows
    ]


async def preflight_archived_library_roots(
    session: RestoreTransactionSession,
    user_id: int,
    archive_units: ValidatedArchiveUnits,
    *,
    policy: LibraryRootRestorePolicy,
) -> LibraryRootRestorePlan:
    library_ids = await library_id_map(session, user_id)
    return build_library_root_restore_plan(
        archive_library_root_references(archive_units),
        library_ids.keys(),
        policy=policy,
    )

async def preflight_existing_library_roots(
    session: RestoreTransactionSession,
    user_id: int,
    archive_units: ValidatedArchiveUnits,
    *,
    policy: LibraryRootRestorePolicy,
) -> LibraryRootRestorePlan:
    archive_unit = archive_units.require_library()
    existing_links = await existing_library_root_rows(session, user_id)
    references = (
        LibraryRootReference(card_public_id, client_game_id)
        for _, card_public_id, client_game_id, _ in existing_links
    )
    return build_library_root_restore_plan(
        references,
        (item.client_game_id for item in archive_unit.snapshots),
        policy=policy,
    )
