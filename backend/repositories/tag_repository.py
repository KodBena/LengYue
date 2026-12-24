"""repositories/tag_repository.py

The shared SQL owner for resolving globally unique tag names to tag IDs.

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

from db.schema import tag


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
    """Resolve all requested names with one conflict-safe batch upsert.

    A no-op conflict update returns the winning row's ID and name in the same
    statement. This avoids a per-tag SELECT and, importantly, avoids a
    read-after-conflict lookup that could be invisible inside a REPEATABLE
    READ restore snapshot. SQLAlchemy's insert-many-values support pages the
    RETURNING operation according to the active dialect's parameter limit.

    The returned mapping is keyed by tag name, never by RETURNING order. Any
    missing, duplicate, or unrequested name fails closed rather than silently
    dropping a tag association.
    """
    unique_names = tuple(sorted(set(names)))
    if not unique_names:
        return MappingProxyType({})

    insert_rows: list[_TagInsertRow] = [
        {"name": name} for name in unique_names
    ]
    statement = (
        _insert_for_dialect(session)
        .on_conflict_do_update(
            index_elements=[tag.c.name],
            set_={tag.c.name: tag.c.name},
        )
        .returning(tag.c.id, tag.c.name)
    )
    result = await session.execute(statement, insert_rows)

    name_to_id: dict[str, int] = {}
    for row in result:
        if row.name not in unique_names:
            raise RuntimeError(
                "tag batch returned an unrequested tag name: "
                f"{row.name!r}"
            )
        if row.name in name_to_id:
            raise RuntimeError(
                f"tag batch returned duplicate name {row.name!r}"
            )
        name_to_id[row.name] = int(row.id)

    missing_names = set(unique_names) - name_to_id.keys()
    if missing_names:
        sample = sorted(missing_names)[:10]
        raise RuntimeError(
            "tag get-or-create failed to resolve every requested name; "
            f"missing {len(missing_names)} (sample: {sample!r})"
        )
    return MappingProxyType(name_to_id)
