"""backend/domain/workspace_schema_version.py

The authoritative grammar and validated value for the frontend Workspace
schema version shared by backend and deployment tooling.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Final, NewType


WorkspaceSchemaVersion = NewType("WorkspaceSchemaVersion", int)

WORKSPACE_SCHEMA_VERSION_SOURCE_PATH: Final[Path] = Path(
    "frontend", "src", "store", "migrations.ts",
)

_DECLARATION_PREFIX = re.compile(
    r"^[ \t]*export[ \t]+const[ \t]+CURRENT_SCHEMA_VERSION\b",
)
_DECLARATION = re.compile(
    r"^[ \t]*export[ \t]+const[ \t]+CURRENT_SCHEMA_VERSION"
    r"(?:[ \t]*:[ \t]*number)?[ \t]*=[ \t]*"
    r"(?P<version>[0-9]+)[ \t]*;[ \t]*(?://[^\r\n]*)?$",
)
_POSITIVE_DECIMAL = re.compile(r"[1-9][0-9]*")


class WorkspaceSchemaVersionError(ValueError):
    """The source declaration or value is outside the canonical contract."""


def workspace_schema_version(
    value: object,
    *,
    source_name: str = "Workspace schema version",
) -> WorkspaceSchemaVersion:
    """Validate an integer as a positive Workspace schema version."""
    if type(value) is not int or value < 1:
        raise WorkspaceSchemaVersionError(
            f"{source_name} must be a positive integer"
        )
    return WorkspaceSchemaVersion(value)


def parse_workspace_schema_version_literal(
    value: str,
    *,
    source_name: str,
) -> WorkspaceSchemaVersion:
    """Parse the canonical positive-decimal representation of a version."""
    if _POSITIVE_DECIMAL.fullmatch(value) is None:
        raise WorkspaceSchemaVersionError(
            f"{source_name} must be a positive decimal integer"
        )
    return workspace_schema_version(int(value), source_name=source_name)


def parse_workspace_schema_version(
    source_text: str,
    *,
    source_name: str,
) -> WorkspaceSchemaVersion:
    """Extract the single supported CURRENT_SCHEMA_VERSION declaration.

    Accepted declaration grammar:
      export const CURRENT_SCHEMA_VERSION[: number] = N; [// comment]

    The grammar is intentionally narrow. A source change outside it fails
    loudly and requires an explicit parser-contract change, rather than
    allowing different consumers to infer the value differently.
    """
    candidates = [
        line for line in source_text.splitlines()
        if _DECLARATION_PREFIX.match(line) is not None
    ]
    if len(candidates) != 1:
        if not candidates:
            raise WorkspaceSchemaVersionError(
                f"{source_name} has no exported CURRENT_SCHEMA_VERSION declaration"
            )
        raise WorkspaceSchemaVersionError(
            f"{source_name} has multiple exported CURRENT_SCHEMA_VERSION declarations"
        )

    match = _DECLARATION.fullmatch(candidates[0])
    if match is None:
        raise WorkspaceSchemaVersionError(
            f"{source_name} has an unsupported CURRENT_SCHEMA_VERSION declaration"
        )
    return parse_workspace_schema_version_literal(
        match.group("version"),
        source_name=f"{source_name} CURRENT_SCHEMA_VERSION",
    )


def workspace_schema_version_source_path(repository_root: Path) -> Path:
    """Return the sole source path relative to the repository root."""
    return repository_root / WORKSPACE_SCHEMA_VERSION_SOURCE_PATH
