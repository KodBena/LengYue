"""
tests/unit/test_sqlite_runtime_compatibility.py

Pure tests for the database runtime and dialect boundary. No database
server, filesystem, or asynchronous I/O is required.

License: Public Domain (The Unlicense)
"""
import pytest

from core.database import (
    MINIMUM_SQLITE_RUNTIME_VERSION,
    Database,
    InvalidSQLiteRuntimeVersion,
    SQLiteVersion,
    SupportedDatabaseDialect,
    SupportedSQLiteRuntime,
    UnsupportedDatabaseDialectError,
    UnsupportedSQLiteRuntimeVersion,
    _validate_sqlite_connection_runtime,
    supported_database_dialect,
)

pytestmark = pytest.mark.unit


class _FakeSQLiteVersionCursor:
    def __init__(self, version: str) -> None:
        self.version = version
        self.closed = False

    def execute(self, statement: str) -> object:
        assert statement == "SELECT sqlite_version()"
        return self

    def fetchone(self) -> tuple[object, ...]:
        return (self.version,)

    def close(self) -> None:
        self.closed = True


class _FakeSQLiteVersionConnection:
    def __init__(self, version: str) -> None:
        self.cursor_value = _FakeSQLiteVersionCursor(version)

    def cursor(self) -> _FakeSQLiteVersionCursor:
        return self.cursor_value


class TestSQLiteVersion:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            ("3.35.0", SQLiteVersion(3, 35, 0)),
            ("3.35.5", SQLiteVersion(3, 35, 5)),
            ("3.53.0", SQLiteVersion(3, 53, 0)),
            ("4.0.0", SQLiteVersion(4, 0, 0)),
        ],
    )
    def test_parse_canonical_version(self, raw, expected):
        assert SQLiteVersion.parse(raw) == expected

    @pytest.mark.parametrize(
        "raw",
        [
            "",
            "3.35",
            "3.35.0.1",
            " 3.35.0",
            "3.35.0 ",
            "3.x.0",
            "3.35.0-beta",
            "٣.٣٥.٠",
        ],
    )
    def test_refuses_noncanonical_versions(self, raw):
        with pytest.raises(InvalidSQLiteRuntimeVersion):
            SQLiteVersion.parse(raw)

    def test_version_comparison_is_numeric_by_component(self):
        assert SQLiteVersion(3, 9, 0) < SQLiteVersion(3, 35, 0)
        assert SQLiteVersion(3, 35, 9) < SQLiteVersion(3, 36, 0)


class TestSupportedSQLiteRuntime:
    def test_declared_floor_is_the_returning_feature_floor(self):
        assert MINIMUM_SQLITE_RUNTIME_VERSION == SQLiteVersion(3, 35, 0)

    @pytest.mark.parametrize("raw", ["3.35.0", "3.35.5", "3.46.1", "3.53.0"])
    def test_constructs_capability_at_or_above_floor(self, raw):
        runtime = SupportedSQLiteRuntime.from_version_string(raw)
        assert runtime.version == SQLiteVersion.parse(raw)

    @pytest.mark.parametrize("raw", ["3.34.9", "3.31.1", "3.25.0", "3.8.0"])
    def test_refuses_capability_below_floor(self, raw):
        with pytest.raises(UnsupportedSQLiteRuntimeVersion) as error:
            SupportedSQLiteRuntime.from_version_string(raw)

        assert error.value.observed == SQLiteVersion.parse(raw)
        assert error.value.required == MINIMUM_SQLITE_RUNTIME_VERSION
        assert "RETURNING" in str(error.value)

    def test_connection_boundary_reads_the_actual_dbapi_version(self):
        connection = _FakeSQLiteVersionConnection("3.35.5")

        runtime = _validate_sqlite_connection_runtime(connection)

        assert runtime.version == SQLiteVersion(3, 35, 5)
        assert connection.cursor_value.closed

    def test_connection_boundary_refuses_an_unsupported_dbapi_version(self):
        connection = _FakeSQLiteVersionConnection("3.34.9")

        with pytest.raises(UnsupportedSQLiteRuntimeVersion):
            _validate_sqlite_connection_runtime(connection)

        assert connection.cursor_value.closed


class TestSupportedDatabaseDialect:
    @pytest.mark.parametrize(
        ("name", "expected"),
        [
            ("sqlite", SupportedDatabaseDialect.SQLITE),
            ("postgresql", SupportedDatabaseDialect.POSTGRESQL),
        ],
    )
    def test_translates_supported_dialect_names(self, name, expected):
        assert supported_database_dialect(name) is expected

    @pytest.mark.parametrize("name", ["mysql", "mariadb", "oracle", "duckdb"])
    def test_refuses_unimplemented_dialect_names(self, name):
        with pytest.raises(UnsupportedDatabaseDialectError) as error:
            supported_database_dialect(name)

        assert name in str(error.value)
        assert "SQLite" in str(error.value)
        assert "PostgreSQL" in str(error.value)


def test_database_factory_refuses_mysql_before_engine_construction():
    with pytest.raises(UnsupportedDatabaseDialectError, match="mysql"):
        Database.from_uri("mysql+aiomysql://user:password@localhost/lengyue")
