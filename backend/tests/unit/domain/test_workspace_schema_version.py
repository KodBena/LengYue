"""backend/tests/unit/domain/test_workspace_schema_version.py

Pure parser and value-contract tests for the shared Workspace schema version.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest

from domain.workspace_schema_version import (
    WorkspaceSchemaVersion,
    WorkspaceSchemaVersionError,
    parse_workspace_schema_version,
    parse_workspace_schema_version_literal,
    workspace_schema_version,
    workspace_schema_version_source_path,
)

pytestmark = pytest.mark.unit


@pytest.mark.parametrize(
    ("declaration", "expected"),
    [
        ("export const CURRENT_SCHEMA_VERSION = 86;", 86),
        ("export const CURRENT_SCHEMA_VERSION = 86;  ", 86),
        ("export const CURRENT_SCHEMA_VERSION: number = 86;", 86),
        ("  export const CURRENT_SCHEMA_VERSION : number = 86; // current", 86),
    ],
)
def test_parser_extracts_only_the_supported_exported_constant(
    declaration: str,
    expected: int,
):
    parsed = parse_workspace_schema_version(
        declaration,
        source_name="migrations.ts",
    )

    assert parsed == WorkspaceSchemaVersion(expected)


@pytest.mark.parametrize(
    "declaration",
    [
        "const CURRENT_SCHEMA_VERSION = 86;",
        "export let CURRENT_SCHEMA_VERSION = 86;",
        "export const CURRENT_SCHEMA_VERSION = 86",
        "export const CURRENT_SCHEMA_VERSION: string = 86;",
        "export const CURRENT_SCHEMA_VERSION = 86 as const;",
        "export const CURRENT_SCHEMA_VERSION = 86 + 1;",
        "export const CURRENT_SCHEMA_VERSION = 86.0;",
        "export const CURRENT_SCHEMA_VERSION = 86 // comment\n + 1;",
    ],
)
def test_parser_rejects_missing_or_unsupported_declarations(declaration: str):
    with pytest.raises(WorkspaceSchemaVersionError):
        parse_workspace_schema_version(
            declaration,
            source_name="migrations.ts",
        )


def test_parser_rejects_duplicate_declarations_even_when_identical():
    declaration = (
        "export const CURRENT_SCHEMA_VERSION = 86;\n"
        "export const CURRENT_SCHEMA_VERSION = 86;\n"
    )

    with pytest.raises(WorkspaceSchemaVersionError, match="multiple"):
        parse_workspace_schema_version(
            declaration,
            source_name="migrations.ts",
        )


@pytest.mark.parametrize("literal", ["0", "01", "-1", "+1", "1_000", "1.5", "", " 1 "])
def test_parser_rejects_noncanonical_positive_decimal_literals(literal: str):
    with pytest.raises(WorkspaceSchemaVersionError):
        parse_workspace_schema_version_literal(
            literal,
            source_name="test value",
        )


@pytest.mark.parametrize("value", [0, -1, True, False, 1.0, "1", None])
def test_schema_version_value_rejects_non_positive_or_non_integer_values(value):
    with pytest.raises(WorkspaceSchemaVersionError):
        workspace_schema_version(value)


def test_schema_version_value_is_a_positive_integer():
    version = workspace_schema_version(86)

    assert version == 86
    assert type(version) is int


def test_source_path_is_anchored_at_the_repository_root(tmp_path):
    path = workspace_schema_version_source_path(tmp_path)

    assert path == (
        tmp_path / "frontend" / "src" / "store" / "migrations.ts"
    )
