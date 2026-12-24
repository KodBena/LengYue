"""repositories/tag_repository.py

The shared SQL owner for resolving globally unique tag names to tag IDs.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
from types import MappingProxyType
from typing import TypedDict

from sqlalchemy import select
from sqlalchemy.dialects.postgresql.dml import Insert as PostgreSQLInsert
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite.dml import Insert as SQLiteInsert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession

from db.schema import tag


# SQLite versions with the historical default variable limit accept 999
# parameters per statement. Leave room below that limit for future predicates.
MAX_TAG_NAME_LOOKUP_BATCH = 900


class _TagInsertRow(TypedDict):
    name: str


def _insert_for_dialect(session: AsyncSession) -> SQLiteInsert | PostgreSQLInsert:
    dialect_name = session.get_bind().dialect.name
    if dialect_name == "sqlite":
        return sqlite_insert(tag)
    if dialect_name == "postgresql":
        return postgresql_insert(tag)
    raise RuntimeError(
        "tag get-or-create requires SQLite or PostgreSQL ON CONFLICT support; "
        f"got {dialect_name!r}"
    )


async def get_or_create_tag_ids(
    session: AsyncSession,
    names: Iterable[str],
) -> Mapping[str, int]:
    """Resolve all requested names with one conflict-safe batch insert.

    The INSERT is an executemany operation with ON CONFLICT DO NOTHING, so
    names already created by another writer are harmless and no unbounded
    multi-VALUES parameter list is constructed. A bounded set SELECT then
    maps every requested name to its stable tag ID. Large name sets are
    paged at the conservative SQLite-compatible lookup limit.

    A name not visible after the insert is a failed identity resolution, not
    an absent/optional tag; the adapter fails closed rather than dropping it.
    """
    unique_names = tuple(sorted(set(names)))
    if not unique_names:
        return MappingProxyType({})

    insert_rows: list[_TagInsertRow] = [
        {"name": name} for name in unique_names
    ]
    insert_statement = _insert_for_dialect(session).on_conflict_do_nothing(
        index_elements=[tag.c.name]
    )
    await session.execute(insert_statement, insert_rows)

    name_to_id: dict[str, int] = {}
    for offset in range(0, len(unique_names), MAX_TAG_NAME_LOOKUP_BATCH):
        name_page = unique_names[
            offset:offset + MAX_TAG_NAME_LOOKUP_BATCH
        ]
        rows = await session.execute(
            select(tag.c.name, tag.c.id).where(tag.c.name.in_(name_page))
        )
        for row in rows:
            name_to_id[row.name] = int(row.id)

    missing_names = set(unique_names) - name_to_id.keys()
    if missing_names:
        sample = sorted(missing_names)[:10]
        raise RuntimeError(
            "tag get-or-create failed to resolve requested names after "
            f"conflict-safe insertion; missing {len(missing_names)} "
            f"(sample: {sample!r})"
        )
    return MappingProxyType(name_to_id)
