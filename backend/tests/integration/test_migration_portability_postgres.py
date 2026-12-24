"""tests/integration/test_migration_portability_postgres.py
PostgreSQL witness for Alembic revisions 0004 and 0005.

License: Public Domain (The Unlicense)"""
from __future__ import annotations

import asyncio
import os
from typing import NewType
from uuid import UUID

import pytest
from sqlalchemy import inspect, insert, text
from sqlalchemy.engine import Connection, make_url
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import command
from alembic.config import Config

from db.schema import card, card_source, game_source, metadata, normalized_position, users

POSTGRES_TEST_DATABASE_URI = os.environ.get("POSTGRES_TEST_DATABASE_URI")
DedicatedTestDatabaseUri = NewType("DedicatedTestDatabaseUri", str)

pytestmark = pytest.mark.integration


def _alembic_config(uri: DedicatedTestDatabaseUri) -> Config:
    backend_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    cfg = Config(os.path.join(backend_root, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(backend_root, "alembic"))
    cfg.set_main_option("sqlalchemy.url", uri)
    return cfg


def _dedicated_test_database_uri(uri: str) -> DedicatedTestDatabaseUri:
    """Validate and brand the URI before any destructive database operation."""
    database = make_url(uri).database
    if database != "lengyue_test":
        raise RuntimeError(
            "The PostgreSQL migration witness drops and recreates the public "
            "schema; POSTGRES_TEST_DATABASE_URI must target the dedicated "
            "'lengyue_test' database (received database name "
            f"{database!r})."
        )
    return DedicatedTestDatabaseUri(uri)


def _pre_0004_schema(connection: Connection) -> None:
    """Remove revision-0004 additions and restore its predecessor nullability."""
    connection.execute(text("DROP INDEX IF EXISTS uniq_game_source_user_display_ordinal"))
    connection.execute(text("DROP INDEX IF EXISTS uniq_card_user_display_ordinal"))
    connection.execute(text("DROP INDEX IF EXISTS ix_card_public_id"))
    connection.execute(text("ALTER TABLE game_source DROP COLUMN display_ordinal"))
    connection.execute(text("ALTER TABLE card DROP COLUMN display_ordinal"))
    connection.execute(text("ALTER TABLE card DROP COLUMN public_id"))
    connection.execute(text("ALTER TABLE game_source ALTER COLUMN client_game_id DROP NOT NULL"))


def _schema_state(connection: Connection) -> tuple[dict[str, bool], dict[str, bool], set[str], set[str]]:
    inspector = inspect(connection)
    card_nullable = {
        column["name"]: bool(column["nullable"])
        for column in inspector.get_columns("card")
    }
    source_nullable = {
        column["name"]: bool(column["nullable"])
        for column in inspector.get_columns("game_source")
    }
    card_indexes = {index["name"] for index in inspector.get_indexes("card")}
    source_indexes = {index["name"] for index in inspector.get_indexes("game_source")}
    return card_nullable, source_nullable, card_indexes, source_indexes


def test_postgresql_migration_witness_rejects_non_test_database():
    """Pin the refusal boundary before any destructive schema operation."""
    with pytest.raises(RuntimeError, match="lengyue_test"):
        _dedicated_test_database_uri(
            "postgresql+psycopg://postgres:postgres@localhost:5432/production"
        )


@pytest.mark.skipif(
    POSTGRES_TEST_DATABASE_URI is None,
    reason="POSTGRES_TEST_DATABASE_URI is required for the PostgreSQL migration witness",
)
async def test_postgresql_revisions_0004_and_0005_upgrade_and_full_downgrade_preserve_schema_and_rows():
    """Exercise native PostgreSQL transitions and every downgrade to baseline."""
    assert POSTGRES_TEST_DATABASE_URI is not None
    uri = _dedicated_test_database_uri(POSTGRES_TEST_DATABASE_URI)

    import core.config

    previous_database_uri = core.config.config.DATABASE_URI
    core.config.config.DATABASE_URI = uri
    engine = create_async_engine(uri)
    try:
        async with engine.begin() as conn:
            # The name guard above is mandatory: this test intentionally
            # destroys and reconstructs the isolated test database schema.
            await conn.execute(text("DROP SCHEMA public CASCADE"))
            await conn.execute(text("CREATE SCHEMA public"))
            await conn.run_sync(metadata.create_all)
            await conn.run_sync(_pre_0004_schema)

            await conn.execute(insert(users).values(
                id=1, username="migration-test", has_password=False,
            ))
            position_id = (
                await conn.execute(
                    insert(normalized_position)
                    .values(content_hash=bytes((0xAB,)), canonical_content="(;FF[4]SZ[19])")
                    .returning(normalized_position.c.id)
                )
            ).scalar_one()
            source_id = (
                await conn.execute(
                    insert(game_source)
                    .values(
                        position_id=position_id,
                        user_id=1,
                        description="PostgreSQL migration fixture",
                        client_game_id=None,
                    )
                    .returning(game_source.c.id)
                )
            ).scalar_one()
            card_id = (
                await conn.execute(
                    insert(card)
                    .values(num_moves=5, alpha=3.0, beta=3.0, t=1.0, user_id=1)
                    .returning(card.c.id)
                )
            ).scalar_one()
            await conn.execute(insert(card_source).values(
                card_id=card_id,
                game_source_id=source_id,
                is_primary_source=True,
            ))

        cfg = _alembic_config(uri)
        await asyncio.to_thread(command.stamp, cfg, "0003_analysis_bundle_v2_columns")
        await asyncio.to_thread(command.upgrade, cfg, "0005_normalize_uuid_bind_format")

        async with engine.connect() as conn:
            card_nullable, source_nullable, card_indexes, source_indexes = (
                await conn.run_sync(_schema_state)
            )
            assert card_nullable["display_ordinal"] is False
            assert card_nullable["public_id"] is False
            assert source_nullable["display_ordinal"] is False
            assert source_nullable["client_game_id"] is False
            assert "uniq_card_user_display_ordinal" in card_indexes
            assert "ix_card_public_id" in card_indexes
            assert "uniq_game_source_user_display_ordinal" in source_indexes
            assert "uniq_game_source_user_client_game_id" in source_indexes

            source_row = (
                await conn.execute(
                    text(
                        "SELECT id, client_game_id, display_ordinal "
                        "FROM game_source WHERE id = :source_id"
                    ),
                    {"source_id": source_id},
                )
            ).one()
            assert source_row[1] is not None
            generated_source_id = UUID(str(source_row[1]))
            assert generated_source_id.version == 4
            assert source_row[2] == 1

            public_id = (
                await conn.execute(
                    text("SELECT public_id FROM card WHERE id = :card_id"),
                    {"card_id": card_id},
                )
            ).scalar_one()
            generated_public_id = UUID(str(public_id))
            assert generated_public_id.version == 4

            foreign_key_targets = await conn.run_sync(
                lambda sync_conn: {
                    foreign_key["referred_table"]
                    for foreign_key in inspect(sync_conn).get_foreign_keys("card_source")
                }
            )
            assert {"card", "game_source"} <= foreign_key_targets

        await asyncio.to_thread(command.downgrade, cfg, "0001_baseline")

        async with engine.connect() as conn:
            card_nullable, source_nullable, card_indexes, source_indexes = (
                await conn.run_sync(_schema_state)
            )
            assert "display_ordinal" not in card_nullable
            assert "public_id" not in card_nullable
            assert "display_ordinal" not in source_nullable
            assert source_nullable["client_game_id"] is True

            analysis_columns = await conn.run_sync(
                lambda sync_conn: {column["name"] for column in inspect(sync_conn).get_columns("analysis_bundles")}
            )
            assert "format_descriptor" not in analysis_columns
            assert "uncompressed_byte_size" not in analysis_columns

            preserved_card = (
                await conn.execute(
                    text("SELECT id FROM card WHERE id = :card_id"),
                    {"card_id": card_id},
                )
            ).scalar_one()
            preserved_source = (
                await conn.execute(
                    text(
                        "SELECT id, client_game_id FROM game_source WHERE id = :source_id"
                    ),
                    {"source_id": source_id},
                )
            ).one()
            assert preserved_card == card_id
            assert preserved_source[1] is not None
    finally:
        await engine.dispose()
        core.config.config.DATABASE_URI = previous_database_uri
