"""
scripts/check_database_runtime.py

Print the database dialect and the version reported by the live DB
connection. For SQLite, Database's connection hook validates the
minimum runtime before this command can query or report it. PostgreSQL
is reported without implying an unratified server-version minimum.

Run from backend/:
    python -m scripts.check_database_runtime

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import asyncio

from sqlalchemy import text

from core.config import config
from core.database import (
    MINIMUM_SQLITE_RUNTIME_VERSION,
    Database,
    SupportedDatabaseDialect,
    SupportedSQLiteRuntime,
)


async def _report_database_runtime() -> None:
    database = Database.from_uri(config.DATABASE_URI)
    try:
        async with database.engine.connect() as connection:
            if database.dialect is SupportedDatabaseDialect.SQLITE:
                raw_version = await connection.scalar(text("SELECT sqlite_version()"))
                if not isinstance(raw_version, str):
                    raise RuntimeError(
                        "SQLite connection did not return a textual sqlite_version()"
                    )
                runtime = SupportedSQLiteRuntime.from_version_string(raw_version)
                print(
                    f"SQLite {runtime.version} "
                    f"(supported; minimum {MINIMUM_SQLITE_RUNTIME_VERSION})"
                )
            elif database.dialect is SupportedDatabaseDialect.POSTGRESQL:
                raw_version = await connection.scalar(text("SHOW server_version"))
                if not isinstance(raw_version, str):
                    raise RuntimeError(
                        "PostgreSQL connection did not return a textual server_version"
                    )
                print(
                    f"PostgreSQL {raw_version} "
                    "(supported dialect; no minimum server version is declared)"
                )
    finally:
        await database.dispose()


def main() -> None:
    asyncio.run(_report_database_runtime())


if __name__ == "__main__":
    main()
