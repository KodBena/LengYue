"""
Database lifecycle containers.

Database owns the application AsyncEngine and session factory. It is
constructed once per application lifetime and attached to app.state.db.

AlembicDatabase is a separate execution boundary. SQLite batch migrations
need foreign-key enforcement disabled while legacy rows are copied, but
that exemption is safe only when the complete Alembic run is checked before
its transaction commits. Its API therefore exposes run_alembic(), not the
underlying engine or an unchecked connection.

License: Public Domain (The Unlicense)
"""
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import AsyncIterator, Callable

from sqlalchemy import event
from sqlalchemy.engine import Connection
from sqlalchemy.engine.url import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

# The SQLite connection policy has one production home: this module.
# Application connections enforce foreign keys. Only Alembic's dedicated
# execution boundary disables them, and that boundary audits the whole
# database before its transaction can commit.
SQLITE_BUSY_TIMEOUT_SECONDS = 30


def _create_database_engine(
    uri: str,
    *,
    echo: bool,
    sqlite_foreign_keys: bool,
    explicit_sqlite_begin: bool = False,
) -> tuple[AsyncEngine, bool]:
    """Build the shared engine substrate with a boundary-specific FK policy.

    The two public constructors below choose the policy. Callers cannot
    select an FK-off application engine through Database.from_uri().
    """
    is_sqlite = make_url(uri).get_backend_name() == "sqlite"

    connect_args = {}
    if is_sqlite:
        connect_args["timeout"] = SQLITE_BUSY_TIMEOUT_SECONDS

    engine = create_async_engine(uri, echo=echo, connect_args=connect_args)

    if is_sqlite:
        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection, connection_record):
            cursor = dbapi_connection.cursor()
            foreign_keys = "ON" if sqlite_foreign_keys else "OFF"
            cursor.execute(f"PRAGMA foreign_keys={foreign_keys}")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.close()

        if explicit_sqlite_begin:
            # sqlite3's legacy transaction mode does not reliably begin a
            # transaction for DDL. Alembic gets an explicit BEGIN event on
            # its isolated engine; the application engine gets no such hook.
            @event.listens_for(engine.sync_engine, "begin")
            def _begin_sqlite_migration_transaction(connection: Connection) -> None:
                connection.exec_driver_sql("BEGIN")

    return engine, is_sqlite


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
    Frozen container for the application AsyncEngine and session factory.

    Constructed via Database.from_uri(...) at application startup.
    Disposed via .dispose() at application shutdown. SQLite application
    connections always enforce foreign keys.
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
        """Construct an application database with the production FK policy."""
        engine, _ = _create_database_engine(
            uri,
            echo=echo,
            sqlite_foreign_keys=True,
        )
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


@dataclass(frozen=True)
class AlembicDatabase:
    """Isolated Alembic runner whose SQLite FK exemption cannot skip its audit."""

    __engine: AsyncEngine
    __sqlite: bool

    @classmethod
    def from_uri(
        cls,
        uri: str,
        *,
        echo: bool = False,
    ) -> "AlembicDatabase":
        engine, is_sqlite = _create_database_engine(
            uri,
            echo=echo,
            sqlite_foreign_keys=False,
            explicit_sqlite_begin=True,
        )
        return cls(__engine=engine, __sqlite=is_sqlite)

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
        async with self.__engine.connect() as connection:
            async with connection.begin():
                await connection.run_sync(migration)
                if self.__sqlite:
                    await connection.run_sync(
                        _assert_sqlite_foreign_key_integrity
                    )

    async def dispose(self) -> None:
        """Close the isolated migration engine."""
        await self.__engine.dispose()
