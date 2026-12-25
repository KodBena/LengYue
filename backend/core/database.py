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

SQLite runtime compatibility is validated against the version reported by
the actual DBAPI connection before application statements or Alembic DDL
run. Alembic uses a separate connection profile whose SQLite FK exemption
is coupled to a whole-sequence integrity check before its transaction commits.

License: Public Domain (The Unlicense)
"""
from contextlib import asynccontextmanager
from dataclasses import dataclass
from enum import Enum
from typing import AsyncIterator, Callable, Protocol, Sequence

from sqlalchemy import event, text
from sqlalchemy.engine import Connection
from sqlalchemy.engine.interfaces import DBAPIConnection
from sqlalchemy.engine.url import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

# SQLite RETURNING is used by production DML and first appeared in 3.35.0.
# This is the single product compatibility floor; see REQUIREMENTS.md for
# the feature provenance, tested points, and the distinction from deployment
# advice. The capability below is the only constructor that accepts a
# runtime version for application use.
@dataclass(frozen=True, order=True, slots=True)
class SQLiteVersion:
    """A parsed, comparable SQLite release version."""

    major: int
    minor: int
    patch: int

    def __post_init__(self) -> None:
        components = (self.major, self.minor, self.patch)
        if any(type(component) is not int or component < 0 for component in components):
            raise InvalidSQLiteRuntimeVersion(
                "SQLite version components must be non-negative integers; "
                f"received {components!r}"
            )

    @classmethod
    def parse(cls, raw: str) -> "SQLiteVersion":
        """Parse the canonical three-component version returned by SQLite."""
        if not isinstance(raw, str):
            raise InvalidSQLiteRuntimeVersion(
                f"SQLite runtime returned a non-text version: {raw!r}"
            )
        components = raw.split(".")
        if (
            len(components) != 3
            or any(not component or not component.isascii() or not component.isdigit()
                   for component in components)
        ):
            raise InvalidSQLiteRuntimeVersion(
                f"SQLite runtime returned malformed version {raw!r}; "
                "expected three dot-separated decimal components"
            )
        return cls(
            int(components[0]),
            int(components[1]),
            int(components[2]),
        )

    def __str__(self) -> str:
        return f"{self.major}.{self.minor}.{self.patch}"


class SQLiteRuntimeCompatibilityError(RuntimeError):
    """The actual SQLite connection cannot establish the declared runtime contract."""


class InvalidSQLiteRuntimeVersion(SQLiteRuntimeCompatibilityError):
    """SQLite supplied a version value that cannot be parsed as a release version."""


MINIMUM_SQLITE_RUNTIME_VERSION = SQLiteVersion(3, 35, 0)


class _SQLiteVersionCursor(Protocol):
    """The narrow cursor capability needed to read the SQLite library version."""

    def execute(self, statement: str) -> object: ...

    def fetchone(self) -> Sequence[object] | None: ...

    def close(self) -> None: ...


class _SQLiteVersionConnection(Protocol):
    """The narrow DBAPI connection capability used by the runtime boundary."""

    def cursor(self) -> _SQLiteVersionCursor: ...


class UnsupportedSQLiteRuntimeVersion(SQLiteRuntimeCompatibilityError):
    """The actual SQLite runtime is older than the application's feature floor."""

    def __init__(self, observed: SQLiteVersion) -> None:
        self.observed = observed
        self.required = MINIMUM_SQLITE_RUNTIME_VERSION
        super().__init__(
            f"SQLite {observed} is unsupported; LengYue requires SQLite "
            f">={self.required} because production DML uses the SQLite "
            "RETURNING clause. Upgrade the SQLite library used by this "
            "backend process; changing the host sqlite3 executable alone "
            "does not change this connection's runtime."
        )


@dataclass(frozen=True, slots=True)
class SupportedSQLiteRuntime:
    """A SQLite runtime value that has passed the repository's version floor."""

    version: SQLiteVersion

    def __post_init__(self) -> None:
        if self.version < MINIMUM_SQLITE_RUNTIME_VERSION:
            raise UnsupportedSQLiteRuntimeVersion(self.version)

    @classmethod
    def from_version_string(cls, raw: str) -> "SupportedSQLiteRuntime":
        return cls(SQLiteVersion.parse(raw))


