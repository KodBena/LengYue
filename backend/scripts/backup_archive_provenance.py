"""scripts/backup_archive_provenance.py

Resolve the producer build identity and Workspace code-schema version.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

from domain.backup_archive import (
    BuildIdentity,
    BranchBuildIdentity,
    DetachedBuildIdentity,
    UnknownBuildIdentity,
)
from domain.workspace_schema_version import (
    WorkspaceSchemaVersion,
    WorkspaceSchemaVersionError,
    parse_workspace_schema_version,
    parse_workspace_schema_version_literal,
    workspace_schema_version_source_path,
)


def _environment_build_identity() -> BuildIdentity:
    """Read immutable identity embedded into Docker images by the build wrapper."""
    kind = os.environ.get("LENGYUE_BUILD_KIND", "unknown")
    commit = os.environ.get("LENGYUE_BUILD_COMMIT", "")
    branch = os.environ.get("LENGYUE_BUILD_BRANCH", "")
    dirty_value = os.environ.get("LENGYUE_BUILD_DIRTY", "").lower()
    if dirty_value not in {"true", "false"}:
        return UnknownBuildIdentity(
            kind="unknown",
            reason="Git metadata absent and Docker build identity was not embedded",
        )
    dirty = dirty_value == "true"
    try:
        if kind == "branch" and branch:
            return BranchBuildIdentity(
                kind="branch", branch=branch, commit=commit, dirty=dirty,
            )
        if kind == "detached":
            return DetachedBuildIdentity(
                kind="detached", commit=commit, dirty=dirty,
            )
    except ValueError as error:
        return UnknownBuildIdentity(
            kind="unknown",
            reason=f"embedded Git identity is malformed: {error}",
        )
    return UnknownBuildIdentity(
        kind="unknown", reason=f"unsupported embedded build identity kind: {kind!r}",
    )

def source_build_identity(repository_root: Path) -> BuildIdentity:
    """Prefer live Git evidence; use immutable Docker build metadata otherwise."""
    try:
        commit = subprocess.run(
            ["git", "-C", str(repository_root), "rev-parse", "--verify", "HEAD"],
            check=True, capture_output=True, text=True,
        ).stdout.strip()
        status = subprocess.run(
            ["git", "-C", str(repository_root), "status", "--porcelain"],
            check=True, capture_output=True, text=True,
        ).stdout
        head = subprocess.run(
            ["git", "-C", str(repository_root), "symbolic-ref", "--quiet", "--short", "HEAD"],
            capture_output=True, text=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return _environment_build_identity()

    dirty = bool(status.strip())
    if head.returncode == 0 and head.stdout.strip():
        return BranchBuildIdentity(
            kind="branch", branch=head.stdout.strip(), commit=commit, dirty=dirty,
        )
    if head.returncode == 1:
        return DetachedBuildIdentity(kind="detached", commit=commit, dirty=dirty)
    return _environment_build_identity()


def current_workspace_schema_version(
    repository_root: Path,
) -> WorkspaceSchemaVersion:
    """Read the canonical source version and cross-check immutable image data."""
    path = workspace_schema_version_source_path(repository_root)
    source_version: WorkspaceSchemaVersion | None = None
    if path.is_file():
        try:
            source_version = parse_workspace_schema_version(
                path.read_text(encoding="utf-8"),
                source_name=str(path),
            )
        except (OSError, UnicodeError, WorkspaceSchemaVersionError) as error:
            raise RuntimeError(
                f"cannot identify CURRENT_SCHEMA_VERSION in {path}: {error}"
            ) from error

    embedded = os.environ.get("LENGYUE_WORKSPACE_SCHEMA_VERSION")
    if embedded is not None:
        try:
            embedded_version = parse_workspace_schema_version_literal(
                embedded,
                source_name="LENGYUE_WORKSPACE_SCHEMA_VERSION",
            )
        except WorkspaceSchemaVersionError as error:
            raise RuntimeError(
                "LENGYUE_WORKSPACE_SCHEMA_VERSION must be a positive integer"
            ) from error
        if source_version is not None and source_version != embedded_version:
            raise RuntimeError(
                "embedded workspace schema version differs from source: "
                f"{embedded_version} != {source_version}"
            )
        return embedded_version

    if source_version is not None:
        return source_version
    raise RuntimeError(
        f"frontend schema source is absent at {path}; the backend image "
        "must be rebuilt through scripts/docker-compose-with-build-identity.sh "
        "so its immutable workspace schema version is embedded"
    )
