"""backend/tests/integration/repositories/test_normalized_position_repository.py

File-backed concurrent regression tests for the shared content-addressed
position writer.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import asyncio
import hashlib
from pathlib import Path

import pytest
from sqlalchemy import func, insert, select
from sqlalchemy.ext.asyncio import (
    async_sessionmaker,
    create_async_engine,
)

from db.schema import normalized_position
from domain.normalizer import CanonicalPosition
from repositories.normalized_position_repository import (
    get_or_create_normalized_position,
)

pytestmark = pytest.mark.integration


async def _create_table(db_path: Path) -> None:
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_path}",
        connect_args={"timeout": 30},
    )
    try:
        async with engine.begin() as connection:
            await connection.run_sync(normalized_position.create)
    finally:
        await engine.dispose()


async def _insert_position(
    db_path: Path,
    position: CanonicalPosition,
    start: asyncio.Barrier,
) -> int:
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_path}",
        connect_args={"timeout": 30},
    )
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with session_factory() as session:
            await start.wait()
            async with session.begin():
                result = await get_or_create_normalized_position(session, position)
            return result
    finally:
        await engine.dispose()


async def test_concurrent_position_creators_resolve_one_shared_row(tmp_path):
    db_path = tmp_path / "normalized-position-concurrent.db"
    await _create_table(db_path)
    canonical = "(;FF[4]SZ[19];B[pd];W[dp])"
    position = CanonicalPosition(
        canonical_content=canonical,
        content_hash=hashlib.sha256(canonical.encode("utf-8")).digest(),
    )
    start = asyncio.Barrier(2)

    first, second = await asyncio.gather(
        _insert_position(db_path, position, start),
        _insert_position(db_path, position, start),
    )

    assert first == second

    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}")
    try:
        async with engine.connect() as connection:
            count = await connection.scalar(
                select(func.count()).select_from(normalized_position)
            )
    finally:
        await engine.dispose()

    assert count == 1


async def test_position_upsert_refuses_a_digest_owned_by_different_content(tmp_path):
    db_path = tmp_path / "normalized-position-collision.db"
    await _create_table(db_path)
    intended = "intended canonical content"
    digest = hashlib.sha256(intended.encode("utf-8")).digest()
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}")
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with session_factory() as session:
            async with session.begin():
                await session.execute(
                    insert(normalized_position).values(
                        content_hash=digest,
                        canonical_content="different stored content",
                    )
                )
            async with session.begin():
                with pytest.raises(ValueError, match="content-hash collision"):
                    await get_or_create_normalized_position(
                        session,
                        CanonicalPosition(
                            canonical_content=intended,
                            content_hash=digest,
                        ),
                    )
    finally:
        await engine.dispose()
