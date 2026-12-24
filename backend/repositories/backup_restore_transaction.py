"""repositories/backup_restore_transaction.py

Own the stable target snapshot capability and complete-transaction retry.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import sqlite3
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from typing import AsyncIterator, Final, NewType, TypeVar

from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import Database, database_snapshot_transaction


RestoreTransactionSession = NewType("RestoreTransactionSession", AsyncSession)
RESTORE_TRANSACTION_MAX_ATTEMPTS: Final[int] = 3


class RetryableSnapshotConflict(RuntimeError):
    """The operation's fixed snapshot cannot resolve a concurrent unique winner.

    The exception is meaningful only when the owning transaction is aborted
    and the complete operation is replayed with a newly established snapshot.
    """


_ResultT = TypeVar("_ResultT")


def _is_retryable_database_snapshot_failure(error: DBAPIError) -> bool:
    sqlstate = getattr(error.orig, "sqlstate", None)
    if sqlstate is None:
        sqlstate = getattr(error.orig, "pgcode", None)
    if sqlstate == "40001":
        return True
    sqlite_error_code = getattr(error.orig, "sqlite_errorcode", None)
    return sqlite_error_code == sqlite3.SQLITE_BUSY_SNAPSHOT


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


async def run_restore_transaction(
    database: Database,
    operation: Callable[[RestoreTransactionSession], Awaitable[_ResultT]],
) -> _ResultT:
    """Run and, on snapshot conflicts, replay one complete restore transaction.

    The callback owns every target-dependent read, preflight, and write. A
    retry creates a fresh session and snapshot and reruns the callback from its
    beginning; it never retries only the failed statement. PostgreSQL
    serialization failures use SQLSTATE 40001. Explicit incomplete-snapshot
    conflicts from repository owners use RetryableSnapshotConflict.
    """
    for attempt in range(1, RESTORE_TRANSACTION_MAX_ATTEMPTS + 1):
        try:
            async with database.session() as session:
                async with restore_transaction(session) as restore_session:
                    return await operation(restore_session)
        except RetryableSnapshotConflict:
            if attempt == RESTORE_TRANSACTION_MAX_ATTEMPTS:
                raise
        except DBAPIError as error:
            if (
                attempt == RESTORE_TRANSACTION_MAX_ATTEMPTS
                or not _is_retryable_database_snapshot_failure(error)
            ):
                raise

    raise RuntimeError("restore retry loop exhausted without a transaction result")
