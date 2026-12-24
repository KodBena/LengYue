"""repositories/tag_repository.py

Own global tag-name identity resolution for ordinary and restore transactions.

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
from sqlalchemy.engine import RowMapping
from sqlalchemy.ext.asyncio import AsyncSession

from db.schema import tag
from repositories.sqlite_parameter_pages import sqlite_in_parameter_pages
from repositories.backup_restore_transaction import (
    RestoreTransactionSession,
    RetryableSnapshotConflict,
)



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


def _requested_names(names: Iterable[str]) -> tuple[set[str], tuple[str, ...]]:
    requested_names = set(names)
    return requested_names, tuple(sorted(requested_names))


async def _select_tag_ids(
    session: AsyncSession,
    unique_names: tuple[str, ...],
) -> dict[str, int]:
    name_to_id: dict[str, int] = {}
    for page in sqlite_in_parameter_pages(unique_names):
        result = await session.execute(
            select(tag.c.id, tag.c.name).where(tag.c.name.in_(page.values))
        )
        for row in result:
            if row.name in name_to_id:
                raise RuntimeError(
                    f"tag lookup returned duplicate name {row.name!r}"
                )
            name_to_id[row.name] = int(row.id)
    return name_to_id


def _record_returned_tag_ids(
    rows: Iterable[RowMapping],
    *,
    requested_names: set[str],
    name_to_id: dict[str, int],
) -> None:
    for row in rows:
        name = row["name"]
        tag_id = row["id"]
        if not isinstance(name, str) or not isinstance(tag_id, int):
            raise RuntimeError("tag batch returned values outside its row contract")
        if name not in requested_names:
            raise RuntimeError(
                f"tag batch returned an unrequested tag name: {name!r}"
            )
        if name in name_to_id:
            raise RuntimeError(f"tag batch returned duplicate name {name!r}")
        name_to_id[name] = tag_id


async def get_or_create_tag_ids(
    session: AsyncSession,
    names: Iterable[str],
) -> Mapping[str, int]:
    """Resolve ordinary tag attachments with a read-only existing-tag path.

    Existing names are selected first. Only names absent from that read are
    inserted with ON CONFLICT DO NOTHING ... RETURNING. A post-insert SELECT
    is limited to names not returned, which are the possible winners of a
    concurrent insert. Under PostgreSQL READ COMMITTED that statement sees
    the committed winner without updating or locking already-existing rows.

    This operation accepts the ordinary AsyncSession contract. Restore uses
    the separately typed RestoreTransactionSession resolver because a fixed
    snapshot cannot see a concurrent winner created after its snapshot began.
    """
    requested_names, unique_names = _requested_names(names)
    if not unique_names:
        return MappingProxyType({})

    name_to_id = await _select_tag_ids(session, unique_names)
    missing_names = requested_names - name_to_id.keys()
    if missing_names:
        statement = (
            _insert_for_dialect(session)
            .on_conflict_do_nothing(index_elements=[tag.c.name])
            .returning(tag.c.id, tag.c.name)
        )
        missing_tuple = tuple(sorted(missing_names))
        for page in sqlite_in_parameter_pages(missing_tuple):
            insert_rows: list[_TagInsertRow] = [{"name": name} for name in page.values]
            result = await session.execute(statement, insert_rows)
            _record_returned_tag_ids(
                result.mappings(),
                requested_names=missing_names,
                name_to_id=name_to_id,
            )

        unresolved_names = missing_names - name_to_id.keys()
        if unresolved_names:
            concurrent_winners = await _select_tag_ids(
                session,
                tuple(sorted(unresolved_names)),
            )
            name_to_id.update(concurrent_winners)

    unresolved_names = requested_names - name_to_id.keys()
    if unresolved_names:
        sample = sorted(unresolved_names)[:10]
        raise RetryableSnapshotConflict(
            "tag identities were hidden by the caller's transaction snapshot; "
            f"{len(unresolved_names)} unresolved (sample: {sample!r})"
        )
    return MappingProxyType(name_to_id)

async def get_or_create_tag_ids_for_restore(
    session: RestoreTransactionSession,
    names: Iterable[str],
) -> Mapping[str, int]:
    """Resolve tags within the stable snapshot owned by a restore transaction.

    Existing IDs are read from the restore snapshot. Only names absent from
    that snapshot are inserted, using ON CONFLICT DO NOTHING ... RETURNING.
    If a concurrent transaction wins the same unique name after this restore
    snapshot was established, the row is not visible here; the incomplete
    mapping raises RetryableSnapshotConflict so the *whole restore transaction*
    is rolled back and replayed against a fresh snapshot.

    This operation requires RestoreTransactionSession rather than generic
    AsyncSession: its retry contract is owned by run_restore_transaction.
    """
    requested_names, unique_names = _requested_names(names)
    if not unique_names:
        return MappingProxyType({})

    name_to_id = await _select_tag_ids(session, unique_names)
    missing_names = requested_names - name_to_id.keys()
    if missing_names:
        statement = (
            _insert_for_dialect(session)
            .on_conflict_do_nothing(index_elements=[tag.c.name])
            .returning(tag.c.id, tag.c.name)
        )
        missing_tuple = tuple(sorted(missing_names))
        for page in sqlite_in_parameter_pages(missing_tuple):
            insert_rows: list[_TagInsertRow] = [{"name": name} for name in page.values]
            result = await session.execute(statement, insert_rows)
            _record_returned_tag_ids(
                result.mappings(),
                requested_names=requested_names,
                name_to_id=name_to_id,
            )

    unresolved_names = requested_names - name_to_id.keys()
    if unresolved_names:
        sample = sorted(unresolved_names)[:10]
        raise RetryableSnapshotConflict(
            "concurrent tag creation is not visible in the restore snapshot; "
            f"{len(unresolved_names)} unresolved (sample: {sample!r})"
        )
    return MappingProxyType(name_to_id)
