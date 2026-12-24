"""tests/integration/repositories/test_tag_repository_postgres.py

PostgreSQL 16 concurrency witness for restore-snapshot tag identity resolution.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import asyncio
import os
from collections.abc import Mapping
from uuid import uuid4

import pytest
from sqlalchemy import event, insert, select, text
from sqlalchemy.engine.url import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from core.database import Database
from db.schema import tag
from repositories.backup_restore_transaction import (
    RestoreTransactionSession,
    run_restore_transaction,
)
from repositories.tag_repository import (
    get_or_create_tag_ids,
    get_or_create_tag_ids_for_restore,
)


POSTGRES_TEST_DATABASE_URI = os.environ.get("POSTGRES_TEST_DATABASE_URI")

pytestmark = pytest.mark.integration


@pytest.mark.skipif(
    POSTGRES_TEST_DATABASE_URI is None,
    reason="POSTGRES_TEST_DATABASE_URI is required for the PostgreSQL concurrency witness",
)
async def test_repeatable_read_restore_replays_after_concurrent_tag_creation() -> None:
    assert POSTGRES_TEST_DATABASE_URI is not None
    if make_url(POSTGRES_TEST_DATABASE_URI).database != "lengyue_test":
        raise RuntimeError(
            "The PostgreSQL tag concurrency witness requires the dedicated "
            "'lengyue_test' database"
        )

    schema_name = f"tag_resolution_{uuid4().hex}"
    admin_engine = create_async_engine(POSTGRES_TEST_DATABASE_URI)
    database: Database | None = None
    try:
        async with admin_engine.begin() as connection:
            await connection.execute(text(f'CREATE SCHEMA "{schema_name}"'))

        database_engine = create_async_engine(
            POSTGRES_TEST_DATABASE_URI,
            connect_args={"options": f"-c search_path={schema_name}"},
        )
        database = Database(
            engine=database_engine,
            session_factory=async_sessionmaker(
                database_engine, expire_on_commit=False,
            ),
        )
        async with database.engine.begin() as connection:
            await connection.run_sync(lambda sync_connection: tag.create(sync_connection))

        # Ordinary READ COMMITTED attachment must resolve a concurrent
        # winner without updating the global tag row. Hold the writer's
        # uncommitted unique insert until the reader's INSERT reaches PostgreSQL.
        ordinary_tag_name = f"ordinary-race-{uuid4().hex}"
        writer_session = database.session_factory()
        reader_session = database.session_factory()
        insert_started = asyncio.Event()
        reader_task: asyncio.Task[Mapping[str, int]] | None = None
        listener_registered = False

        def signal_reader_insert(
            _connection: object,
            _cursor: object,
            statement: str,
            _parameters: object,
            _context: object,
            _executemany: bool,
        ) -> None:
            normalized = statement.lower().replace('"', "")
            if normalized.lstrip().startswith("insert into tag"):
                insert_started.set()

        try:
            await writer_session.begin()
            await writer_session.execute(
                insert(tag).values(name=ordinary_tag_name)
            )
            await reader_session.begin()
            event.listen(
                database.engine.sync_engine,
                "before_cursor_execute",
                signal_reader_insert,
            )
            listener_registered = True
            reader_task = asyncio.create_task(
                get_or_create_tag_ids(reader_session, (ordinary_tag_name,))
            )
            await asyncio.wait_for(insert_started.wait(), timeout=10)
            await writer_session.commit()
            ordinary_resolved = await reader_task
            assert ordinary_tag_name in ordinary_resolved
            assert await reader_session.scalar(
                select(tag.c.id).where(tag.c.name == ordinary_tag_name)
            ) == ordinary_resolved[ordinary_tag_name]
        finally:
            if writer_session.in_transaction():
                await writer_session.rollback()
            if reader_task is not None and not reader_task.done():
                try:
                    await reader_task
                except Exception:
                    pass
            if listener_registered:
                event.remove(
                    database.engine.sync_engine,
                    "before_cursor_execute",
                    signal_reader_insert,
                )
            if reader_session.in_transaction():
                await reader_session.rollback()
            await reader_session.close()
            await writer_session.close()

        tag_name = f"snapshot-race-{uuid4().hex}"
        attempts = 0

        async def resolve_in_restore(
            restore_session: RestoreTransactionSession,
        ) -> Mapping[str, int]:
            nonlocal attempts
            assert database is not None
            attempts += 1

            # This SELECT establishes the PostgreSQL REPEATABLE READ snapshot
            # before the independent writer creates the tag.
            visible_tag_id = await restore_session.scalar(
                select(tag.c.id).where(tag.c.name == tag_name)
            )
            isolation = await restore_session.scalar(
                text("SHOW transaction_isolation")
            )
            assert isolation == "repeatable read"

            if attempts == 1:
                assert visible_tag_id is None
                async with database.session() as writer_session:
                    async with writer_session.begin():
                        writer_isolation = await writer_session.scalar(
                            text("SHOW transaction_isolation")
                        )
                        assert writer_isolation == "read committed"
                        inserted = await get_or_create_tag_ids(
                            writer_session, (tag_name,),
                        )
                        assert tag_name in inserted
            else:
                assert visible_tag_id is not None

            # The first attempt cannot see the concurrent winner. The
            # transaction runner must abort and invoke this callback again
            # with a fresh snapshot; the second attempt sees the committed row.
            return await get_or_create_tag_ids_for_restore(
                restore_session, (tag_name,),
            )

        resolved = await run_restore_transaction(database, resolve_in_restore)

        assert attempts == 2
        assert set(resolved) == {tag_name}
        async with database.session() as verification_session:
            stored_id = await verification_session.scalar(
                select(tag.c.id).where(tag.c.name == tag_name)
            )
            assert stored_id == resolved[tag_name]
    finally:
        if database is not None:
            await database.dispose()
        async with admin_engine.begin() as connection:
            await connection.execute(
                text(f'DROP SCHEMA IF EXISTS "{schema_name}" CASCADE')
            )
        await admin_engine.dispose()
