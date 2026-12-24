"""repositories/normalized_position_repository.py

The sole SQL owner for creating or resolving content-addressed positions.
Card mint, Library import, and backup restore all share this adapter seam.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from types import MappingProxyType
from typing import TypedDict

from sqlalchemy.dialects.postgresql.dml import Insert as PostgreSQLInsert
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite.dml import Insert as SQLiteInsert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from db.schema import normalized_position
from domain.normalizer import CanonicalPosition


class _NormalizedPositionInsertRow(TypedDict):
    content_hash: bytes
    canonical_content: str


def _insert_for_dialect(
    session: AsyncSession,
) -> SQLiteInsert | PostgreSQLInsert:
    dialect_name = session.get_bind().dialect.name
    if dialect_name == "sqlite":
        return sqlite_insert(normalized_position)
    if dialect_name == "postgresql":
        return postgresql_insert(normalized_position)
    raise RuntimeError(
        "normalized_position get-or-create requires SQLite or PostgreSQL "
        f"ON CONFLICT support; got {dialect_name!r}"
    )


async def get_or_create_normalized_positions(
    session: AsyncSession,
    positions: Iterable[CanonicalPosition],
) -> Mapping[bytes, int]:
    """Atomically resolve a collection of positions by content hash.

    All returned identities are keyed by the SHA-256 digest, not by
    RETURNING order. SQLAlchemy's insert-many-values support pages the
    RETURNING operation according to the active dialect's parameter limit.
    The no-op conflict update returns the winning row in the same statement;
    this is important inside a repeatable-read restore transaction, where a
    second SELECT might not see a concurrent winner in the original snapshot.
    """
    canonical_by_hash: dict[bytes, str] = {}
    for position in positions:
        previous = canonical_by_hash.get(position.content_hash)
        if previous is not None and previous != position.canonical_content:
            raise ValueError(
                "one normalized-position hash was supplied with different "
                "canonical content"
            )
        canonical_by_hash[position.content_hash] = position.canonical_content

    if not canonical_by_hash:
        return MappingProxyType({})

    insert_rows: list[_NormalizedPositionInsertRow] = [
        {"content_hash": content_hash, "canonical_content": canonical_content}
        for content_hash, canonical_content in canonical_by_hash.items()
    ]
    statement = (
        _insert_for_dialect(session)
        .on_conflict_do_update(
            index_elements=[normalized_position.c.content_hash],
            set_={
                normalized_position.c.content_hash:
                    normalized_position.c.content_hash,
            },
        )
        .returning(
            normalized_position.c.id,
            normalized_position.c.content_hash,
            normalized_position.c.canonical_content,
        )
    )
    result = await session.execute(statement, insert_rows)

    ids_by_hash: dict[bytes, int] = {}
    for row in result:
        content_hash = bytes(row.content_hash)
        expected_content = canonical_by_hash.get(content_hash)
        if expected_content is None:
            raise RuntimeError(
                "normalized-position batch returned an unrequested content hash"
            )
        if row.canonical_content != expected_content:
            raise ValueError(
                "content-hash collision: target normalized_position has "
                "different canonical content"
            )
        if content_hash in ids_by_hash:
            raise RuntimeError(
                "normalized-position batch returned a duplicate content hash"
            )
        ids_by_hash[content_hash] = int(row.id)

    if ids_by_hash.keys() != canonical_by_hash.keys():
        missing = canonical_by_hash.keys() - ids_by_hash.keys()
        raise RuntimeError(
            "normalized-position batch failed to resolve every requested hash; "
            f"missing {len(missing)}"
        )
    return MappingProxyType(ids_by_hash)


async def get_or_create_normalized_position(
    session: AsyncSession,
    position: CanonicalPosition,
) -> int:
    """Resolve one position through the same atomic batch persistence owner."""
    ids = await get_or_create_normalized_positions(session, (position,))
    return ids[position.content_hash]
