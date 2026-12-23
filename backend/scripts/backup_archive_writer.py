"""scripts/backup_archive_writer.py

Write archive entries while enforcing the immutable archive resource policy.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import hashlib
import json
import zipfile
from typing import Iterable

from pydantic import BaseModel

from domain.backup_resource_budget import (
    ArchiveResourceLimit,
    ArchiveResourceLimitExceeded,
    BackupArchiveResourceBudget,
    MAX_ARCHIVE_ENTRY_PATH_BYTES,
)
from domain.backup_archive import ArchiveEntry, BackupManifest
from domain.backup_archive_layout import ARCHIVE_LAYOUT, UnitName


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
