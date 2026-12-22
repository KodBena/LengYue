"""backend/repositories/normalized_position_repository.py

The sole SQL owner for creating or resolving content-addressed positions.
Card mint, Library import, and backup restore all share this adapter seam.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from typing import Any

from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from db.schema import normalized_position
from domain.normalizer import CanonicalPosition


def _insert_for_dialect(session: AsyncSession) -> Any:
    dialect_name = session.get_bind().dialect.name
    if dialect_name == "sqlite":
        return sqlite_insert(normalized_position)
    if dialect_name == "postgresql":
        return postgresql_insert(normalized_position)
    raise RuntimeError(
        "normalized_position get-or-create requires SQLite or PostgreSQL "
        f"ON CONFLICT support; got {dialect_name!r}"
    )


async def get_or_create_normalized_position(
    session: AsyncSession,
    position: CanonicalPosition,
) -> int:
    """Atomically insert or resolve a position by its unique content hash.

    The no-op conflict update returns the winning row in the same statement.
    This also works inside an existing repeatable-read restore transaction:
    there is no second SELECT that might not see the conflicting row in the
    transaction's original snapshot.
    """
    statement = (
        _insert_for_dialect(session)
        .values(
            content_hash=position.content_hash,
            canonical_content=position.canonical_content,
        )
        .on_conflict_do_update(
            index_elements=[normalized_position.c.content_hash],
            set_={
                normalized_position.c.content_hash:
                    normalized_position.c.content_hash,
            },
        )
        .returning(
            normalized_position.c.id,
            normalized_position.c.canonical_content,
        )
    )
    row = (await session.execute(statement)).one()
    if row.canonical_content != position.canonical_content:
        raise ValueError(
            "content-hash collision: target normalized_position has "
            "different canonical content"
        )
    return int(row.id)
