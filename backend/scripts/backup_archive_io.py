"""ZIP entry codec and provenance discovery for study backups."""
from __future__ import annotations

import hashlib
import json
import os
import subprocess
import zipfile
from pathlib import Path
from typing import Iterable, TypeVar

from pydantic import BaseModel

from domain.backup_archive import (
    ARCHIVE_LAYOUT,
    ArchiveEntry,
    BackupManifest,
    BuildIdentity,
    BranchBuildIdentity,
    DetachedBuildIdentity,
    ExcludedUnit,
    IncludedUnit,
    UnknownBuildIdentity,
    UnitName,
)
from domain.workspace_schema_version import (
    WorkspaceSchemaVersion,
    WorkspaceSchemaVersionError,
    parse_workspace_schema_version,
    parse_workspace_schema_version_literal,
    workspace_schema_version_source_path,
)

T = TypeVar("T", bound=BaseModel)
MAX_ARCHIVE_BYTES = 6 * 1024 * 1024 * 1024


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

def write_jsonl(
    archive: zipfile.ZipFile,
    unit: UnitName,
    path: str,
    records: Iterable[BaseModel],
) -> ArchiveEntry:
    info = zipfile.ZipInfo(path)
    info.compress_type = zipfile.ZIP_DEFLATED
    digest = hashlib.sha256()
    size = 0
    count = 0
    with archive.open(info, "w", force_zip64=True) as output:
        for record in records:
            line = (
                json.dumps(
                    record.model_dump(mode="json"),
                    separators=(",", ":"), ensure_ascii=False,
                ).encode("utf-8") + b"\n"
            )
            output.write(line)
            digest.update(line)
            size += len(line)
            count += 1
    return ArchiveEntry(
        unit=unit, path=path, sha256=digest.hexdigest(),
        byte_size=size, record_count=count,
    )


def write_json_record(
    archive: zipfile.ZipFile, unit: UnitName, path: str, record: BaseModel,
) -> ArchiveEntry:
    return write_bytes(
        archive, unit, path,
        json.dumps(
            record.model_dump(mode="json"),
            separators=(",", ":"), ensure_ascii=False,
        ).encode("utf-8"),
        record_count=1, compress=True,
    )


def write_bytes(
    archive: zipfile.ZipFile,
    unit: UnitName,
    path: str,
    payload: bytes,
    *,
    record_count: int | None = None,
    compress: bool = False,
) -> ArchiveEntry:
    info = zipfile.ZipInfo(path)
    info.compress_type = zipfile.ZIP_DEFLATED if compress else zipfile.ZIP_STORED
    with archive.open(info, "w", force_zip64=True) as output:
        output.write(payload)
    return ArchiveEntry(
        unit=unit, path=path, sha256=hashlib.sha256(payload).hexdigest(),
        byte_size=len(payload), record_count=record_count,
    )


def verify_archive(archive: zipfile.ZipFile) -> BackupManifest:
    infos = archive.infolist()
    if len(infos) > 100_000:
        raise ValueError("archive contains more than 100,000 ZIP entries")
    names = [item.filename for item in infos]
    if len(names) != len(set(names)):
        raise ValueError("archive contains duplicate ZIP entry names")
    manifest_path = ARCHIVE_LAYOUT.manifest_path
    if manifest_path not in names:
        raise ValueError(f"archive has no {manifest_path}")
    manifest_info = archive.getinfo(manifest_path)
    if manifest_info.file_size > 8 * 1024 * 1024:
        raise ValueError(f"{manifest_path} exceeds the 8 MiB safety limit")
    manifest = BackupManifest.model_validate_json(archive.read(manifest_path))

    expected = {manifest_path}
    entries: list[ArchiveEntry] = []
    for unit_name, state in manifest.units.items():
        if isinstance(state, ExcludedUnit):
            continue
        if not isinstance(state, IncludedUnit):
            raise TypeError(f"unknown unit state: {type(state).__name__}")
        paths = {entry.path for entry in state.entries}
        required = ARCHIVE_LAYOUT.required_paths(unit_name)
        if not required.issubset(paths):
            raise ValueError(
                f"included {unit_name} unit is missing required entries: "
                f"{sorted(required - paths)}"
            )

        entry_by_path = {entry.path: entry for entry in state.entries}
        jsonl_path = ARCHIVE_LAYOUT.index_path(unit_name)
        if entry_by_path[jsonl_path].record_count != state.record_count:
            raise ValueError(
                f"{unit_name} record_count does not agree with its JSONL index"
            )
        metadata_path = ARCHIVE_LAYOUT.metadata_path(unit_name)
        if metadata_path is not None and entry_by_path[metadata_path].record_count != 1:
            raise ValueError(f"{metadata_path} must declare exactly one metadata record")
        if unit_name == "analysis":
            for entry in state.entries:
                if entry.path != jsonl_path and entry.record_count is not None:
                    raise ValueError(
                        f"{entry.path} is a binary payload and cannot declare record_count"
                    )

        for entry in state.entries:
            _validate_unit_path(unit_name, entry.path)
            expected.add(entry.path)
            entries.append(entry)

    if set(names) != expected:
        raise ValueError(
            "ZIP entries do not match the manifest; "
            f"unlisted={sorted(set(names) - expected)}, "
            f"missing={sorted(expected - set(names))}"
        )

    total_size = sum(entry.byte_size for entry in entries)
    if total_size > MAX_ARCHIVE_BYTES:
        raise ValueError(
            f"archive expands to {total_size} bytes, above the "
            f"{MAX_ARCHIVE_BYTES}-byte safety limit"
        )

    for entry in entries:
        info = archive.getinfo(entry.path)
        if info.file_size != entry.byte_size:
            raise ValueError(f"{entry.path}: ZIP size differs from manifest")
        digest = hashlib.sha256()
        actual_size = 0
        with archive.open(entry.path, "r") as source:
            while chunk := source.read(1024 * 1024):
                digest.update(chunk)
                actual_size += len(chunk)
        if actual_size != entry.byte_size or digest.hexdigest() != entry.sha256:
            raise ValueError(f"{entry.path}: checksum or byte-size verification failed")
    return manifest


def _validate_unit_path(unit: UnitName, path: str) -> None:
    ARCHIVE_LAYOUT.validate_entry_path(unit, path)


def read_jsonl(
    archive: zipfile.ZipFile, path: str, model: type[T],
) -> list[T]:
    records: list[T] = []
    with archive.open(path, "r") as source:
        for line_number, line in enumerate(source, start=1):
            if not line.strip():
                continue
            try:
                records.append(model.model_validate_json(line))
            except Exception as error:
                raise ValueError(
                    f"{path}:{line_number}: record validation failed: {error}"
                ) from error
    return records


def included_units(manifest: BackupManifest) -> set[UnitName]:
    return {
        name for name, state in manifest.units.items()
        if isinstance(state, IncludedUnit)
    }
