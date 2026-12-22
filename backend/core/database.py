"""
Database lifecycle container.

Owns the AsyncEngine and the session factory. Constructed once per
application lifetime in main.py::lifespan and attached to app.state.db
so request-scoped dependencies can reach it via request.app.state.

This replaces the previous module-level engine construction in
api/dependencies.py. The previous pattern made `from api.dependencies
import anything` a side-effecting import (it instantiated a real
connection pool against config.DATABASE_URI as a consequence of the
import statement), which is exactly what makes a codebase test-hostile.

After this refactor:
- Importing from api/dependencies has no I/O side effects.
- Tests construct a Database against an in-memory SQLite URI and
  either supply it via build_app(...) or override get_db directly.
- The engine's lifecycle is bounded by the application's lifecycle —
  dispose() runs in lifespan's finally block on shutdown.
"""
from contextlib import asynccontextmanager
from dataclasses import dataclass
from enum import Enum
from typing import AsyncIterator, cast, Any

from sqlalchemy import event
from sqlalchemy.engine.url import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

# Ledger rows 1341-1343 (THE CONCURRENCY CONTRACT):
#
# The prior state was NOT "no busy timeout" — aiosqlite/sqlite3 default
# to journal_mode=DELETE (the classic rollback journal) plus stdlib
# sqlite3's own default 5.0s busy-wait (sqlite3.connect()'s `timeout`
# parameter, applied even with no explicit connect_args). 16 concurrent
# `PUT /documents/{key}` requests still reproduced 3x unhandled 500
# (OperationalError: database is locked) under that config. Two things
# make that consistent: (1) in rollback-journal (non-WAL) mode, the
# SELECT-then-write shape this app's upsert uses can hit a lock
# *upgrade* (shared -> reserved/exclusive) that fails immediately on
# collision without honoring the connection's busy-wait at all (the
# row-1367 mechanism — the 5.0s default only governs waiting to
# *open* a lock, not every upgrade path), and (2) DELETE-mode writers
# take an exclusive lock on the whole database file for the duration
# of a write transaction, so under real request load the actual
# contention windows exceeded what the 5.0s default absorbed even
# where it did apply. The contract below replaces that implicit,
# partially-effective default with an explicit policy: WAL (so
# readers/writers stop contending for the same whole-file lock and the
# row-1367 upgrade-failure shape no longer applies) plus a deliberate
# 30s busy timeout and synchronous=NORMAL.
#
# The SQLite connection policy has three independent parts, all declared
# here (the single production home where application SQLite connections
# are constructed):
#
#   1. `connect_args={"timeout": SQLITE_BUSY_TIMEOUT_SECONDS}` — aiosqlite
#      passes `timeout` through to `sqlite3.connect()`, which maps to
#      `sqlite3_busy_timeout()`. A connection that finds the database
#      locked retries for up to this many seconds before raising.
#   2. `PRAGMA journal_mode=WAL` and `PRAGMA synchronous=NORMAL` — WAL
#      lets readers and writers proceed concurrently; NORMAL is the
#      documented WAL pairing. This is the concurrency contract recorded
#      in ledger rows 1341-1343.
#   3. `PRAGMA foreign_keys=ON` — SQLite disables FK enforcement by
#      default per connection. Without this pragma the schema's declared
#      foreign keys and ON DELETE actions are inert, so a SQLite database
#      accepts orphan references and behaves differently from PostgreSQL.
#      Set it on every new DBAPI connection before application statements
#      run. The same Database factory is used by the integration fixture
#      so adapter tests exercise the production referential contract.
#
# WAL is persisted in the database file; foreign_keys is connection-local.
# Re-issuing the pragmas on each new connection makes the runtime policy
# explicit for both existing and newly-created database files.
#
# Guarded to sqlite URLs only: `create_async_engine` also serves Postgres
# in this codebase (config.DATABASE_URI is operator-overridable), and
# neither `connect_args={"timeout": ...}` nor `PRAGMA journal_mode` are
# meaningful there — Postgres's MVCC has no equivalent lock-wait knob at
# this layer, and the upsert pattern already avoids dialect-specific SQL
# per backend/CLAUDE.md's "Schema migrations" / adapter posture.
SQLITE_BUSY_TIMEOUT_SECONDS = 30


class SQLiteForeignKeyMode(str, Enum):
    ENFORCED = "enforced"
    MIGRATION_REPAIR = "migration-repair"


class SQLiteTransactionMode(str, Enum):
    DRIVER_MANAGED = "driver-managed"
    EXPLICIT_SNAPSHOT = "explicit-snapshot"


@dataclass(frozen=True)
class SQLiteConnectionPolicy:
    """A named connection policy; special modes are opt-in at their boundary."""

    foreign_keys: SQLiteForeignKeyMode = SQLiteForeignKeyMode.ENFORCED
    transactions: SQLiteTransactionMode = SQLiteTransactionMode.DRIVER_MANAGED


