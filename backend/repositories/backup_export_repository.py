"""backend/repositories/backup_export_repository.py

Read tenant-owned persistence units for a backup archive. Database-local
integer IDs are translated to stable archive references here. The caller owns
one repeatable-read transaction for the entire export.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections import defaultdict
from contextlib import asynccontextmanager
from typing import AsyncIterator, NewType
from uuid import UUID

from sqlalchemy import func, inspect, or_, select, text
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
from domain.backup_resource_budget import BackupArchiveResourceBudget
from domain.backup_archive_layout import ARCHIVE_LAYOUT
from domain.backup_archive import (
    AnalysisBundleSnapshot,
    AlembicSchemaIdentity,
    BackendSchemaIdentity,
    BranchSource,
    CardSourceSnapshot,
    CardSnapshot,
    CardsUnitMetadata,
    DetachedRootSource,
    LibraryRootSource,
    LibrarySnapshot,
    LibraryUnitMetadata,
    PositionSnapshot,
    UnversionedSchemaIdentity,
    WorkspaceDocumentSnapshot,
    WorkspaceUnitMetadata,
)
from domain.json_types import validate_json_object
from domain.workspace_card_ids import archive_workspace_card_ids
from domain.workspace_document_contract import (
    decode_runtime_workspace_document,
    workspace_document_to_json_object,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)


def _position(
    content_hash: bytes | None, canonical: str | None,
) -> PositionSnapshot | None:
    if content_hash is None or canonical is None:
        return None
    return PositionSnapshot(
        content_hash=bytes(content_hash).hex(),
        canonical_content=canonical,
    )


ExportSnapshotSession = NewType("ExportSnapshotSession", AsyncSession)


@asynccontextmanager
async def export_read_snapshot(
    session: AsyncSession,
) -> AsyncIterator[ExportSnapshotSession]:
    """Own the transaction that makes every export read one database snapshot.

    The shared database boundary selects SQLite's explicit BEGIN or
    PostgreSQL's REPEATABLE READ before yielding this export-only capability.
    """
    async with database_snapshot_transaction(session) as snapshot:
        yield ExportSnapshotSession(snapshot)

async def schema_identity(session: AsyncSession) -> BackendSchemaIdentity:
    connection = await session.connection()
    exists = await connection.run_sync(
        lambda sync: inspect(sync).has_table("alembic_version")
    )
    if not exists:
        return UnversionedSchemaIdentity(
            kind="unversioned", reason="alembic_version table is absent",
        )
    revisions = (
        await session.scalars(
            text("SELECT version_num FROM alembic_version ORDER BY version_num")
        )
    ).all()
    if not revisions:
        return UnversionedSchemaIdentity(
            kind="unversioned",
            reason="alembic_version has no current revision",
        )
    if len(revisions) != 1:
        raise ValueError(
            "backup currently requires one Alembic head; "
            f"database reports {len(revisions)} active revisions"
        )
    return AlembicSchemaIdentity(
        kind="alembic", revision=str(revisions[0]),
    )


async def export_schema_identity(
    session: ExportSnapshotSession,
) -> BackendSchemaIdentity:
    """Read schema identity through the export snapshot capability."""
    return await schema_identity(session)


async def export_cards(
    session: ExportSnapshotSession, user_id: int,
) -> tuple[list[CardSnapshot], CardsUnitMetadata]:
    position = normalized_position
    rows = (await session.execute(
        select(
            card.c.id, card.c.public_id, card.c.num_moves, card.c.alpha,
            card.c.beta, card.c.t, card.c.last_reviewed_at, card.c.num_reviews,
            card.c.suspended, card.c.creation_date, card.c.grading_parameter,
            card.c.normalized_position_id, card.c.display_ordinal,
            position.c.content_hash, position.c.canonical_content,
        )
        .select_from(card.outerjoin(position, card.c.normalized_position_id == position.c.id))
        .where(card.c.user_id == user_id)
        .order_by(card.c.display_ordinal, card.c.id)
    )).mappings().all()

    parent = card.alias("source_parent")
    source_rows = (await session.execute(
        select(
            card_source.c.card_id,
            card_source.c.card_source_id,
            parent.c.public_id.label("parent_public_id"),
            parent.c.user_id.label("parent_user_id"),
            card_source.c.game_source_id,
            game_source.c.client_game_id.label("client_game_id"),
            game_source.c.user_id.label("game_source_user_id"),
            card_source.c.is_primary_source,
            card_source.c.created_at,
        )
        .select_from(
            card_source.join(card, card_source.c.card_id == card.c.id)
            .outerjoin(parent, card_source.c.card_source_id == parent.c.id)
            .outerjoin(game_source, card_source.c.game_source_id == game_source.c.id)
        )
        .where(card.c.user_id == user_id)
    )).mappings().all()

    sources: dict[int, CardSourceSnapshot] = {}
    for row in source_rows:
        source: CardSourceSnapshot
        if row["card_source_id"] is not None:
            if row["parent_public_id"] is None:
                raise ValueError(f"card {row['card_id']} has a dangling parent reference")
            if row["parent_user_id"] != user_id:
                raise ValueError(f"card {row['card_id']} has a cross-tenant parent reference")
            source = BranchSource(
                kind="branch", parent_public_id=row["parent_public_id"],
                is_primary_source=row["is_primary_source"], created_at=row["created_at"],
            )
        elif row["game_source_id"] is not None:
            if row["client_game_id"] is None:
                raise ValueError(f"card {row['card_id']} has a dangling library reference")
            if row["game_source_user_id"] != user_id:
                raise ValueError(f"card {row['card_id']} has a cross-tenant library reference")
            source = LibraryRootSource(
                kind="library_root", client_game_id=row["client_game_id"],
                is_primary_source=row["is_primary_source"], created_at=row["created_at"],
            )
        else:
            source = DetachedRootSource(
                kind="detached_root",
                is_primary_source=row["is_primary_source"], created_at=row["created_at"],
            )
        if row["card_id"] in sources:
            raise ValueError(
                f"card {row['card_id']} has multiple card_source rows"
            )
        sources[row["card_id"]] = source

    tags_by_card: dict[int, list[str]] = defaultdict(list)
    tag_rows = (await session.execute(
        select(card_tag.c.card_id, tag.c.name)
        .select_from(card_tag.join(tag, card_tag.c.tag_id == tag.c.id).join(
            card, card_tag.c.card_id == card.c.id
        ))
        .where(card.c.user_id == user_id)
        .order_by(card_tag.c.card_id, tag.c.name)
    )).all()
    for card_id, name in tag_rows:
        tags_by_card[card_id].append(name)

    snapshots: list[CardSnapshot] = []
    for row in rows:
        if (
            row["normalized_position_id"] is not None
            and row["content_hash"] is None
        ):
            raise ValueError(
                f"card {row['id']} references a missing normalized position"
            )
        source_snapshot = sources.get(row["id"])
        if source_snapshot is None:
            raise ValueError(f"card {row['id']} has no card_source row")
        snapshots.append(CardSnapshot(
            public_id=row["public_id"],
            num_moves=row["num_moves"], alpha=row["alpha"], beta=row["beta"],
            t=row["t"], last_reviewed_at=row["last_reviewed_at"],
            num_reviews=row["num_reviews"], suspended=row["suspended"],
            creation_date=row["creation_date"],
            grading_parameter=row["grading_parameter"],
            position=_position(row["content_hash"], row["canonical_content"]),
            display_ordinal=row["display_ordinal"],
            source=source_snapshot, tags=tuple(tags_by_card[row["id"]]),
        ))

    next_ordinal = await session.scalar(
        select(user_display_counters.c.next_card_ordinal)
        .where(user_display_counters.c.user_id == user_id)
    )
    highest_ordinal = max(
        (row["display_ordinal"] for row in rows), default=0,
    )
    if next_ordinal is None:
        if rows:
            raise ValueError(
                "Cards exist without their user_display_counters row; "
                "refusing to create an incomplete backup"
            )
        next_ordinal = 0
    if next_ordinal < highest_ordinal:
        raise ValueError(
            "Cards user_display_counters is behind the highest display_ordinal"
        )
    return snapshots, CardsUnitMetadata(next_card_ordinal=next_ordinal)


async def export_library(
    session: ExportSnapshotSession, user_id: int,
) -> tuple[list[LibrarySnapshot], LibraryUnitMetadata]:
    position = normalized_position
    rows = (await session.execute(
        select(
            game_source.c.client_game_id, game_source.c.player_white,
            game_source.c.player_black, game_source.c.raw_content,
            game_source.c.description, game_source.c.created_at,
            game_source.c.date, game_source.c.result, game_source.c.ruleset,
            game_source.c.board_size, game_source.c.metadata_extra,
            game_source.c.display_ordinal, game_source.c.position_id,
            position.c.content_hash, position.c.canonical_content,
        )
        .select_from(game_source.outerjoin(
            position, game_source.c.position_id == position.c.id
        ))
        .where(game_source.c.user_id == user_id)
        .order_by(game_source.c.display_ordinal, game_source.c.id)
    )).mappings().all()
    snapshots: list[LibrarySnapshot] = []
    for row in rows:
        if row["position_id"] is not None and row["content_hash"] is None:
            raise ValueError(
                f"library game {row['client_game_id']} references a missing normalized position"
            )
        snapshots.append(LibrarySnapshot(
            client_game_id=row["client_game_id"],
            position=_position(row["content_hash"], row["canonical_content"]),
            player_white=row["player_white"], player_black=row["player_black"],
            raw_content=row["raw_content"], description=row["description"],
            created_at=row["created_at"], date=row["date"], result=row["result"],
            ruleset=row["ruleset"], board_size=row["board_size"],
            metadata_extra=row["metadata_extra"],
            display_ordinal=row["display_ordinal"],
        ))
    next_ordinal = await session.scalar(
        select(user_display_counters.c.next_game_ordinal)
        .where(user_display_counters.c.user_id == user_id)
    )
    highest_ordinal = max(
        (row["display_ordinal"] for row in rows), default=0,
    )
    if next_ordinal is None:
        if rows:
            raise ValueError(
                "Library games exist without their user_display_counters row; "
                "refusing to create an incomplete backup"
            )
        next_ordinal = 0
    if next_ordinal < highest_ordinal:
        raise ValueError(
            "Library user_display_counters is behind the highest display_ordinal"
        )
    return snapshots, LibraryUnitMetadata(next_game_ordinal=next_ordinal)


async def export_workspace(
    session: ExportSnapshotSession, user_id: int,
) -> tuple[list[WorkspaceDocumentSnapshot], WorkspaceUnitMetadata]:
    workspace_contract = load_workspace_document_contract()
    rows = (await session.execute(
        select(documents.c.key, documents.c.data, documents.c.updated_at)
        .where(documents.c.user_id == user_id)
        .order_by(documents.c.key)
    )).mappings().all()
    identities = (await session.execute(
        select(card.c.id, card.c.public_id)
        .where(card.c.user_id == user_id)
        .order_by(card.c.id)
    )).all()
    source_id_to_public_id = {
        int(row.id): row.public_id for row in identities
    }

    snapshots: list[WorkspaceDocumentSnapshot] = []
    referenced_public_ids: tuple[UUID, ...] = ()
    for row in rows:
        data = validate_json_object(row["data"])
        if row["key"] == workspace_contract.active_workspace_document_key:
            archived, referenced_public_ids = archive_workspace_card_ids(
                decode_runtime_workspace_document(data),
                source_id_to_public_id,
                contract=workspace_contract,
            )
            data = workspace_document_to_json_object(archived)
        snapshots.append(WorkspaceDocumentSnapshot(
            key=row["key"], data=data, updated_at=row["updated_at"],
        ))
    return snapshots, WorkspaceUnitMetadata(
        card_public_ids=tuple(referenced_public_ids),
    )

async def stream_analysis(
    session: ExportSnapshotSession,
    user_id: int,
    *,
    resource_budget: BackupArchiveResourceBudget,
) -> AsyncIterator[tuple[AnalysisBundleSnapshot, bytes]]:
    # Check only indexed metadata before selecting the BLOB column. This
    # refuses an oversized stored payload without first materializing it.
    aggregate_bytes = await session.scalar(
        select(func.coalesce(func.sum(func.length(analysis_bundles.c.payload)), 0))
        .where(analysis_bundles.c.user_id == user_id)
    )
    if (
        aggregate_bytes is not None
        and aggregate_bytes > resource_budget.analysis_storage_limit_bytes
    ):
        raise ValueError(
            f"tenant Analysis payloads occupy {aggregate_bytes} bytes; "
            "the backup Analysis storage budget is "
            f"{resource_budget.analysis_storage_limit_bytes} bytes"
        )

    invalid_payload = (
        await session.execute(
            select(
                analysis_bundles.c.board_id,
                analysis_bundles.c.byte_size,
                func.length(analysis_bundles.c.payload).label("payload_length"),
            )
            .where(
                analysis_bundles.c.user_id == user_id,
                or_(
                    analysis_bundles.c.byte_size
                    != func.length(analysis_bundles.c.payload),
                    func.length(analysis_bundles.c.payload)
                    > resource_budget.max_single_analysis_payload_bytes,
                ),
            )
            .order_by(analysis_bundles.c.board_id)
            .limit(1)
        )
    ).first()
    if invalid_payload is not None:
        if invalid_payload.byte_size != invalid_payload.payload_length:
            raise ValueError(
                f"Analysis bundle {invalid_payload.board_id} declares "
                f"{invalid_payload.byte_size} bytes but stores "
                f"{invalid_payload.payload_length} bytes"
            )
        raise ValueError(
            f"Analysis bundle {invalid_payload.board_id} is "
            f"{invalid_payload.payload_length} bytes; the backup single-payload "
            "resource budget is "
            f"{resource_budget.max_single_analysis_payload_bytes} bytes"
        )

    result = await session.stream(
        select(
            analysis_bundles.c.board_id, analysis_bundles.c.scheme,
            analysis_bundles.c.payload, analysis_bundles.c.record_count,
            analysis_bundles.c.byte_size, analysis_bundles.c.format_descriptor,
            analysis_bundles.c.uncompressed_byte_size,
            analysis_bundles.c.updated_at,
        )
        .where(analysis_bundles.c.user_id == user_id)
        .order_by(analysis_bundles.c.board_id)
    )
    try:
        async for row in result.mappings():
            payload_path = ARCHIVE_LAYOUT.analysis_payload_path(row["board_id"])
            yield AnalysisBundleSnapshot(
                board_id=row["board_id"], scheme=row["scheme"],
                payload_path=payload_path, record_count=row["record_count"],
                byte_size=row["byte_size"], format_descriptor=row["format_descriptor"],
                uncompressed_byte_size=row["uncompressed_byte_size"],
                updated_at=row["updated_at"],
            ), bytes(row["payload"])
    finally:
        await result.close()
