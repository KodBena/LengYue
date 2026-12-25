"""tests/integration/test_database_connection_policy.py

SQLite connection-policy tests for application and Alembic boundaries.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest

from sqlalchemy import text
from sqlalchemy.engine import Connection

from core.database import (
    MINIMUM_SQLITE_RUNTIME_VERSION,
    AlembicDatabase,
    Database,
    SupportedDatabaseDialect,
    SupportedSQLiteRuntime,
)

pytestmark = pytest.mark.integration


async def _foreign_keys_enabled(database: Database) -> int:
    async with database.engine.connect() as connection:
        value = await connection.scalar(text("PRAGMA foreign_keys"))
    assert value is not None
    return int(value)


async def test_application_connection_reports_a_supported_sqlite_runtime():
    database = Database.from_uri("sqlite+aiosqlite:///:memory:")
    try:
        assert database.dialect is SupportedDatabaseDialect.SQLITE
        async with database.engine.connect() as connection:
            raw_version = await connection.scalar(text("SELECT sqlite_version()"))
        assert isinstance(raw_version, str)
        runtime = SupportedSQLiteRuntime.from_version_string(raw_version)
        assert runtime.version >= MINIMUM_SQLITE_RUNTIME_VERSION
    finally:
        await database.dispose()


async def test_application_sqlite_connections_enforce_foreign_keys():
    database = Database.from_uri("sqlite+aiosqlite:///:memory:")
    try:
        assert await _foreign_keys_enabled(database) == 1
    finally:
        await database.dispose()


async def test_alembic_connection_reports_a_supported_sqlite_runtime():
    migration_database = AlembicDatabase.from_uri(
        "sqlite+aiosqlite:///:memory:"
    )
    observed_version: str | None = None

    def inspect_runtime(connection: Connection) -> None:
        nonlocal observed_version
        value = connection.exec_driver_sql(
            "SELECT sqlite_version()"
        ).scalar_one()
        assert isinstance(value, str)
        observed_version = value

    try:
        await migration_database.run_alembic(inspect_runtime)
    finally:
        await migration_database.dispose()

    assert observed_version is not None
    runtime = SupportedSQLiteRuntime.from_version_string(observed_version)
    assert runtime.version >= MINIMUM_SQLITE_RUNTIME_VERSION


async def test_alembic_fk_exemption_commits_a_valid_migration_sequence(tmp_path):
    uri = f"sqlite+aiosqlite:///{tmp_path / 'migration-fk-valid.db'}"
    migration_database = AlembicDatabase.from_uri(uri)

    def migration_with_valid_reference(connection: Connection) -> None:
        assert connection.exec_driver_sql(
            "PRAGMA foreign_keys"
        ).scalar_one() == 0
        connection.exec_driver_sql(
            "CREATE TABLE migration_fk_parent (id INTEGER PRIMARY KEY)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE migration_fk_child ("
            "id INTEGER PRIMARY KEY, "
            "parent_id INTEGER NOT NULL REFERENCES migration_fk_parent(id)"
            ")"
        )
        connection.exec_driver_sql(
            "INSERT INTO migration_fk_parent (id) VALUES (1)"
        )
        connection.exec_driver_sql(
            "INSERT INTO migration_fk_child (id, parent_id) VALUES (1, 1)"
        )

    try:
        await migration_database.run_alembic(migration_with_valid_reference)
    finally:
        await migration_database.dispose()

    # A valid migration sequence passes the mandatory final audit and commits.
    application_database = Database.from_uri(uri)
    try:
        async with application_database.engine.connect() as connection:
            assert await connection.scalar(text("PRAGMA foreign_keys")) == 1
            assert await connection.scalar(
                text("SELECT COUNT(*) FROM migration_fk_child")
            ) == 1
    finally:
        await application_database.dispose()


async def test_alembic_fk_exemption_is_audited_and_rolled_back_before_commit(tmp_path):
    uri = f"sqlite+aiosqlite:///{tmp_path / 'migration-fk-audit.db'}"
    migration_database = AlembicDatabase.from_uri(uri)

    def migration_with_invalid_reference(connection: Connection) -> None:
        assert connection.exec_driver_sql(
            "PRAGMA foreign_keys"
        ).scalar_one() == 0
        connection.exec_driver_sql(
            "CREATE TABLE migration_fk_parent (id INTEGER PRIMARY KEY)"
        )
        connection.exec_driver_sql(
            "CREATE TABLE migration_fk_child ("
            "id INTEGER PRIMARY KEY, "
            "parent_id INTEGER NOT NULL REFERENCES migration_fk_parent(id)"
            ")"
        )
        connection.exec_driver_sql(
            "INSERT INTO migration_fk_child (id, parent_id) VALUES (1, 999)"
        )

    try:
        with pytest.raises(
            RuntimeError,
            match="foreign_key_check found unresolved references",
        ):
            await migration_database.run_alembic(migration_with_invalid_reference)
    finally:
        await migration_database.dispose()

    # The post-sequence audit failed inside the outer migration transaction.
    # Its exception must roll back both the DDL and the invalid row.
    application_database = Database.from_uri(uri)
    try:
        async with application_database.engine.connect() as connection:
            table_count = await connection.scalar(
                text(
                    "SELECT COUNT(*) FROM sqlite_master "
                    "WHERE type = 'table' AND name IN "
                    "('migration_fk_parent', 'migration_fk_child')"
                )
            )
            assert table_count == 0
            assert await connection.scalar(text("PRAGMA foreign_keys")) == 1
    finally:
        await application_database.dispose()


async def test_application_sqlite_factory_leaves_explicit_begin_to_the_caller():
    database = Database.from_uri("sqlite+aiosqlite:///:memory:")
    try:
        async with database.session() as session:
            async with session.begin():
                # This is a connection-policy regression only: Database must
                # not install a global begin hook or alter sqlite3's
                # transaction-control mode. Snapshot isolation is exercised
                # with a file-backed independent writer in
                # test_backup_export_repository.py.
                await session.execute(text("BEGIN"))
                await session.execute(text("CREATE TABLE snapshot_probe (value INTEGER)"))
                await session.execute(text("INSERT INTO snapshot_probe VALUES (7)"))
                result = await session.scalar(
                    text("SELECT value FROM snapshot_probe")
                )
                assert result == 7
    finally:
        await database.dispose()
