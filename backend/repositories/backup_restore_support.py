"""repositories/backup_restore_support.py

Shared persistence primitives for unit-specific restore adapters. These helpers
do not decide restore policy or own a unit's replacement operation.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Generic, TypeVar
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
    "IsolatedBatchIntegrityFailure",
    "UnisolatedBatchIntegrityFailure",
    "diagnose_batch_integrity_failure",
    "library_id_map",
    "position_id_for_snapshot",
    "position_ids_for_snapshots",
    "reject_cross_tenant_card_dependants",
]



_RowMapping = TypeVar("_RowMapping", bound=Mapping[str, Any])
_IdentityT = TypeVar("_IdentityT")


@dataclass(frozen=True, slots=True)
class IsolatedBatchIntegrityFailure(Generic[_IdentityT]):
    """A rejected batch row, identified by its stable archive identity."""

    row_index: int
    identity: _IdentityT


@dataclass(frozen=True, slots=True)
class UnisolatedBatchIntegrityFailure(Generic[_IdentityT]):
    """The batch failed, but the same failure did not reproduce by prefix."""

    sample_identities: tuple[_IdentityT, ...]


async def _batch_prefix_has_integrity_failure(
    session: AsyncSession,
    statement: Insert,
    rows: Sequence[_RowMapping],
) -> bool:
    """Probe one prefix and roll back every row, including successful ones."""
    try:
        async with session.begin_nested() as probe:
            await session.execute(statement, [dict(row) for row in rows])
            await probe.rollback()
    except IntegrityError:
        return True
    return False


async def diagnose_batch_integrity_failure(
    session: AsyncSession,
    statement: Insert,
    rows: Sequence[_RowMapping],
    *,
    identity_of: Callable[[_RowMapping], _IdentityT],
) -> IsolatedBatchIntegrityFailure[_IdentityT] | UnisolatedBatchIntegrityFailure[_IdentityT]:
    """Recover a stable failing row identity after a batched INSERT fails.

    This path is invoked only after the normal batch INSERT has failed and its
    savepoint has rolled back. Prefix failure is monotonic for ordinary SQL
    integrity constraints: once a prefix contains the rejected row or
    cross-row conflict, every longer prefix also fails. A binary search thus
    locates the first failing archive row in O(log N) rolled-back probe
    executions rather than N individual INSERT round-trips.

    Each probe runs in its own savepoint and rolls back before the next one.
    If the original batch failure no longer reproduces, the result is an
    explicit unisolated variant with a bounded sample of stable identities.
    """
    if not rows:
        raise ValueError("cannot diagnose an empty batch")

    if not await _batch_prefix_has_integrity_failure(session, statement, rows):
        return UnisolatedBatchIntegrityFailure(
            tuple(identity_of(row) for row in rows[:5])
        )

    low = 1
    high = len(rows)
    while low < high:
        midpoint = (low + high) // 2
        if await _batch_prefix_has_integrity_failure(
            session, statement, rows[:midpoint],
        ):
            high = midpoint
        else:
            low = midpoint + 1

    failed_index = low - 1
    return IsolatedBatchIntegrityFailure(
        row_index=failed_index,
        identity=identity_of(rows[failed_index]),
    )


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
