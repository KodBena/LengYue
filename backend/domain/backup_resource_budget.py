"""domain/backup_resource_budget.py

Typed resource ceilings for tenant-scoped study backup archives.

The byte limits are composed from the existing Analysis persistence quota
and an explicit non-Analysis export allowance. Metadata limits are derived
from declared parsing and ZIP-directory working-set budgets.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Final


class ArchiveResourceLimit(StrEnum):
    """Stable identifiers for every archive resource ceiling."""

    EXPANDED_ARCHIVE_BYTES = "expanded_archive_bytes"
    ANALYSIS_PAYLOAD_BYTES = "analysis_payload_bytes"
    ANALYSIS_STORAGE_BYTES = "analysis_storage_bytes"
    NON_ANALYSIS_STORAGE_BYTES = "non_analysis_storage_bytes"
    MANIFEST_BYTES = "manifest_bytes"
    ZIP_ENTRY_COUNT = "zip_entry_count"
    ZIP_ENTRY_PATH_BYTES = "zip_entry_path_bytes"
    ZIP_CENTRAL_DIRECTORY_BYTES = "zip_central_directory_bytes"


class ArchiveResourceLimitExceeded(ValueError):
    """Machine-readable archive resource-limit refusal."""

    limit: ArchiveResourceLimit
    allowed: int
    actual: int

    def __init__(
        self,
        *,
        limit: ArchiveResourceLimit,
        allowed: int,
        actual: int,
        message: str,
    ) -> None:
        self.limit = limit
        self.allowed = allowed
        self.actual = actual
        super().__init__(message)


MIB: Final = 1024 * 1024

DEFAULT_MANIFEST_WORKING_SET_BYTES: Final = 32 * MIB
DEFAULT_MANIFEST_EXPANSION_FACTOR: Final = 4
DEFAULT_ZIP_DIRECTORY_WORKING_SET_BYTES: Final = 32 * MIB
DEFAULT_ZIP_DIRECTORY_EXPANSION_FACTOR: Final = 4
DEFAULT_ZIP_INFO_BYTES_PER_ENTRY: Final = 4 * 1024
DEFAULT_MANIFEST_FIXED_METADATA_BYTES: Final = 16 * 1024
DEFAULT_MANIFEST_ENTRY_RESERVATION_BYTES: Final = 1024
MAX_ARCHIVE_ENTRY_PATH_BYTES: Final = 256


@dataclass(frozen=True, slots=True)
class BackupArchiveResourceBudget:
    """One immutable resource budget shared by archive writers and readers.

    analysis_storage_limit_bytes is the existing per-tenant Analysis storage
    quota. non_analysis_storage_limit_bytes is the explicit archive allowance
    for Cards, Library, and Workspace; those units have no existing aggregate
    persistence quota. The two compose into the total expanded archive ceiling.

    Manifest and ZIP-directory limits are derived from working-set budgets,
    not independently copied thresholds. Per-entry reservations include a
    bounded UTF-8 path and fixed manifest metadata fields.
    """

    analysis_storage_limit_bytes: int
    non_analysis_storage_limit_bytes: int
    max_single_analysis_payload_bytes: int
    manifest_working_set_bytes: int = DEFAULT_MANIFEST_WORKING_SET_BYTES
    manifest_expansion_factor: int = DEFAULT_MANIFEST_EXPANSION_FACTOR
    zip_directory_working_set_bytes: int = DEFAULT_ZIP_DIRECTORY_WORKING_SET_BYTES
    zip_directory_expansion_factor: int = DEFAULT_ZIP_DIRECTORY_EXPANSION_FACTOR
    zip_info_bytes_per_entry: int = DEFAULT_ZIP_INFO_BYTES_PER_ENTRY
    manifest_fixed_metadata_bytes: int = DEFAULT_MANIFEST_FIXED_METADATA_BYTES
    manifest_entry_reservation_bytes: int = DEFAULT_MANIFEST_ENTRY_RESERVATION_BYTES

    def __post_init__(self) -> None:
        positive_fields = (
            "analysis_storage_limit_bytes",
            "non_analysis_storage_limit_bytes",
            "max_single_analysis_payload_bytes",
            "manifest_working_set_bytes",
            "manifest_expansion_factor",
            "zip_directory_working_set_bytes",
            "zip_directory_expansion_factor",
            "zip_info_bytes_per_entry",
            "manifest_entry_reservation_bytes",
        )
        for field_name in positive_fields:
            value = getattr(self, field_name)
            if type(value) is not int or value <= 0:
                raise ValueError(f"{field_name} must be a positive integer")
        if (
            type(self.manifest_fixed_metadata_bytes) is not int
            or self.manifest_fixed_metadata_bytes < 0
        ):
            raise ValueError(
                "manifest_fixed_metadata_bytes must be a non-negative integer"
            )
        if self.max_manifest_bytes <= self.manifest_fixed_metadata_bytes:
            raise ValueError("manifest budget leaves no room for entry metadata")
        if self.max_zip_entries < 1:
            raise ValueError("ZIP directory and manifest budgets allow no entries")

    @property
    def max_expanded_archive_bytes(self) -> int:
        """Total uncompressed bytes, including the manifest."""
        return self.analysis_storage_limit_bytes + self.non_analysis_storage_limit_bytes

    @property
    def max_manifest_bytes(self) -> int:
        """Serialized manifest allowance after reserving parser working memory."""
        return self.manifest_working_set_bytes // self.manifest_expansion_factor

    @property
    def max_zip_directory_bytes(self) -> int:
        """Serialized central-directory cap before ZipInfo objects are built."""
        return (
            self.zip_directory_working_set_bytes
            // self.zip_directory_expansion_factor
        )

    @property
    def max_zip_entries(self) -> int:
        """Entry cap derived from both directory and manifest working sets."""
        directory_limit = (
            self.zip_directory_working_set_bytes
            // self.zip_info_bytes_per_entry
        )
        manifest_limit = (
            self.max_manifest_bytes - self.manifest_fixed_metadata_bytes
        ) // self.manifest_entry_reservation_bytes
        return min(directory_limit, manifest_limit)
