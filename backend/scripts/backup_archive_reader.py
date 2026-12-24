"""scripts/backup_archive_reader.py

Bound ZIP directory parsing, verify archive closure and checksums, and decode
typed record streams.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import hashlib
import struct
import zipfile
from pathlib import Path
from typing import Final, TypeVar

from pydantic import BaseModel

from domain.backup_resource_budget import (
    ArchiveResourceLimit,
    ArchiveResourceLimitExceeded,
    BackupArchiveResourceBudget,
)
from domain.backup_archive import (
    ArchiveEntry,
    BackupManifest,
    ExcludedUnit,
    IncludedUnit,
)
from domain.backup_archive_layout import ARCHIVE_LAYOUT, UnitName


ZIP_END_RECORD: Final = struct.Struct("<4s4H2LH")
ZIP_END_SIGNATURE: Final[bytes] = bytes.fromhex("504b0506")
MAX_ZIP_COMMENT_BYTES: Final[int] = 65_535


T = TypeVar("T", bound=BaseModel)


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
