"""backend/repositories/backup_restore_repository.py

Transactional restoration of independently selected study units.
When Cards and Library are both selected, Library is restored first so
card roots bind directly to the replacement game's stable identity map.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from enum import Enum
from types import MappingProxyType
from typing import AsyncIterator, Literal, NewType
from uuid import UUID

from sqlalchemy import delete, insert, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import database_snapshot_transaction

from db.schema import (
    analysis_bundles,
    card,
    card_source,
    card_tag,
    documents,
    game_source,
    normalized_position,
    tag,
    user_display_counters,
)
from domain.backup_archive import (
    AnalysisBundleSnapshot,
    BranchSource,
    CardSnapshot,
    CardsUnitMetadata,
    DetachedRootSource,
    LibraryRootSource,
    LibrarySnapshot,
    LibraryUnitMetadata,
    PositionSnapshot,
    WorkspaceDocumentSnapshot,
    WorkspaceUnitMetadata,
)
from domain.workspace_card_ids import (
    remap_workspace_card_ids,
    restore_workspace_card_ids,
    workspace_card_id_references,
    workspace_card_public_id_references,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)


RestoreTransactionSession = NewType("RestoreTransactionSession", AsyncSession)


@asynccontextmanager
async def restore_transaction(
    session: AsyncSession,
) -> AsyncIterator[RestoreTransactionSession]:
    """Own one stable target snapshot across restore preflights and writes.

    A restore session can only be obtained after the shared database boundary
    has established SQLite's physical read transaction or PostgreSQL's
    REPEATABLE READ transaction.
    """
    async with database_snapshot_transaction(session) as snapshot:
        yield RestoreTransactionSession(snapshot)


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
    snapshots: Iterable[CardSnapshot],
) -> tuple[LibraryRootReference, ...]:
    return tuple(
        LibraryRootReference(item.public_id, item.source.client_game_id)
        for item in snapshots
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


def _assert_library_root_plan_matches(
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


def _assert_library_root_plan_targets(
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


async def _existing_library_root_rows(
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
    snapshots: list[CardSnapshot],
    *,
    policy: LibraryRootRestorePolicy,
) -> LibraryRootRestorePlan:
    library_ids = await _library_id_map(session, user_id)
    return build_library_root_restore_plan(
        archive_library_root_references(snapshots),
        library_ids.keys(),
        policy=policy,
    )


async def preflight_existing_library_roots(
    session: RestoreTransactionSession,
    user_id: int,
    snapshots: list[LibrarySnapshot],
    *,
    policy: LibraryRootRestorePolicy,
) -> LibraryRootRestorePlan:
    existing_links = await _existing_library_root_rows(session, user_id)
    references = (
        LibraryRootReference(card_public_id, client_game_id)
        for _, card_public_id, client_game_id, _ in existing_links
    )
    return build_library_root_restore_plan(
        references,
        (item.client_game_id for item in snapshots),
        policy=policy,
    )


async def _position_id(
    session: RestoreTransactionSession, snapshot: PositionSnapshot | None,
) -> int | None:
    if snapshot is None:
        return None
    digest = bytes.fromhex(snapshot.content_hash)
    row = (await session.execute(
        select(normalized_position.c.id, normalized_position.c.canonical_content)
        .where(normalized_position.c.content_hash == digest)
    )).first()
    if row is not None:
        if row.canonical_content != snapshot.canonical_content:
            raise ValueError(
                "content-hash collision: target normalized_position has "
                "different canonical content"
            )
        return int(row.id)
    result = await session.execute(
        insert(normalized_position).values(
            content_hash=digest, canonical_content=snapshot.canonical_content,
        ).returning(normalized_position.c.id)
    )
    return int(result.scalar_one())


async def _set_display_counters(
    session: RestoreTransactionSession,
    user_id: int,
    *,
    next_card_ordinal: int | None = None,
    next_game_ordinal: int | None = None,
) -> None:
    current = (await session.execute(
        select(
            user_display_counters.c.next_card_ordinal,
            user_display_counters.c.next_game_ordinal,
        ).where(user_display_counters.c.user_id == user_id)
    )).first()
    if current is None:
        await session.execute(insert(user_display_counters).values(
            user_id=user_id,
            next_card_ordinal=next_card_ordinal or 0,
            next_game_ordinal=next_game_ordinal or 0,
        ))
        return
    values: dict[str, int] = {}
    if next_card_ordinal is not None:
        values["next_card_ordinal"] = next_card_ordinal
    if next_game_ordinal is not None:
        values["next_game_ordinal"] = next_game_ordinal
    if values:
        await session.execute(
            update(user_display_counters)
            .where(user_display_counters.c.user_id == user_id)
            .values(**values)
        )


async def _reject_cross_tenant_card_dependants(
    session: RestoreTransactionSession, user_id: int, *, cards: bool, library: bool,
) -> None:
    clauses: list[str] = []
    if cards:
        clauses.append("""
            cs.card_source_id IN (SELECT id FROM card WHERE user_id = :user_id)
        """)
    if library:
        clauses.append("""
            cs.game_source_id IN (
                SELECT id FROM game_source WHERE user_id = :user_id
            )
        """)
    if not clauses:
        return
    predicate = " OR ".join(clauses)
    result = await session.execute(text(f"""
        SELECT cs.card_id
        FROM card_source cs
        JOIN card child ON child.id = cs.card_id
        WHERE child.user_id <> :user_id AND ({predicate})
        LIMIT 5
    """), {"user_id": user_id})
    offenders = [row[0] for row in result.fetchall()]
    if offenders:
        raise ValueError(
            "restore would mutate another tenant's source relationships; "
            f"sample child card IDs: {offenders}"
        )


async def _library_id_map(session: RestoreTransactionSession, user_id: int) -> dict[UUID, int]:
    rows = (await session.execute(
        select(game_source.c.client_game_id, game_source.c.id)
        .where(game_source.c.user_id == user_id)
    )).all()
    return {row.client_game_id: int(row.id) for row in rows}


async def restore_cards(
    session: RestoreTransactionSession,
    user_id: int,
    snapshots: list[CardSnapshot],
    metadata: CardsUnitMetadata,
    *,
    workspace_is_being_restored: bool,
    library_root_plan: LibraryRootRestorePlan,
) -> dict[UUID, int]:
    workspace_contract = load_workspace_document_contract()
    if metadata.next_card_ordinal < max(
        (item.display_ordinal for item in snapshots), default=0
    ):
        raise ValueError("Cards counter is lower than a card display_ordinal")
    parents: dict[UUID, UUID] = {}
    public_ids = {item.public_id for item in snapshots}
    if len(public_ids) != len(snapshots):
        raise ValueError("Cards unit contains duplicate public_id values")
    for item in snapshots:
        if isinstance(item.source, BranchSource):
            parent_id = item.source.parent_public_id
            if parent_id not in public_ids:
                raise ValueError(
                    f"branch parent {parent_id} is absent from Cards unit"
                )
            parents[item.public_id] = parent_id
    resolved: set[UUID] = set()
    for start_id in parents:
        path: set[UUID] = set()
        current_id = start_id
        while current_id in parents and current_id not in resolved:
            if current_id in path:
                raise ValueError("Cards unit contains a source cycle")
            path.add(current_id)
            current_id = parents[current_id]
        resolved.update(path)
    if len({item.display_ordinal for item in snapshots}) != len(snapshots):
        raise ValueError("Cards unit contains duplicate display ordinals")
    # When Workspace is not selected, its live numeric CardIds still need
    # rebinding before replacement of Cards. Preflight every reference before
    # deleting anything, so missing cards cannot silently point elsewhere.
    current_id_to_public_id: dict[int, UUID] = {}
    active_workspace_data: dict | None = None
    if not workspace_is_being_restored:
        current_cards = (await session.execute(
            select(card.c.id, card.c.public_id).where(card.c.user_id == user_id)
        )).all()
        current_id_to_public_id = {
            int(row.id): row.public_id for row in current_cards
        }
        active_workspace_data = await session.scalar(
            select(documents.c.data).where(
                documents.c.user_id == user_id,
                documents.c.key == workspace_contract.active_workspace_document_key,
            )
        )
        if active_workspace_data is not None:
            references = workspace_card_id_references(
                active_workspace_data, contract=workspace_contract,
            )
            unknown_current_ids = set(references) - current_id_to_public_id.keys()
            if unknown_current_ids:
                raise ValueError(
                    "current Workspace references cards absent from the target "
                    f"Cards table: {sorted(unknown_current_ids)[:10]}"
                )
            archive_public_ids = {item.public_id for item in snapshots}
            missing_archive_cards = {
                current_id_to_public_id[source_id] for source_id in references
            } - archive_public_ids
            if missing_archive_cards:
                raise ValueError(
                    "Cards-only restore would remove cards still referenced by "
                    "the active Workspace; include Workspace in the restore or "
                    "use an archive containing those cards. Missing public IDs: "
                    f"{sorted(str(item) for item in missing_archive_cards)[:10]}"
                )

    await _reject_cross_tenant_card_dependants(
        session, user_id, cards=True, library=False,
    )
    foreign_public_ids = (
        await session.scalars(
            select(card.c.public_id).where(
                card.c.public_id.in_(public_ids),
                card.c.user_id != user_id,
            )
        )
    ).all()
    if foreign_public_ids:
        raise ValueError(
            "Cards unit contains public_id values already owned by another tenant; "
            f"sample IDs: {foreign_public_ids[:5]}"
        )
    library_ids = await _library_id_map(session, user_id)
    _assert_library_root_plan_matches(
        library_root_plan, archive_library_root_references(snapshots),
    )
    _assert_library_root_plan_targets(library_root_plan, library_ids.keys())

    await session.execute(delete(card).where(card.c.user_id == user_id))

    card_ids: dict[UUID, int] = {}
    for item in snapshots:
        position_id = await _position_id(session, item.position)
        result = await session.execute(
            insert(card).values(
                num_moves=item.num_moves, alpha=item.alpha, beta=item.beta,
                t=item.t, last_reviewed_at=item.last_reviewed_at,
                num_reviews=item.num_reviews, suspended=item.suspended,
                user_id=user_id, creation_date=item.creation_date,
                grading_parameter=item.grading_parameter,
                normalized_position_id=position_id,
                public_id=item.public_id, display_ordinal=item.display_ordinal,
            ).returning(card.c.id)
        )
        card_ids[item.public_id] = int(result.scalar_one())

    if active_workspace_data is not None:
        remapped_workspace = remap_workspace_card_ids(
            active_workspace_data,
            current_id_to_public_id,
            {public_id: card_id for public_id, card_id in card_ids.items()},
            contract=workspace_contract,
        )
        await session.execute(
            update(documents)
            .where(
                documents.c.user_id == user_id,
                documents.c.key == workspace_contract.active_workspace_document_key,
            )
            .values(data=remapped_workspace)
        )

    for item in snapshots:
        source = item.source
        parent_id = None
        game_id = None
        if isinstance(source, BranchSource):
            parent_id = card_ids.get(source.parent_public_id)
            if parent_id is None:
                raise ValueError(
                    f"branch parent {source.parent_public_id} is absent from Cards unit"
                )
            if source.parent_public_id == item.public_id:
                raise ValueError("card cannot be its own source parent")
        elif isinstance(source, LibraryRootSource):
            disposition = library_root_plan.dispositions[item.public_id]
            if isinstance(disposition, MatchedLibraryRoot):
                game_id = library_ids[disposition.client_game_id]
            elif isinstance(disposition, ExplicitlyDetachedLibraryRoot):
                game_id = None
            else:
                raise TypeError(
                    f"unhandled Library-root disposition: {type(disposition).__name__}"
                )
        elif not isinstance(source, DetachedRootSource):
            raise TypeError(f"unhandled card source variant: {type(source).__name__}")
        await session.execute(insert(card_source).values(
            card_id=card_ids[item.public_id],
            card_source_id=parent_id,
            game_source_id=game_id,
            is_primary_source=source.is_primary_source,
            created_at=source.created_at,
        ))

    for item in snapshots:
        card_id = card_ids[item.public_id]
        for name in item.tags:
            tag_id = await session.scalar(
                select(tag.c.id).where(tag.c.name == name)
            )
            if tag_id is None:
                tag_id = await session.scalar(
                    insert(tag).values(name=name).returning(tag.c.id)
                )
            await session.execute(insert(card_tag).values(
                card_id=card_id, tag_id=int(tag_id),
            ))

    await _set_display_counters(
        session, user_id, next_card_ordinal=metadata.next_card_ordinal,
    )
    return card_ids


async def restore_library(
    session: RestoreTransactionSession,
    user_id: int,
    snapshots: list[LibrarySnapshot],
    metadata: LibraryUnitMetadata,
    *,
    card_mode: LibraryRestoreCardMode,
) -> dict[UUID, int]:
    if metadata.next_game_ordinal < max(
        (item.display_ordinal for item in snapshots), default=0
    ):
        raise ValueError("Library counter is lower than a game display_ordinal")
    if len({item.client_game_id for item in snapshots}) != len(snapshots):
        raise ValueError("Library unit contains duplicate client_game_id values")
    if len({item.display_ordinal for item in snapshots}) != len(snapshots):
        raise ValueError("Library unit contains duplicate display ordinals")
    await _reject_cross_tenant_card_dependants(
        session, user_id, cards=False, library=True,
    )

    existing_links: list[tuple[int, UUID, UUID, bool]] = []
    if isinstance(card_mode, PreserveExistingCards):
        existing_root_plan = card_mode.library_root_plan
        existing_links = await _existing_library_root_rows(session, user_id)
        _assert_library_root_plan_matches(
            existing_root_plan,
            (
                LibraryRootReference(card_public_id, client_game_id)
                for _, card_public_id, client_game_id, _ in existing_links
            ),
        )
        _assert_library_root_plan_targets(
            existing_root_plan,
            (item.client_game_id for item in snapshots),
        )
    elif not isinstance(card_mode, ReplaceCardsFromArchive):
        raise TypeError(
            f"unhandled Library restore card mode: {type(card_mode).__name__}"
        )

    # FK enforcement applies ON DELETE SET NULL to current root links.
    await session.execute(delete(game_source).where(game_source.c.user_id == user_id))

    game_ids: dict[UUID, int] = {}
    for item in snapshots:
        position_id = await _position_id(session, item.position)
        result = await session.execute(
            insert(game_source).values(
                position_id=position_id, user_id=user_id,
                player_white=item.player_white, player_black=item.player_black,
                raw_content=item.raw_content, description=item.description,
                client_game_id=item.client_game_id, created_at=item.created_at,
                date=item.date, result=item.result, ruleset=item.ruleset,
                board_size=item.board_size, metadata_extra=item.metadata_extra,
                display_ordinal=item.display_ordinal,
            ).returning(game_source.c.id)
        )
        game_ids[item.client_game_id] = int(result.scalar_one())

    if isinstance(card_mode, PreserveExistingCards):
        existing_root_plan = card_mode.library_root_plan
        for (
            card_id, card_public_id, client_game_id, is_primary_source
        ) in existing_links:
            disposition = existing_root_plan.dispositions[card_public_id]
            if isinstance(disposition, MatchedLibraryRoot):
                new_game_id: int | None = game_ids[disposition.client_game_id]
            elif isinstance(disposition, ExplicitlyDetachedLibraryRoot):
                new_game_id = None
            else:
                raise TypeError(
                    f"unhandled Library-root disposition: {type(disposition).__name__}"
                )
            await session.execute(
                update(card_source).where(card_source.c.card_id == card_id)
                .values(
                    card_source_id=None, game_source_id=new_game_id,
                    is_primary_source=is_primary_source,
                )
            )

    await _set_display_counters(
        session, user_id, next_game_ordinal=metadata.next_game_ordinal,
    )
    return game_ids


async def restore_workspace(
    session: RestoreTransactionSession,
    user_id: int,
    snapshots: list[WorkspaceDocumentSnapshot],
    metadata: WorkspaceUnitMetadata,
) -> None:
    workspace_contract = load_workspace_document_contract()
    keys = {item.key for item in snapshots}
    if len(keys) != len(snapshots):
        raise ValueError("Workspace unit contains duplicate document keys")

    target_rows = (await session.execute(
        select(card.c.id, card.c.public_id).where(card.c.user_id == user_id)
    )).all()
    target_public_id_to_id = {row.public_id: int(row.id) for row in target_rows}
    if len(target_public_id_to_id) != len(target_rows):
        raise ValueError("target tenant contains duplicate stable card public IDs")

    # Validate and translate every document before deleting any current row.
    # The archive's active GlobalStore uses stable UUID strings; only this
    # restore boundary turns them back into the target tenant's CardIds.
    expected_public_ids = set(metadata.card_public_ids)
    remapped: list[tuple[WorkspaceDocumentSnapshot, dict]] = []
    for item in snapshots:
        data = item.data
        if item.key == workspace_contract.active_workspace_document_key:
            actual_public_ids = set(workspace_card_public_id_references(
                data, contract=workspace_contract,
            ))
            if actual_public_ids != expected_public_ids:
                raise ValueError(
                    "Workspace metadata and active document card identities differ; "
                    f"metadata-only={sorted(map(str, expected_public_ids - actual_public_ids))[:10]}, "
                    f"document-only={sorted(map(str, actual_public_ids - expected_public_ids))[:10]}"
                )
            remapped_data = restore_workspace_card_ids(
                data, target_public_id_to_id, contract=workspace_contract,
            )
        else:
            remapped_data = data
        remapped.append((item, remapped_data))

    if not any(
        item.key == workspace_contract.active_workspace_document_key
        for item in snapshots
    ) and expected_public_ids:
        raise ValueError(
            "Workspace metadata carries card identities but the active workspace document is absent"
        )

    await session.execute(delete(documents).where(documents.c.user_id == user_id))
    for item, data in remapped:
        await session.execute(insert(documents).values(
            key=item.key, user_id=user_id, data=data, updated_at=item.updated_at,
        ))

async def restore_analysis(
    session: RestoreTransactionSession,
    user_id: int,
    snapshots: list[AnalysisBundleSnapshot],
    read_payload: Callable[[str], bytes],
) -> None:
    board_ids = {item.board_id for item in snapshots}
    if len(board_ids) != len(snapshots):
        raise ValueError("Analysis unit contains duplicate board IDs")
    await session.execute(
        delete(analysis_bundles).where(analysis_bundles.c.user_id == user_id)
    )
    for item in snapshots:
        payload = read_payload(item.payload_path)
        if len(payload) != item.byte_size:
            raise ValueError(
                f"analysis bundle {item.board_id} payload size does not match byte_size"
            )
        await session.execute(insert(analysis_bundles).values(
            user_id=user_id, board_id=item.board_id, scheme=item.scheme,
            payload=payload, record_count=item.record_count,
            byte_size=item.byte_size, format_descriptor=item.format_descriptor,
            uncompressed_byte_size=item.uncompressed_byte_size,
            updated_at=item.updated_at,
        ))
