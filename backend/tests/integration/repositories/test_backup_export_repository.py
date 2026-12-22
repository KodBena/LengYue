"""backend/tests/integration/repositories/test_backup_export_repository.py

Adapter integration tests for schema identity and coherent export snapshots.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from pathlib import Path

import pytest
from sqlalchemy import insert, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import Database
from db.schema import (
    card,
    card_tag,
    metadata,
    tag,
    user_display_counters,
)
from domain.backup_archive import AlembicSchemaIdentity, UnversionedSchemaIdentity
from repositories.backup_export_repository import (
    export_cards,
    export_read_snapshot,
    export_schema_identity,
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


async def test_export_cards_keeps_one_wal_snapshot_across_independent_writer_commit(
    tmp_path: Path,
) -> None:
    """A writer commit between export reads must not leak into the archive."""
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

                # A physically independent connection commits after the
                # export's schema-identity reads but before export_cards reads tags.
                async with writer_database.session() as writer:
                    async with writer.begin():
                        tag_id = await writer.scalar(
                            insert(tag)
                            .values(name="committed-during-export")
                            .returning(tag.c.id)
                        )
                        assert tag_id is not None
                        await writer.execute(
                            insert(card_tag).values(
                                card_id=card_ids["root"],
                                tag_id=tag_id,
                            )
                        )

                exported_cards, _ = await export_cards(snapshot, user_id=1)

        assert len(exported_cards) == 1
        assert exported_cards[0].tags == ()

        # The writer's commit is durable and visible after the export snapshot
        # closes; the empty tag list above is isolation, not a missing write.
        async with export_database.session() as observer:
            observed_tags = (
                await observer.scalars(
                    select(tag.c.name)
                    .select_from(
                        tag.join(card_tag, tag.c.id == card_tag.c.tag_id)
                        .join(card, card_tag.c.card_id == card.c.id)
                    )
                    .where(card.c.user_id == 1)
                    .order_by(tag.c.name)
                )
            ).all()
        assert observed_tags == ["committed-during-export"]
    finally:
        await writer_database.dispose()
        await export_database.dispose()
