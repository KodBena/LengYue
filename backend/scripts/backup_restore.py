"""backend/scripts/backup_restore.py

Command-line entrypoint for creating, inspecting, and restoring version-matched
study archives. Business orchestration is implemented in dedicated modules.

Run from backend/:
    python scripts/backup_restore.py export
    python scripts/backup_restore.py inspect <archive.zip>
    python scripts/backup_restore.py restore <archive.zip>

For Docker, use the repository-level build-identity wrapper documented
in docs/docker.md, then run:
    docker compose exec backend python scripts/backup_restore.py export

The normal path needs no unit flags and defaults to all persistence units.
Multi-tenant installations may use --username; the local install defaults
to local_user. Restore never invokes Alembic or frontend migrations.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import argparse
import asyncio
import os
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Final, get_args

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from domain.backup_archive_layout import UnitName
from domain.backup_resource_budget import BackupArchiveResourceBudget
from domain.workspace_schema_version import workspace_schema_version_source_path
from scripts.backup_archive_reader import (
    preflight_archive_directory,
    verify_archive,
)
from scripts.backup_export import export_archive
from scripts.backup_restore_executor import restore_archive


ALL_UNITS: Final[tuple[UnitName, ...]] = get_args(UnitName)
BACKEND_REPOSITORY_ROOT = BACKEND_ROOT.parent
REPOSITORY_ROOT = (
    BACKEND_REPOSITORY_ROOT
    if workspace_schema_version_source_path(BACKEND_REPOSITORY_ROOT).is_file()
    else BACKEND_ROOT
)


def _selected_units(values: list[str] | None) -> set[UnitName]:
    if not values:
        return set(ALL_UNITS)

    selected = set(values)
    unknown = selected.difference(ALL_UNITS)
    if unknown:
        raise ValueError(
            "unknown backup unit(s): "
            f"{', '.join(sorted(repr(value) for value in unknown))}; "
            f"expected one or more of: {', '.join(ALL_UNITS)}"
        )

    return {unit for unit in ALL_UNITS if unit in selected}



def _archive_resource_budget() -> BackupArchiveResourceBudget:
    return BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=config.ANALYSIS_PERSISTENCE_USER_QUOTA_BYTES,
        non_analysis_storage_limit_bytes=(
            config.BACKUP_ARCHIVE_NON_ANALYSIS_BUDGET_BYTES
        ),
        max_single_analysis_payload_bytes=config.ANALYSIS_PERSISTENCE_BUNDLE_MAX_BYTES,
    )


def _archive_resource_summary(budget: BackupArchiveResourceBudget) -> str:
    mib = 1024 * 1024
    gib = 1024 * mib
    return (
        "Archive resource budget (uncompressed): "
        f"{budget.max_expanded_archive_bytes / gib:g} GiB total "
        f"({budget.analysis_storage_limit_bytes / gib:g} GiB Analysis payloads; "
        f"{budget.non_analysis_storage_limit_bytes / gib:g} GiB "
        "Cards/Library/Workspace); "
        f"{budget.max_single_analysis_payload_bytes / mib:g} MiB per Analysis payload; "
        f"{budget.max_manifest_bytes / mib:g} MiB manifest; "
        f"{budget.max_zip_directory_bytes / mib:g} MiB ZIP central directory; "
        f"{budget.max_zip_entries:,} ZIP entries including the manifest. "
        "Export enforces these limits incrementally."
    )



def _default_archive_path() -> Path:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    configured_directory = os.environ.get("LENGYUE_BACKUP_DIRECTORY")
    directory = (
        Path(configured_directory)
        if configured_directory
        else Path.home() / ".local" / "share" / "lengyue" / "backups"
    )
    return directory / f"lengyue-backup-{stamp}.zip"



def _parser() -> argparse.ArgumentParser:
    resource_budget = _archive_resource_budget()
    resource_summary = _archive_resource_summary(resource_budget)
    parser = argparse.ArgumentParser(
        description=__doc__, epilog=resource_summary,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    commands = parser.add_subparsers(dest="command", required=True)

    export = commands.add_parser(
        "export", help="write a versioned backup (default: all units)",
        description="Write a tenant-scoped backup. " + resource_summary,
    )
    export.add_argument("archive", nargs="?", type=Path)
    export.add_argument("--username", default="local_user")
    export.add_argument("--unit", action="append", choices=ALL_UNITS)

    restore = commands.add_parser(
        "restore", help="restore included units (default: all)",
        description="Verify and restore included units. " + resource_summary,
    )
    restore.add_argument("archive", type=Path)
    restore.add_argument("--username", default="local_user")
    restore.add_argument("--unit", action="append", choices=ALL_UNITS)
    restore.add_argument("--allow-unverified-code", action="store_true")
    restore.add_argument(
        "--allow-detached-library-roots",
        action="store_true",
        help=(
            "permit Library-root references with no matching restored or target "
            "game to become detached roots"
        ),
    )

    inspect = commands.add_parser(
        "inspect", help="verify and display an archive manifest",
        description="Verify archive integrity and resource limits. " + resource_summary,
    )
    inspect.add_argument("archive", type=Path)
    return parser


def main() -> None:
    args = _parser().parse_args()
    if args.command == "export":
        destination = args.archive or _default_archive_path()
        asyncio.run(export_archive(
            destination, args.username, _selected_units(args.unit),
        ))
        return
    if args.command == "restore":
        asyncio.run(restore_archive(
            args.archive, args.username, args.unit,
            allow_unverified_code=args.allow_unverified_code,
            allow_detached_library_roots=args.allow_detached_library_roots,
        ))
        return
    resource_budget = _archive_resource_budget()
    preflight_archive_directory(args.archive, budget=resource_budget)
    with zipfile.ZipFile(args.archive, mode="r") as archive:
        manifest = verify_archive(archive, budget=resource_budget)
        print(manifest.model_dump_json(indent=2))




def main() -> None:
    args = _parser().parse_args()
    resource_budget = _archive_resource_budget()
    if args.command == "export":
        destination = args.archive or _default_archive_path()
        asyncio.run(export_archive(
            destination,
            args.username,
            _selected_units(args.unit),
            repository_root=REPOSITORY_ROOT,
            resource_budget=resource_budget,
        ))
        return
    if args.command == "restore":
        asyncio.run(restore_archive(
            args.archive,
            args.username,
            args.unit,
            allow_unverified_code=args.allow_unverified_code,
            repository_root=REPOSITORY_ROOT,
            resource_budget=resource_budget,
            allow_detached_library_roots=args.allow_detached_library_roots,
        ))
        return
    preflight_archive_directory(args.archive, budget=resource_budget)
    with zipfile.ZipFile(args.archive, mode="r") as archive:
        manifest = verify_archive(archive, budget=resource_budget)
        print(manifest.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