class UnsupportedDatabaseDialectError(RuntimeError):
    """A SQLAlchemy dialect for which this backend has no declared contract."""


class SupportedDatabaseDialect(str, Enum):
    """The closed set of SQLAlchemy dialects this backend currently supports."""

    SQLITE = "sqlite"
    POSTGRESQL = "postgresql"

    @property
    def display_name(self) -> str:
        """Return the operator-facing label, distinct from the SQLAlchemy key."""
        if self is SupportedDatabaseDialect.SQLITE:
            return "SQLite"
        return "PostgreSQL"


def supported_database_dialect(name: str) -> SupportedDatabaseDialect:
    """Translate a SQLAlchemy backend name into the closed supported set."""
    try:
        return SupportedDatabaseDialect(name)
    except ValueError as exc:
        supported = ", ".join(
            dialect.display_name for dialect in SupportedDatabaseDialect
        )
        raise UnsupportedDatabaseDialectError(
            f"Database dialect {name!r} is not supported; this backend supports "
            f"{supported}. See REQUIREMENTS.md before adding another dialect."
        ) from exc


def _validate_sqlite_connection_runtime(
    dbapi_connection: _SQLiteVersionConnection,
) -> SupportedSQLiteRuntime:
    """Mint a supported-runtime capability from this exact DBAPI connection."""
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("SELECT sqlite_version()")
        row = cursor.fetchone()
    finally:
        cursor.close()

    if not row or not isinstance(row[0], str):
        raise InvalidSQLiteRuntimeVersion(
            "SQLite connection did not return a textual value from sqlite_version()"
        )
    return SupportedSQLiteRuntime.from_version_string(row[0])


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
# readers/writers stop contending for the same whole-file lock and
# the row-1367 upgrade-failure shape no longer applies) plus a
# deliberate 30s busy timeout and synchronous=NORMAL.
#
# The SQLite connection policy has three independent parts, all declared
# here (the single production home where application SQLite connections
# are constructed):
#
#   1. `connect_args={"timeout": SQLITE_BUSY_TIMEOUT_SECONDS}` — aiosqlite
#      passes `timeout` through to `sqlite3.connect()`, which maps to
#      `sqlite3_busy_timeout()`. A connection that finds the database
#      locked waits for up to this many seconds before raising.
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
# Guarded to SQLite URLs only: PostgreSQL's MVCC has no equivalent lock-wait
# knob at this layer. SQLite-specific connection arguments and PRAGMAs are
# not installed on PostgreSQL connections.


@asynccontextmanager
async def database_snapshot_transaction(
    session: AsyncSession,
) -> AsyncIterator[AsyncSession]:
    """Run database reads and writes against one stable snapshot.

    SQLite's legacy sqlite3 transaction mode does not issue a physical BEGIN
    for SELECT, even when SQLAlchemy has an active Session transaction. The
    explicit BEGIN below makes the first read establish a WAL snapshot.
    PostgreSQL must select REPEATABLE READ before its first statement.
    Unknown dialects fail closed rather than silently weakening the contract.
    """
    bind = session.bind
    if bind is None:
        raise RuntimeError(
            "consistent database snapshots require a session bound to one database"
        )
    dialect = supported_database_dialect(bind.dialect.name)

    async with session.begin():
        if dialect is SupportedDatabaseDialect.SQLITE:
            await session.execute(text("BEGIN"))
        else:
            await session.connection(
                execution_options={"isolation_level": "REPEATABLE READ"}
            )
        yield session


SQLITE_BUSY_TIMEOUT_SECONDS = 30


class _SQLiteConnectionProfile(str, Enum):
    """The only SQLite connection profiles the database layer may construct."""

    APPLICATION = "application"
    ALEMBIC = "alembic"


