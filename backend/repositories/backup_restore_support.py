"""repositories/backup_restore_support.py

Shared persistence primitives for unit-specific restore adapters. These helpers
do not decide restore policy or own a unit's replacement operation.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from uuid import UUID

from sqlalchemy import select, text

from db.schema import game_source
from domain.backup_archive import PositionSnapshot
from domain.normalizer import CanonicalPosition
from repositories.backup_restore_transaction import RestoreTransactionSession
from repositories.normalized_position_repository import (
    get_or_create_normalized_position,
)


__all__ = [
    "library_id_map",
    "position_id_for_snapshot",
    "reject_cross_tenant_card_dependants",
]


async def position_id_for_snapshot(
    session: RestoreTransactionSession, snapshot: PositionSnapshot | None,
) -> int | None:
    if snapshot is None:
        return None
    position = CanonicalPosition(
        canonical_content=snapshot.canonical_content,
        content_hash=bytes.fromhex(snapshot.content_hash),
    )
    return await get_or_create_normalized_position(session, position)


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
