"""tests/integration/repositories/test_tag_repository.py

Integration witnesses for global tag identity resolution.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from repositories.tag_repository import get_or_create_tag_ids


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
