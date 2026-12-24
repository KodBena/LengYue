"""repositories/backup_restore_support.py

Shared persistence primitives for unit-specific restore adapters. These helpers
do not decide restore policy or own a unit's replacement operation.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any, TypeVar
from uuid import UUID

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.dml import Insert

from db.schema import game_source
from domain.backup_archive import PositionSnapshot
from domain.normalizer import CanonicalPosition
from repositories.backup_restore_transaction import RestoreTransactionSession
from repositories.normalized_position_repository import (
    get_or_create_normalized_positions,
)


__all__ = [
    "first_integrity_error_row_index",
    "library_id_map",
    "position_id_for_snapshot",
    "position_ids_for_snapshots",
    "reject_cross_tenant_card_dependants",
]



_RowMapping = TypeVar("_RowMapping", bound=Mapping[str, Any])


async def first_integrity_error_row_index(
    session: AsyncSession,
    statement: Insert,
    rows: Sequence[_RowMapping],
) -> int | None:
    """Locate the first row rejected by an integrity constraint, rolling back probes.

    Called only after a batch statement has failed inside its own savepoint.
    Rows are replayed in order inside one diagnostic savepoint so cross-row
    uniqueness failures remain attributable. The complete probe is rolled
    back whether a row fails or every individual row succeeds.
    """
    failed_index: int | None = None
    try:
        async with session.begin_nested() as probe:
            for index, row in enumerate(rows):
                failed_index = index
                await session.execute(statement, [dict(row)])
            await probe.rollback()
    except IntegrityError:
        return failed_index
    return None



async def position_ids_for_snapshots(
    session: RestoreTransactionSession,
    snapshots: Iterable[PositionSnapshot | None],
) -> Mapping[bytes, int]:
    """Resolve all snapshot positions through the shared atomic batch owner."""
    positions = tuple(
        CanonicalPosition(
            canonical_content=snapshot.canonical_content,
            content_hash=bytes.fromhex(snapshot.content_hash),
        )
        for snapshot in snapshots
        if snapshot is not None
    )
    return await get_or_create_normalized_positions(session, positions)


def position_id_for_snapshot(
    snapshot: PositionSnapshot | None,
    position_ids: Mapping[bytes, int],
) -> int | None:
    """Look up a snapshot's target-local position ID in the validated batch map."""
    if snapshot is None:
        return None
    content_hash = bytes.fromhex(snapshot.content_hash)
    try:
        return position_ids[content_hash]
    except KeyError as error:
        raise RuntimeError(
            "normalized-position batch did not resolve an archived position"
        ) from error


async def reject_cross_tenant_card_dependants(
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


async def library_id_map(session: RestoreTransactionSession, user_id: int) -> dict[UUID, int]:
    rows = (await session.execute(
        select(game_source.c.client_game_id, game_source.c.id)
        .where(game_source.c.user_id == user_id)
    )).all()
    return {row.client_game_id: int(row.id) for row in rows}
