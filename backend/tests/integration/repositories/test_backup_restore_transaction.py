"""tests/integration/repositories/test_backup_restore_transaction.py

Integration witnesses for complete restore transaction retry semantics.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import logging

import pytest
from sqlalchemy.exc import DBAPIError

import repositories.backup_restore_transaction as transaction_module
from core.database import Database
from repositories.backup_restore_transaction import (
    RESTORE_RETRY_MAX_DELAY_SECONDS,
    RestoreTransactionSession,
    run_restore_transaction,
)


pytestmark = pytest.mark.integration


class _PostgreSQLDeadlock(Exception):
    sqlstate = "40P01"


async def test_restore_transaction_retries_deadlock_with_bounded_logged_backoff(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    database = Database.from_uri("sqlite+aiosqlite:///:memory:")
    attempts = 0
    delays: list[float] = []

    async def record_sleep(delay: float) -> None:
        delays.append(delay)

    monkeypatch.setattr(transaction_module.asyncio, "sleep", record_sleep)

    async def operation(
        _restore_session: RestoreTransactionSession,
    ) -> str:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise DBAPIError(
                "synthetic restore statement",
                {},
                _PostgreSQLDeadlock("deadlock detected"),
            )
        return "restored"

    try:
        with caplog.at_level(
            logging.WARNING,
            logger="repositories.backup_restore_transaction",
        ):
            result = await run_restore_transaction(database, operation)
        assert result == "restored"
        assert attempts == 2
        assert len(delays) == 1
        assert 0 < delays[0] <= RESTORE_RETRY_MAX_DELAY_SECONDS
        assert "postgres_deadlock" in caplog.text
        assert "attempt 2/3" in caplog.text
    finally:
        await database.dispose()
