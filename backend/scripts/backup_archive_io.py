"""scripts/backup_archive_io.py

ZIP entry codec, resource-budget enforcement, and provenance discovery for
study backups.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import hashlib
import json
import os
import struct
import subprocess
import zipfile
from pathlib import Path
from typing import Final, Iterable, TypeVar

from pydantic import BaseModel

from domain.backup_resource_budget import (
    ArchiveResourceLimit,
    ArchiveResourceLimitExceeded,
    BackupArchiveResourceBudget,
    MAX_ARCHIVE_ENTRY_PATH_BYTES,
)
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

ZIP_END_RECORD: Final = struct.Struct("<4s4H2LH")
ZIP_END_SIGNATURE: Final[bytes] = bytes.fromhex("504b0506")
MAX_ZIP_COMMENT_BYTES: Final[int] = 65_535


T = TypeVar("T", bound=BaseModel)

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

class ArchiveWriteBudget:
    """Mutable accounting capability for one in-progress ZIP archive."""

    def __init__(self, resources: BackupArchiveResourceBudget):
        self.resources = resources
        self.entries_written = 0
        self.expanded_bytes_written = 0
        self.analysis_bytes_written = 0
        self.non_analysis_bytes_written = 0
        self._active_entry: tuple[UnitName | None, str, int] | None = None

    def begin_entry(self, *, unit: UnitName | None, path: str) -> None:
        if self._active_entry is not None:
            raise RuntimeError("an archive entry is already being written")
        if self.entries_written + 1 > self.resources.max_zip_entries:
            raise ArchiveResourceLimitExceeded(
                limit=ArchiveResourceLimit.ZIP_ENTRY_COUNT,
                allowed=self.resources.max_zip_entries,
                actual=self.entries_written + 1,
                message=(
                    "archive would exceed its ZIP entry budget of "
                    f"{self.resources.max_zip_entries}"
                ),
            )
        if len(path.encode("utf-8")) > MAX_ARCHIVE_ENTRY_PATH_BYTES:
            raise ArchiveResourceLimitExceeded(
                limit=ArchiveResourceLimit.ZIP_ENTRY_PATH_BYTES,
                allowed=MAX_ARCHIVE_ENTRY_PATH_BYTES,
                actual=len(path.encode("utf-8")),
                message=(
                    f"archive path exceeds {MAX_ARCHIVE_ENTRY_PATH_BYTES} "
                    f"UTF-8 bytes: {path!r}"
                ),
            )
        self.entries_written += 1
        self._active_entry = (unit, path, 0)

    def account_write(self, byte_count: int) -> None:
        if self._active_entry is None:
            raise RuntimeError("archive bytes must be accounted inside an entry")
        if type(byte_count) is not int or byte_count < 0:
            raise ValueError("archive write size must be a non-negative integer")
        unit, path, entry_bytes = self._active_entry
        next_entry_bytes = entry_bytes + byte_count
        next_total_bytes = self.expanded_bytes_written + byte_count

        if (
            path == ARCHIVE_LAYOUT.manifest_path
            and next_entry_bytes > self.resources.max_manifest_bytes
        ):
            raise ArchiveResourceLimitExceeded(
                limit=ArchiveResourceLimit.MANIFEST_BYTES,
                allowed=self.resources.max_manifest_bytes,
                actual=next_entry_bytes,
                message=(
                    "archive manifest exceeds its "
                    f"{self.resources.max_manifest_bytes}-byte resource budget"
                ),
            )
        if (
            unit == "analysis"
            and path != ARCHIVE_LAYOUT.index_path("analysis")
            and next_entry_bytes > self.resources.max_single_analysis_payload_bytes
        ):
            raise ArchiveResourceLimitExceeded(
                limit=ArchiveResourceLimit.ANALYSIS_PAYLOAD_BYTES,
                allowed=self.resources.max_single_analysis_payload_bytes,
                actual=next_entry_bytes,
                message=(
                    f"Analysis payload {path!r} exceeds its "
                    f"{self.resources.max_single_analysis_payload_bytes}-byte "
                    "resource budget"
                ),
            )
        next_analysis_bytes = self.analysis_bytes_written
        next_non_analysis_bytes = self.non_analysis_bytes_written
        if unit == "analysis" and path != ARCHIVE_LAYOUT.index_path("analysis"):
            next_analysis_bytes += byte_count
            if next_analysis_bytes > self.resources.analysis_storage_limit_bytes:
                raise ArchiveResourceLimitExceeded(
                    limit=ArchiveResourceLimit.ANALYSIS_STORAGE_BYTES,
                    allowed=self.resources.analysis_storage_limit_bytes,
                    actual=next_analysis_bytes,
                    message=(
                        "Analysis payloads would exceed their tenant-storage budget of "
                        f"{self.resources.analysis_storage_limit_bytes} bytes"
                    ),
                )
        elif unit is not None and unit != "analysis":
            next_non_analysis_bytes += byte_count
            if (
                next_non_analysis_bytes
                > self.resources.non_analysis_storage_limit_bytes
            ):
                raise ArchiveResourceLimitExceeded(
                    limit=ArchiveResourceLimit.NON_ANALYSIS_STORAGE_BYTES,
                    allowed=self.resources.non_analysis_storage_limit_bytes,
                    actual=next_non_analysis_bytes,
                    message=(
                        "Cards, Library, and Workspace would exceed their combined "
                        "archive allowance of "
                        f"{self.resources.non_analysis_storage_limit_bytes} bytes"
                    ),
                )
        if next_total_bytes > self.resources.max_expanded_archive_bytes:
            raise ArchiveResourceLimitExceeded(
                limit=ArchiveResourceLimit.EXPANDED_ARCHIVE_BYTES,
                allowed=self.resources.max_expanded_archive_bytes,
                actual=next_total_bytes,
                message=(
                    "archive would exceed its expanded-byte budget of "
                    f"{self.resources.max_expanded_archive_bytes} bytes"
                ),
            )

        self._active_entry = (unit, path, next_entry_bytes)
        self.expanded_bytes_written = next_total_bytes
        self.analysis_bytes_written = next_analysis_bytes
        self.non_analysis_bytes_written = next_non_analysis_bytes

    def end_entry(self) -> None:
        if self._active_entry is None:
            raise RuntimeError("no archive entry is being written")
        self._active_entry = None


def write_jsonl(
    archive: zipfile.ZipFile,
    unit: UnitName,
    path: str,
    records: Iterable[BaseModel],
    *,
    write_budget: ArchiveWriteBudget,
) -> ArchiveEntry:
    info = zipfile.ZipInfo(path)
    info.compress_type = zipfile.ZIP_DEFLATED
    digest = hashlib.sha256()
    size = 0
    count = 0
    write_budget.begin_entry(unit=unit, path=path)
    try:
        with archive.open(info, "w", force_zip64=True) as output:
            for record in records:
                line = (
                    json.dumps(
                        record.model_dump(mode="json"),
                        separators=(",", ":"), ensure_ascii=False,
                    ).encode("utf-8") + b"\n"
                )
                write_budget.account_write(len(line))
                output.write(line)
                digest.update(line)
                size += len(line)
                count += 1
    finally:
        write_budget.end_entry()
    return ArchiveEntry(
        unit=unit, path=path, sha256=digest.hexdigest(),
        byte_size=size, record_count=count,
    )


def write_json_record(
    archive: zipfile.ZipFile,
    unit: UnitName,
    path: str,
    record: BaseModel,
    *,
    write_budget: ArchiveWriteBudget,
) -> ArchiveEntry:
    return write_bytes(
        archive, unit, path,
        json.dumps(
            record.model_dump(mode="json"),
            separators=(",", ":"), ensure_ascii=False,
        ).encode("utf-8"),
        record_count=1, compress=True, write_budget=write_budget,
    )


def write_bytes(
    archive: zipfile.ZipFile,
    unit: UnitName,
    path: str,
    payload: bytes,
    *,
    record_count: int | None = None,
    compress: bool = False,
    write_budget: ArchiveWriteBudget,
) -> ArchiveEntry:
    info = zipfile.ZipInfo(path)
    info.compress_type = zipfile.ZIP_DEFLATED if compress else zipfile.ZIP_STORED
    write_budget.begin_entry(unit=unit, path=path)
    try:
        write_budget.account_write(len(payload))
        with archive.open(info, "w", force_zip64=True) as output:
            output.write(payload)
    finally:
        write_budget.end_entry()
    return ArchiveEntry(
        unit=unit, path=path, sha256=hashlib.sha256(payload).hexdigest(),
        byte_size=len(payload), record_count=record_count,
    )


def write_manifest(
    archive: zipfile.ZipFile,
    manifest: BackupManifest,
    *,
    write_budget: ArchiveWriteBudget,
) -> None:
    payload = manifest.model_dump_json(indent=2).encode("utf-8")
    path = ARCHIVE_LAYOUT.manifest_path
    write_budget.begin_entry(unit=None, path=path)
    try:
        write_budget.account_write(len(payload))
        archive.writestr(path, payload)
    finally:
        write_budget.end_entry()


def preflight_archive_directory(
    path: Path,
    *,
    budget: BackupArchiveResourceBudget,
) -> None:
    """Bound ZIP directory metadata before ZipFile allocates ZipInfo objects.

    Python's ZipFile constructor parses the complete central directory before
    verify_archive can inspect its entry count. This bounded tail read checks
    the end record's count and central-directory byte size first.
    """
    archive_size = path.stat().st_size
    tail_size = min(archive_size, ZIP_END_RECORD.size + MAX_ZIP_COMMENT_BYTES)
    if tail_size < ZIP_END_RECORD.size:
        raise ValueError(f"{path} is too small to contain a ZIP end record")

    with path.open("rb") as source:
        source.seek(archive_size - tail_size)
        tail = source.read(tail_size)

    offset = tail.rfind(ZIP_END_SIGNATURE)
    while offset >= 0:
        if offset + ZIP_END_RECORD.size <= len(tail):
            (
                signature,
                disk_number,
                directory_disk,
                entries_on_disk,
                entries_total,
                directory_bytes,
                _directory_offset,
                comment_bytes,
            ) = ZIP_END_RECORD.unpack_from(tail, offset)
            record_end = offset + ZIP_END_RECORD.size + comment_bytes
            if signature == ZIP_END_SIGNATURE and record_end == len(tail):
                if (
                    disk_number != 0
                    or directory_disk != 0
                    or entries_on_disk != entries_total
                ):
                    raise ValueError("multi-disk ZIP archives are not supported")
                if entries_total > budget.max_zip_entries:
                    raise ArchiveResourceLimitExceeded(
                        limit=ArchiveResourceLimit.ZIP_ENTRY_COUNT,
                        allowed=budget.max_zip_entries,
                        actual=entries_total,
                        message=(
                            f"archive declares {entries_total} ZIP entries; "
                            f"the resource budget permits {budget.max_zip_entries}"
                        ),
                    )
                if directory_bytes > budget.max_zip_directory_bytes:
                    raise ArchiveResourceLimitExceeded(
                        limit=ArchiveResourceLimit.ZIP_CENTRAL_DIRECTORY_BYTES,
                        allowed=budget.max_zip_directory_bytes,
                        actual=directory_bytes,
                        message=(
                            f"ZIP central directory is {directory_bytes} bytes; "
                            f"the preflight budget is "
                            f"{budget.max_zip_directory_bytes} bytes"
                        ),
                    )
                return
        offset = tail.rfind(ZIP_END_SIGNATURE, 0, offset)

    raise ValueError(f"{path} has no valid ZIP end-of-central-directory record")


def verify_archive(
    archive: zipfile.ZipFile,
    *,
    budget: BackupArchiveResourceBudget,
) -> BackupManifest:
    infos = archive.infolist()
    if len(infos) > budget.max_zip_entries:
        raise ArchiveResourceLimitExceeded(
            limit=ArchiveResourceLimit.ZIP_ENTRY_COUNT,
            allowed=budget.max_zip_entries,
            actual=len(infos),
            message=(
                f"archive contains {len(infos)} ZIP entries; "
                f"the resource budget permits {budget.max_zip_entries}"
            ),
        )
    names = [item.filename for item in infos]
    if len(names) != len(set(names)):
        raise ValueError("archive contains duplicate ZIP entry names")
    manifest_path = ARCHIVE_LAYOUT.manifest_path
    if manifest_path not in names:
        raise ValueError(f"archive has no {manifest_path}")
    manifest_info = archive.getinfo(manifest_path)
    if manifest_info.file_size > budget.max_manifest_bytes:
        raise ArchiveResourceLimitExceeded(
            limit=ArchiveResourceLimit.MANIFEST_BYTES,
            allowed=budget.max_manifest_bytes,
            actual=manifest_info.file_size,
            message=(
                f"{manifest_path} is {manifest_info.file_size} bytes; "
                f"the manifest resource budget is {budget.max_manifest_bytes} bytes"
            ),
        )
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
                if entry.path != jsonl_path:
                    if entry.record_count is not None:
                        raise ValueError(
                            f"{entry.path} is a binary payload and cannot declare record_count"
                        )
                    if entry.byte_size > budget.max_single_analysis_payload_bytes:
                        raise ArchiveResourceLimitExceeded(
                            limit=ArchiveResourceLimit.ANALYSIS_PAYLOAD_BYTES,
                            allowed=budget.max_single_analysis_payload_bytes,
                            actual=entry.byte_size,
                            message=(
                                f"Analysis payload {entry.path!r} is "
                                f"{entry.byte_size} bytes; "
                                f"the single-payload resource budget is "
                                f"{budget.max_single_analysis_payload_bytes} bytes"
                            ),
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

    zip_infos = {info.filename: info for info in infos}
    actual_entry_bytes = 0
    for entry in entries:
        info = zip_infos[entry.path]
        if info.file_size != entry.byte_size:
            raise ValueError(f"{entry.path}: ZIP size differs from manifest")
        if (
            entry.unit == "analysis"
            and entry.path != ARCHIVE_LAYOUT.index_path("analysis")
            and info.file_size > budget.max_single_analysis_payload_bytes
        ):
            raise ArchiveResourceLimitExceeded(
                limit=ArchiveResourceLimit.ANALYSIS_PAYLOAD_BYTES,
                allowed=budget.max_single_analysis_payload_bytes,
                actual=info.file_size,
                message=(
                    f"Analysis payload {entry.path!r} is {info.file_size} bytes; "
                    f"the single-payload resource budget is "
                    f"{budget.max_single_analysis_payload_bytes} bytes"
                ),
            )
        actual_entry_bytes += info.file_size

    analysis_size = sum(
        zip_infos[entry.path].file_size
        for entry in entries
        if (
            entry.unit == "analysis"
            and entry.path != ARCHIVE_LAYOUT.index_path("analysis")
        )
    )
    non_analysis_size = sum(
        zip_infos[entry.path].file_size
        for entry in entries if entry.unit != "analysis"
    )
    if analysis_size > budget.analysis_storage_limit_bytes:
        raise ArchiveResourceLimitExceeded(
            limit=ArchiveResourceLimit.ANALYSIS_STORAGE_BYTES,
            allowed=budget.analysis_storage_limit_bytes,
            actual=analysis_size,
            message=(
                f"Analysis unit expands to {analysis_size} bytes, above its "
                f"{budget.analysis_storage_limit_bytes}-byte tenant-storage budget"
            ),
        )
    if non_analysis_size > budget.non_analysis_storage_limit_bytes:
        raise ArchiveResourceLimitExceeded(
            limit=ArchiveResourceLimit.NON_ANALYSIS_STORAGE_BYTES,
            allowed=budget.non_analysis_storage_limit_bytes,
            actual=non_analysis_size,
            message=(
                f"Cards, Library, and Workspace expand to {non_analysis_size} bytes, "
                "above their "
                f"{budget.non_analysis_storage_limit_bytes}-byte archive allowance"
            ),
        )
    total_size = manifest_info.file_size + actual_entry_bytes
    if total_size > budget.max_expanded_archive_bytes:
        raise ArchiveResourceLimitExceeded(
            limit=ArchiveResourceLimit.EXPANDED_ARCHIVE_BYTES,
            allowed=budget.max_expanded_archive_bytes,
            actual=total_size,
            message=(
                f"archive expands to {total_size} bytes, above its "
                f"{budget.max_expanded_archive_bytes}-byte resource budget"
            ),
        )

    for entry in entries:
        info = zip_infos[entry.path]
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
