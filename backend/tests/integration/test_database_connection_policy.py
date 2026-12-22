"""backend/tests/integration/test_database_connection_policy.py

SQLite connection-policy tests for application and migration boundaries.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest

from sqlalchemy import text

from core.database import Database, MIGRATION_SQLITE_POLICY

pytestmark = pytest.mark.integration


async def _foreign_keys_enabled(database: Database) -> int:
    async with database.engine.connect() as connection:
        value = await connection.scalar(text("PRAGMA foreign_keys"))
    assert value is not None
    return int(value)


async def test_application_sqlite_connections_enforce_foreign_keys():
    database = Database.from_uri("sqlite+aiosqlite:///:memory:")
    try:
        assert await _foreign_keys_enabled(database) == 1
    finally:
        await database.dispose()


async def test_alembic_sqlite_connection_uses_narrow_migration_repair_policy():
    database = Database.from_uri(
        "sqlite+aiosqlite:///:memory:",
        sqlite_policy=MIGRATION_SQLITE_POLICY,
    )
    try:
        assert await _foreign_keys_enabled(database) == 0
    finally:
        await database.dispose()


async def test_backup_can_begin_an_explicit_snapshot_without_global_begin_hooks():
    database = Database.from_uri("sqlite+aiosqlite:///:memory:")
    try:
        async with database.session() as session:
            async with session.begin():
                # This is deliberately issued at the backup boundary. The
                # normal Database factory does not install a global begin
                # listener or alter sqlite3's transaction-control mode.
                await session.execute(text("BEGIN"))
                await session.execute(text("CREATE TABLE snapshot_probe (value INTEGER)"))
                await session.execute(text("INSERT INTO snapshot_probe VALUES (7)"))
                result = await session.scalar(
                    text("SELECT value FROM snapshot_probe")
                )
                assert result == 7
    finally:
        await database.dispose()