def _create_database_engine(
    uri: str,
    *,
    echo: bool,
    sqlite_profile: _SQLiteConnectionProfile,
) -> tuple[AsyncEngine, SupportedDatabaseDialect]:
    """Build the shared engine substrate for one closed dialect and profile."""
    dialect = supported_database_dialect(make_url(uri).get_backend_name())
    is_sqlite = dialect is SupportedDatabaseDialect.SQLITE

    connect_args: dict[str, int] = {}
    if is_sqlite:
        connect_args["timeout"] = SQLITE_BUSY_TIMEOUT_SECONDS

    engine = create_async_engine(uri, echo=echo, connect_args=connect_args)

    if is_sqlite:
        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragmas(
            dbapi_connection: DBAPIConnection, connection_record: object,
        ) -> None:
            # This query is deliberately against the DBAPI connection being
            # admitted to the pool. sqlite3.sqlite_version from the host
            # interpreter or CLI is not a witness for this connection. The
            # capability constructor refuses a runtime below 3.35.0 before
            # any DDL, migration statement, or application query can run.
            _validate_sqlite_connection_runtime(dbapi_connection)

            cursor = dbapi_connection.cursor()
            foreign_keys = (
                "ON"
                if sqlite_profile is _SQLiteConnectionProfile.APPLICATION
                else "OFF"
            )
            try:
                cursor.execute(f"PRAGMA foreign_keys={foreign_keys}")
                cursor.execute("PRAGMA journal_mode=WAL")
                cursor.execute("PRAGMA synchronous=NORMAL")
            finally:
                cursor.close()

        if sqlite_profile is _SQLiteConnectionProfile.ALEMBIC:
            # sqlite3's legacy transaction mode does not reliably begin a
            # transaction for DDL. Only the isolated Alembic engine gets this
            # explicit BEGIN hook; the application engine remains untouched.
            @event.listens_for(engine.sync_engine, "begin")
            def _begin_sqlite_migration_transaction(connection: Connection) -> None:
                connection.exec_driver_sql("BEGIN")

    return engine, dialect


def _assert_sqlite_foreign_key_integrity(connection: Connection) -> None:
    """Refuse to commit an Alembic run that leaves any SQLite FK violation."""
    violations = connection.exec_driver_sql(
        "PRAGMA foreign_key_check"
    ).fetchmany(10)
    if violations:
        sample = [tuple(row) for row in violations]
        raise RuntimeError(
            "SQLite foreign_key_check found unresolved references after the "
            "complete Alembic migration sequence; the migration transaction "
            "will be rolled back. Each tuple is "
            "(table, rowid, parent_table, fk_index). Sample: "
            f"{sample}. Repair the affected relationships and retry."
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
    ) -> "Database":
        """
        Construct a Database against one of the explicitly-supported dialects.

        SQLite connections validate their actual runtime version on connection
        and apply busy timeout, WAL/NORMAL, and foreign-key enforcement.
        Alembic uses a separate runner whose FK-off connection is not exposed
        and whose complete migration sequence is checked before commit.
        """
        engine, _ = _create_database_engine(
            uri,
            echo=echo,
            sqlite_profile=_SQLiteConnectionProfile.APPLICATION,
        )
        session_factory = async_sessionmaker(engine, expire_on_commit=False)
        return cls(engine=engine, session_factory=session_factory)

    @property
    def dialect(self) -> SupportedDatabaseDialect:
        """Return the closed dialect value validated at engine construction."""
        return supported_database_dialect(self.engine.dialect.name)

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


@dataclass(frozen=True)
class AlembicDatabase:
    """Isolated Alembic runner whose SQLite FK exemption cannot skip its audit."""

    _engine: AsyncEngine
    _dialect: SupportedDatabaseDialect

    @classmethod
    def from_uri(
        cls,
        uri: str,
        *,
        echo: bool = False,
    ) -> "AlembicDatabase":
        engine, dialect = _create_database_engine(
            uri,
            echo=echo,
            sqlite_profile=_SQLiteConnectionProfile.ALEMBIC,
        )
        return cls(_engine=engine, _dialect=dialect)

    async def run_alembic(
        self,
        migration: Callable[[Connection], None],
    ) -> None:
        """Run the complete Alembic sequence and validate before commit.

        The outer transaction belongs to this boundary. Alembic detects it
        as externally managed, so its per-revision context does not commit
        independently. On SQLite, the whole-database FK audit runs inside
        the same transaction after every revision has finished.
        """
        async with self._engine.connect() as connection:
            async with connection.begin():
                await connection.run_sync(migration)
                if self._dialect is SupportedDatabaseDialect.SQLITE:
                    await connection.run_sync(
                        _assert_sqlite_foreign_key_integrity
                    )

    async def dispose(self) -> None:
        """Close the isolated migration engine."""
        await self._engine.dispose()
