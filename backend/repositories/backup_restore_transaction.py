"""repositories/backup_restore_transaction.py

Own the stable target snapshot capability used across restore preflights and writes.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator, NewType

from sqlalchemy.ext.asyncio import AsyncSession

from core.database import database_snapshot_transaction


RestoreTransactionSession = NewType("RestoreTransactionSession", AsyncSession)


@asynccontextmanager
async def restore_transaction(
    session: AsyncSession,
) -> AsyncIterator[RestoreTransactionSession]:
    """Own one stable target snapshot across restore preflights and writes.

    A restore session can only be obtained after the shared database boundary
    has established SQLite's physical read transaction or PostgreSQL's
    REPEATABLE READ transaction.
    """
    async with database_snapshot_transaction(session) as snapshot:
        yield RestoreTransactionSession(snapshot)



