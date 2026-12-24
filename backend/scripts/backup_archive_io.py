"""scripts/backup_archive_io.py

Curated facade for supported archive operations.
Implementation ownership lives in the provenance, writer, and reader modules.
This is intentionally not a byte-for-byte re-export of the former monolith's
implementation namespace: low-level ZIP parser constants, private validation
helpers, and typing-only variables remain with their implementation owners.
The names in __all__ define this facade's supported surface.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from scripts.backup_archive_provenance import (
    _environment_build_identity,
    current_workspace_schema_version,
    source_build_identity,
)
from scripts.backup_archive_writer import (
    ArchiveWriteBudget,
    write_bytes,
    write_json_record,
    write_jsonl,
    write_manifest,
)
from scripts.backup_archive_reader import (
    included_units,
    preflight_archive_directory,
    read_jsonl,
    verify_archive,
)


__all__ = [
    "ArchiveWriteBudget",
    "_environment_build_identity",
    "current_workspace_schema_version",
    "included_units",
    "preflight_archive_directory",
    "read_jsonl",
    "source_build_identity",
    "verify_archive",
    "write_bytes",
    "write_json_record",
    "write_jsonl",
    "write_manifest",
]
