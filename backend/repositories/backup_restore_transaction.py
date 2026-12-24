"""repositories/backup_restore_transaction.py

Own the stable target snapshot capability and complete-transaction retry.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import asyncio
import logging
import random
import sqlite3
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from enum import Enum
from typing import AsyncIterator, Final, NewType, TypeVar

from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import Database, database_snapshot_transaction


RestoreTransactionSession = NewType("RestoreTransactionSession", AsyncSession)
RESTORE_TRANSACTION_MAX_ATTEMPTS: Final[int] = 3
RESTORE_RETRY_INITIAL_DELAY_SECONDS: Final[float] = 0.05
RESTORE_RETRY_MAX_DELAY_SECONDS: Final[float] = 0.5
RESTORE_RETRY_JITTER_FRACTION: Final[float] = 0.25

logger = logging.getLogger(__name__)


class RestoreRetryReason(str, Enum):
    """Closed set of transient failures replayable at the restore boundary."""

    SNAPSHOT_CONFLICT = "snapshot_conflict"
    POSTGRES_SERIALIZATION_FAILURE = "postgres_serialization_failure"
    POSTGRES_DEADLOCK = "postgres_deadlock"
    SQLITE_BUSY_SNAPSHOT = "sqlite_busy_snapshot"


class RetryableSnapshotConflict(RuntimeError):
    """The operation's fixed snapshot cannot resolve a concurrent unique winner.

    The exception is meaningful only when the owning transaction is aborted
    and the complete operation is replayed with a newly established snapshot.
    """


_ResultT = TypeVar("_ResultT")


def _retry_reason_for_database_failure(
    error: DBAPIError,
) -> RestoreRetryReason | None:
    sqlstate = getattr(error.orig, "sqlstate", None)
    if sqlstate is None:
        sqlstate = getattr(error.orig, "pgcode", None)
    if sqlstate == "40001":
        return RestoreRetryReason.POSTGRES_SERIALIZATION_FAILURE
    if sqlstate == "40P01":
        return RestoreRetryReason.POSTGRES_DEADLOCK
    sqlite_error_code = getattr(error.orig, "sqlite_errorcode", None)
    if sqlite_error_code == sqlite3.SQLITE_BUSY_SNAPSHOT:
        return RestoreRetryReason.SQLITE_BUSY_SNAPSHOT
    return None


def _retry_delay_seconds(failed_attempt: int) -> float:
    """Return bounded exponential backoff with multiplicative jitter."""
    if failed_attempt < 1:
        raise ValueError("failed_attempt must be positive")
    ceiling = min(
        RESTORE_RETRY_MAX_DELAY_SECONDS,
        RESTORE_RETRY_INITIAL_DELAY_SECONDS * (2 ** (failed_attempt - 1)),
    )
    return random.uniform(
        ceiling * (1.0 - RESTORE_RETRY_JITTER_FRACTION),
        min(
            RESTORE_RETRY_MAX_DELAY_SECONDS,
            ceiling * (1.0 + RESTORE_RETRY_JITTER_FRACTION),
        ),
    )


async def _wait_before_restore_retry(
    failed_attempt: int,
    reason: RestoreRetryReason,
) -> None:
    delay = _retry_delay_seconds(failed_attempt)
    logger.warning(
        "Retrying complete restore transaction after %s; next attempt %d/%d "
        "in %.3f seconds",
        reason.value,
        failed_attempt + 1,
        RESTORE_TRANSACTION_MAX_ATTEMPTS,
        delay,
    )
    await asyncio.sleep(delay)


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
    """Run and replay a complete restore transaction on typed transient conflicts.

    The callback owns every target-dependent read, preflight, and write. A
    retry creates a fresh session and snapshot and reruns the callback from its
    beginning; it never retries only the failed statement. PostgreSQL
    serialization failures (40001), deadlocks (40P01), SQLite WAL snapshot
    conflicts, and explicit incomplete-snapshot conflicts are retried. Other
    database failures propagate immediately.
    """
    for attempt in range(1, RESTORE_TRANSACTION_MAX_ATTEMPTS + 1):
        try:
            async with database.session() as session:
                async with restore_transaction(session) as restore_session:
                    return await operation(restore_session)
        except RetryableSnapshotConflict:
            if attempt == RESTORE_TRANSACTION_MAX_ATTEMPTS:
                raise
            await _wait_before_restore_retry(
                attempt, RestoreRetryReason.SNAPSHOT_CONFLICT,
            )
        except DBAPIError as error:
            reason = _retry_reason_for_database_failure(error)
            if attempt == RESTORE_TRANSACTION_MAX_ATTEMPTS or reason is None:
                raise
            await _wait_before_restore_retry(attempt, reason)

    raise RuntimeError("restore retry loop exhausted without a transaction result")