APPLICATION_SQLITE_POLICY = SQLiteConnectionPolicy()
# Alembic's SQLite batch table recreation copies rows into a temporary
# table. SQLite refuses that copy when FK enforcement is ON and legacy
# rows contain dangling references; PRAGMA foreign_keys cannot be toggled
# from inside Alembic's migration transaction. Only the migration engine
# receives this narrowly-scoped exemption. Revision 0006 reconciles the
# declared SET NULL/CASCADE relationships and runs foreign_key_check
# before the application resumes with enforcement enabled.
MIGRATION_SQLITE_POLICY = SQLiteConnectionPolicy(
    foreign_keys=SQLiteForeignKeyMode.MIGRATION_REPAIR,
)
# Stable read snapshots are needed for the multi-query ZIP export only.
# Do not impose explicit BEGIN on request-serving or test connections:
# SQLite's deferred read-to-write upgrade can produce BUSY_SNAPSHOT, and
# shared in-memory test connections can already have an ambient txn.
BACKUP_SNAPSHOT_SQLITE_POLICY = SQLiteConnectionPolicy(
    transactions=SQLiteTransactionMode.EXPLICIT_SNAPSHOT,
)


@dataclass(frozen=True)
class Database:
    """
    Frozen container for an async SQLAlchemy engine + session factory.

    Constructed via Database.from_uri(...) at application startup.
    Disposed via .dispose() at application shutdown.
    """
    engine: AsyncEngine
    session_factory: async_sessionmaker[AsyncSession]

    @classmethod
    def from_uri(
        cls,
        uri: str,
        *,
        echo: bool = False,
        sqlite_policy: SQLiteConnectionPolicy = APPLICATION_SQLITE_POLICY,
    ) -> "Database":
        """
        Construct a Database against a SQLAlchemy URI.

        echo: passes through to create_async_engine; keep False in
            production (controlled via config.SQL_ECHO at the call site).

        For SQLite URIs, always applies busy timeout and WAL/NORMAL.
        Foreign-key enforcement and explicit snapshot transactions are
        selected by a named policy at the migration/export boundary;
        request-serving connections use APPLICATION_SQLITE_POLICY.
        Policies are ignored for non-SQLite URIs.
        """
        is_sqlite = make_url(uri).get_backend_name() == "sqlite"

        connect_args = {}
        if is_sqlite:
            connect_args["timeout"] = SQLITE_BUSY_TIMEOUT_SECONDS
            if sqlite_policy.transactions is SQLiteTransactionMode.EXPLICIT_SNAPSHOT:
                # sqlite3's legacy transaction control omits BEGIN for SELECT.
                # This opt-in mode makes the export's first read establish
                # a stable WAL snapshot across all persistence-unit queries.
                connect_args["isolation_level"] = None

        engine = create_async_engine(uri, echo=echo, connect_args=connect_args)

        if is_sqlite:
            @event.listens_for(engine.sync_engine, "connect")
            def _set_sqlite_pragmas(dbapi_connection, connection_record):
                cursor = dbapi_connection.cursor()
                foreign_keys = (
                    "ON"
                    if sqlite_policy.foreign_keys is SQLiteForeignKeyMode.ENFORCED
                    else "OFF"
                )
                cursor.execute(f"PRAGMA foreign_keys={foreign_keys}")
                cursor.execute("PRAGMA journal_mode=WAL")
                cursor.execute("PRAGMA synchronous=NORMAL")
                cursor.close()

            if sqlite_policy.transactions is SQLiteTransactionMode.EXPLICIT_SNAPSHOT:
                @event.listens_for(engine.sync_engine, "begin")
                def _begin_sqlite_snapshot(connection):
                    # SQLAlchemy may create another Connection wrapper over
                    # the same StaticPool DBAPI connection in tests. It can
                    # already have a physical transaction even though this
                    # wrapper is beginning its own SQLAlchemy transaction.
                    # Never issue a second BEGIN on that DBAPI connection.
                    adapted = connection.connection.dbapi_connection
                    driver_connection: Any = cast(Any, adapted)._connection
                    if driver_connection.in_transaction:
                        return
                    connection.exec_driver_sql("BEGIN")

        session_factory = async_sessionmaker(engine, expire_on_commit=False)
        return cls(engine=engine, session_factory=session_factory)

    @asynccontextmanager
    async def session(self) -> AsyncIterator[AsyncSession]:
        """
        Yield an AsyncSession from the factory inside an async context.
        Used by api.dependencies.get_db.
        """
        async with self.session_factory() as session:
            yield session

    async def dispose(self) -> None:
        """Close the engine's connection pool. Idempotent."""
        await self.engine.dispose()
