"""scripts/backup_workspace_schema.py

Project Workspace document schema-version metadata into the archive manifest.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Iterable

from domain.backup_archive import WorkspaceDocumentSnapshot
from domain.workspace_schema_version import (
    WorkspaceSchemaVersion,
    workspace_schema_version,
)


def workspace_versions(
    documents: Iterable[WorkspaceDocumentSnapshot],
) -> dict[str, WorkspaceSchemaVersion | None]:
    versions: dict[str, WorkspaceSchemaVersion | None] = {}
    for document in documents:
        value = document.data.get("schemaVersion")
        versions[document.key] = (
            workspace_schema_version(
                value,
                source_name=f"Workspace document {document.key!r} schemaVersion",
            )
            if type(value) is int
            else None
        )
    return versions



