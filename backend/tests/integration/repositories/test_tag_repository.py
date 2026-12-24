"""tests/integration/repositories/test_tag_repository.py

Integration witnesses for global tag identity resolution.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from repositories.backup_restore_transaction import restore_transaction
from repositories.sqlite_parameter_pages import (
    SQLITE_IN_PARAMETER_PAGE_SIZE,
    SQLiteInParameterPage,
    sqlite_in_parameter_pages,
)
from repositories.tag_repository import (
    get_or_create_tag_ids,
    get_or_create_tag_ids_for_restore,
)


async def test_tag_identity_resolution_deduplicates_and_pages_sqlite_parameters(
    async_session: AsyncSession,
) -> None:
    names = tuple(f"restore-tag-{index}" for index in range(1001))
    requested = (*names, names[0], names[37], names[-1])

    first = await get_or_create_tag_ids(async_session, requested)
    second = await get_or_create_tag_ids(async_session, names)

    assert set(first) == set(names)
    assert dict(first) == dict(second)
    assert len(set(first.values())) == len(names)


def test_sqlite_in_parameter_pages_are_bounded_and_cover_every_value() -> None:
    values = tuple(range(SQLITE_IN_PARAMETER_PAGE_SIZE * 2 + 1))
    pages = tuple(sqlite_in_parameter_pages(values))

    assert tuple(value for page in pages for value in page.values) == values
    assert tuple(len(page.values) for page in pages) == (
        SQLITE_IN_PARAMETER_PAGE_SIZE,
        SQLITE_IN_PARAMETER_PAGE_SIZE,
        1,
    )
    with pytest.raises(ValueError, match="exceeds"):
        SQLiteInParameterPage(tuple(range(SQLITE_IN_PARAMETER_PAGE_SIZE + 1)))
    with pytest.raises(ValueError, match="empty"):
        SQLiteInParameterPage(())


async def test_restore_tag_identity_resolution_pages_missing_returning_rows(
    async_session: AsyncSession,
) -> None:
    names = tuple(f"restore-large-tag-{index}" for index in range(1801))
    requested = (*names, names[0], names[37], names[-1])

    async with restore_transaction(async_session) as restore_session:
        first = await get_or_create_tag_ids_for_restore(restore_session, requested)
    async with restore_transaction(async_session) as restore_session:
        second = await get_or_create_tag_ids_for_restore(restore_session, names)

    assert set(first) == set(names)
    assert dict(first) == dict(second)
    assert len(set(first.values())) == len(names)
