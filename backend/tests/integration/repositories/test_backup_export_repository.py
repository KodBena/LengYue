"""backend/tests/integration/repositories/test_backup_export_repository.py

Adapter integration tests for schema identity and coherent export snapshots.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import delete, insert, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import Database
from db.schema import (
    analysis_bundles,
    card_source,
    game_source,
    metadata,
    user_display_counters,
)
from domain.backup_resource_budget import BackupArchiveResourceBudget
from domain.backup_archive import (
    AlembicSchemaIdentity,
    LibraryRootSource,
    UnversionedSchemaIdentity,
)
from repositories.backup_export_repository import (
    export_cards,
    export_library,
    export_read_snapshot,
    export_schema_identity,
    stream_analysis,
)
from tests.helpers import TreeBuilder

pytestmark = pytest.mark.integration


async def test_schema_identity_is_unversioned_when_version_table_is_absent(
    async_session: AsyncSession,
) -> None:
    async with export_read_snapshot(async_session) as snapshot:
        identity = await export_schema_identity(snapshot)

    assert identity == UnversionedSchemaIdentity(
        kind="unversioned",
        reason="alembic_version table is absent",
    )


async def test_schema_identity_is_unversioned_when_version_table_is_empty(
    async_session: AsyncSession,
) -> None:
    async with export_read_snapshot(async_session) as snapshot:
        await snapshot.execute(
            text(
                "CREATE TABLE alembic_version "
                "(version_num VARCHAR(32) NOT NULL)"
            )
        )
        identity = await export_schema_identity(snapshot)

    assert identity == UnversionedSchemaIdentity(
        kind="unversioned",
        reason="alembic_version has no current revision",
    )


async def test_schema_identity_returns_the_single_alembic_revision(
    async_session: AsyncSession,
) -> None:
    revision = "0006_detached_card_roots"
    async with export_read_snapshot(async_session) as snapshot:
        await snapshot.execute(
            text(
                "CREATE TABLE alembic_version "
                "(version_num VARCHAR(32) NOT NULL)"
            )
        )
        await snapshot.execute(
            text(
                "INSERT INTO alembic_version (version_num) "
                "VALUES (:revision)"
            ),
            {"revision": revision},
        )
        identity = await export_schema_identity(snapshot)

    assert identity == AlembicSchemaIdentity(
        kind="alembic",
        revision=revision,
    )


async def test_export_units_keep_library_roots_consistent_across_writer_commit(
    tmp_path: Path,
) -> None:
    """Cards and Library must reflect one side of a concurrent source deletion."""
    database_uri = f"sqlite+aiosqlite:///{tmp_path / 'export-snapshot.db'}"
    export_database = Database.from_uri(database_uri)
    writer_database = Database.from_uri(database_uri)
    try:
        async with export_database.engine.begin() as connection:
            await connection.run_sync(metadata.create_all)

        async with export_database.session() as seed:
            async with seed.begin():
                builder = TreeBuilder(seed)
                await builder.setup_base()
                card_ids = await builder.build({"root": None})
                await seed.execute(
                    insert(user_display_counters).values(
                        user_id=1,
                        next_card_ordinal=1,
                        next_game_ordinal=1,
                    )
                )
                game_source_id, original_game_id = (
                    await seed.execute(
                        select(game_source.c.id, game_source.c.client_game_id)
                        .where(game_source.c.user_id == 1)
                    )
                ).one()
                await seed.execute(
                    text(
                        "CREATE TABLE alembic_version "
                        "(version_num VARCHAR(32) NOT NULL)"
                    )
                )
                await seed.execute(
                    text(
                        "INSERT INTO alembic_version (version_num) "
                        "VALUES ('0006_detached_card_roots')"
                    )
                )

        # Warm the independent writer engine before the export pins its WAL
        # snapshot. This also proves both engines point at the same WAL file.
        async with writer_database.engine.connect() as connection:
            journal_mode = await connection.scalar(text("PRAGMA journal_mode"))
        assert journal_mode == "wal"

        async with export_database.session() as reader:
            async with export_read_snapshot(reader) as snapshot:
                backend_schema = await export_schema_identity(snapshot)
                assert backend_schema == AlembicSchemaIdentity(
                    kind="alembic",
                    revision="0006_detached_card_roots",
                )
                exported_cards, _ = await export_cards(snapshot, user_id=1)
                assert len(exported_cards) == 1
                assert isinstance(exported_cards[0].source, LibraryRootSource)
                assert exported_cards[0].source.client_game_id == original_game_id

                # Deleting a Library root is a declared SET NULL transition.
                # It commits on a different engine after Cards has read the
                # old identity but before the Library unit reads its rows.
                async with writer_database.session() as writer:
                    async with writer.begin():
                        await writer.execute(
                            delete(game_source).where(
                                game_source.c.id == game_source_id
                            )
                        )

                exported_library, _ = await export_library(snapshot, user_id=1)

        assert len(exported_library) == 1
        assert exported_library[0].client_game_id == original_game_id

        # The delete committed, and the FK action detached the live card, but
        # neither post-commit state may leak into the earlier export snapshot.
        async with export_database.session() as observer:
            remaining_library_ids = (
                await observer.scalars(
                    select(game_source.c.client_game_id)
                    .where(game_source.c.user_id == 1)
                )
            ).all()
            current_source_id = await observer.scalar(
                select(card_source.c.game_source_id)
                .where(card_source.c.card_id == card_ids["root"])
            )
        assert remaining_library_ids == []
        assert current_source_id is None
    finally:
        await writer_database.dispose()
        await export_database.dispose()


async def test_stream_analysis_rejects_oversized_payload_before_loading_blob(
    seeded_session: tuple[AsyncSession, TreeBuilder],
) -> None:
    session, _ = seeded_session
    board_id = uuid4()
    await session.execute(
        insert(analysis_bundles).values(
            user_id=1,
            board_id=board_id,
            scheme="json+gzip",
            payload=b"small",
            record_count=1,
            byte_size=5,
            format_descriptor=None,
            uncompressed_byte_size=5,
        )
    )
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=32,
        non_analysis_storage_limit_bytes=32,
        max_single_analysis_payload_bytes=4,
    )

    await session.commit()
    with pytest.raises(ValueError, match="single-payload resource budget"):
        async with export_read_snapshot(session) as snapshot:
            async for _ in stream_analysis(
                snapshot, user_id=1, resource_budget=budget,
            ):
                pytest.fail(
                    "oversized Analysis payload must be refused before yielding"
                )


async def test_stream_analysis_rejects_aggregate_overage_before_loading_payloads(
    seeded_session: tuple[AsyncSession, TreeBuilder],
) -> None:
    session, _ = seeded_session
    for _ in range(2):
        await session.execute(
            insert(analysis_bundles).values(
                user_id=1,
                board_id=uuid4(),
                scheme="json+gzip",
                payload=b"1234",
                record_count=1,
                byte_size=4,
                format_descriptor=None,
                uncompressed_byte_size=4,
            )
        )
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=7,
        non_analysis_storage_limit_bytes=32,
        max_single_analysis_payload_bytes=4,
    )

    await session.commit()
    with pytest.raises(ValueError, match="tenant Analysis payloads occupy"):
        async with export_read_snapshot(session) as snapshot:
            async for _ in stream_analysis(
                snapshot, user_id=1, resource_budget=budget,
            ):
                pytest.fail(
                    "aggregate Analysis overage must be refused before yielding"
                )
