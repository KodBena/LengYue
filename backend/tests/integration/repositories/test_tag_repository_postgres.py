"""tests/integration/repositories/test_tag_repository_postgres.py

PostgreSQL 16 concurrency witness for restore-snapshot tag identity resolution.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import os
from collections.abc import Mapping
from uuid import uuid4

import pytest
from sqlalchemy import event, select, text
from sqlalchemy.engine.interfaces import DBAPIConnection
from sqlalchemy.engine.url import make_url
from sqlalchemy.ext.asyncio import create_async_engine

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
    database = Database.from_uri(POSTGRES_TEST_DATABASE_URI)
    try:
        async with admin_engine.begin() as connection:
            await connection.execute(text(f'CREATE SCHEMA "{schema_name}"'))

        def set_search_path(
            dbapi_connection: DBAPIConnection,
            _connection_record: object,
        ) -> None:
            cursor = dbapi_connection.cursor()
            try:
                cursor.execute(f'SET search_path TO "{schema_name}"')
            finally:
                cursor.close()

        event.listen(
            database.engine.sync_engine,
            "connect",
            set_search_path,
        )
        async with database.engine.begin() as connection:
            await connection.run_sync(lambda sync_connection: tag.create(sync_connection))

        tag_name = f"snapshot-race-{uuid4().hex}"
        attempts = 0

        async def resolve_in_restore(
            restore_session: RestoreTransactionSession,
        ) -> Mapping[str, int]:
            nonlocal attempts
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
        await database.dispose()
        async with admin_engine.begin() as connection:
            await connection.execute(
                text(f'DROP SCHEMA IF EXISTS "{schema_name}" CASCADE')
            )
        await admin_engine.dispose()
