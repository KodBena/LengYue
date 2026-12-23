"""backend/scripts/backup_restore.py

Create, inspect, and restore version-matched study archives.

Run from backend/:
    python scripts/backup_restore.py export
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
from collections.abc import Iterable, Sequence
from pathlib import Path
from typing import Final, get_args

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import config
from core.database import Database
from db.schema import users
from domain.backup_archive import (
    ARCHIVE_LAYOUT,
    AnalysisBundleSnapshot,
    ArchiveEntry,
    BackupManifest,
    CardSnapshot,
    CardsUnitMetadata,
    ExcludedUnit,
    IncludedUnit,
    LibrarySnapshot,
    LibraryUnitMetadata,
    UnitName,
    UnitState,
    WorkspaceDocumentSnapshot,
    WorkspaceUnitMetadata,
)
from domain.workspace_schema_version import (
    WorkspaceSchemaVersion,
    workspace_schema_version,
    workspace_schema_version_source_path,
)
from domain.backup_restore import (
    LoadedAnalysisUnit,
    LoadedArchiveUnits,
    LoadedCardsUnit,
    LoadedLibraryUnit,
    LoadedWorkspaceUnit,
    validate_archive_units,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)
from repositories.backup_export_repository import (
    export_cards,
    export_library,
    export_read_snapshot,
    export_schema_identity,
    export_workspace,
    schema_identity,
    stream_analysis,
)
from repositories.backup_restore_repository import (
    restore_transaction,
    LibraryRootRestorePolicy,
    LibraryRestoreCardMode,
    PreserveExistingCards,
    ReplaceCardsFromArchive,
    archive_library_root_references,
    build_library_root_restore_plan,
    preflight_archived_library_roots,
    preflight_existing_library_roots,
    restore_analysis,
    restore_cards,
    restore_library,
    restore_workspace,
)
from domain.backup_resource_budget import BackupArchiveResourceBudget
from scripts.backup_archive_io import (
    ArchiveWriteBudget,
    current_workspace_schema_version,
    included_units,
    preflight_archive_directory,
    read_jsonl,
    source_build_identity,
    verify_archive,
    write_bytes,
    write_jsonl,
    write_json_record,
    write_manifest,
)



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


async def _user_id(session: AsyncSession, username: str) -> int:
    result = await session.scalar(
        select(users.c.id).where(users.c.username == username)
    )
    if result is None:
        raise ValueError(
            f"user {username!r} does not exist in this database; "
            "authenticate once or pass the correct --username"
        )
    return int(result)


def _workspace_versions(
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


def _write_analysis_unit(
    archive: zipfile.ZipFile,
    snapshots: Sequence[AnalysisBundleSnapshot],
    payload_entries: list[ArchiveEntry],
    *,
    write_budget: ArchiveWriteBudget,
) -> list[ArchiveEntry]:
    index = write_jsonl(
        archive, "analysis", ARCHIVE_LAYOUT.index_path("analysis"), snapshots,
        write_budget=write_budget,
    )
    return [index, *payload_entries]


async def export_archive(
    destination: Path, username: str, selected: set[UnitName],
) -> None:
    destination = destination.expanduser().resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        raise FileExistsError(f"refusing to overwrite existing archive: {destination}")
    workspace_contract = load_workspace_document_contract()
    resource_budget = _archive_resource_budget()
    temporary = destination.with_name(destination.name + ".partial")
    if temporary.exists():
        raise FileExistsError(f"partial archive already exists: {temporary}")

    database = Database.from_uri(config.DATABASE_URI)
    try:
        async with database.session() as session:
            async with export_read_snapshot(session) as snapshot:
                user_id = await _user_id(snapshot, username)
                backend_schema = await export_schema_identity(snapshot)
                code_identity = source_build_identity(REPOSITORY_ROOT)
                workspace_schema_version = (
                    current_workspace_schema_version(REPOSITORY_ROOT)
                    if "workspace" in selected
                    else None
                )

                cards: list[CardSnapshot] = []
                library: list[LibrarySnapshot] = []
                workspace: list[WorkspaceDocumentSnapshot] = []
                workspace_metadata: WorkspaceUnitMetadata | None = None
                card_metadata = CardsUnitMetadata(next_card_ordinal=0)
                library_metadata = LibraryUnitMetadata(next_game_ordinal=0)
                analysis_snapshots: list[AnalysisBundleSnapshot] = []
                payload_entries: list[ArchiveEntry] = []
                if "cards" in selected:
                    cards, card_metadata = await export_cards(snapshot, user_id)
                if "library" in selected:
                    library, library_metadata = await export_library(snapshot, user_id)
                if "workspace" in selected:
                    workspace, workspace_metadata = await export_workspace(
                        snapshot, user_id,
                    )
                    active_document = next(
                        (
                            item for item in workspace
                            if item.key == workspace_contract.active_workspace_document_key
                        ),
                        None,
                    )
                    if active_document is not None:
                        active_version = active_document.data.get("schemaVersion")
                        if (
                            type(active_version) is not int
                            or active_version != workspace_schema_version
                        ):
                            raise ValueError(
                                "active Workspace document has schemaVersion "
                                f"{active_version!r}; this checkout requires "
                                f"{workspace_schema_version}. Hydrate/migrate it "
                                "with the producing application before exporting."
                            )
                    if workspace_metadata is None:
                        raise ValueError("Workspace export did not produce identity metadata")

                unit_states: dict[UnitName, UnitState] = {}
                write_budget = ArchiveWriteBudget(resource_budget)
                try:
                    with zipfile.ZipFile(
                        temporary, mode="w", compression=zipfile.ZIP_DEFLATED,
                        compresslevel=6, allowZip64=True,
                    ) as archive:
                        if "cards" in selected:
                            entries = [
                                write_jsonl(
                                    archive,
                                    "cards",
                                    ARCHIVE_LAYOUT.index_path("cards"),
                                    cards,
                                    write_budget=write_budget,
                                ),
                                write_json_record(
                                    archive,
                                    "cards",
                                    ARCHIVE_LAYOUT.metadata_path("cards"),
                                    card_metadata,
                                    write_budget=write_budget,
                                ),
                            ]
                            unit_states["cards"] = IncludedUnit(
                                state="included", record_count=len(cards),
                                entries=tuple(entries),
                            )
                        else:
                            unit_states["cards"] = ExcludedUnit(
                                state="excluded", reason="not-selected",
                            )

                        if "library" in selected:
                            entries = [
                                write_jsonl(
                                    archive, "library",
                                    ARCHIVE_LAYOUT.index_path("library"), library,
                                    write_budget=write_budget,
                                ),
                                write_json_record(
                                    archive,
                                    "library",
                                    ARCHIVE_LAYOUT.metadata_path("library"),
                                    library_metadata,
                                    write_budget=write_budget,
                                ),
                            ]
                            unit_states["library"] = IncludedUnit(
                                state="included", record_count=len(library),
                                entries=tuple(entries),
                            )
                        else:
                            unit_states["library"] = ExcludedUnit(
                                state="excluded", reason="not-selected",
                            )

                        if "workspace" in selected:
                            if workspace_metadata is None:
                                raise ValueError(
                                    "Workspace export did not produce identity metadata"
                                )
                            entries = [
                                write_jsonl(
                                    archive, "workspace",
                                    ARCHIVE_LAYOUT.index_path("workspace"), workspace,
                                    write_budget=write_budget,
                                ),
                                write_json_record(
                                    archive, "workspace",
                                    ARCHIVE_LAYOUT.metadata_path("workspace"),
                                    workspace_metadata,
                                    write_budget=write_budget,
                                ),
                            ]
                            unit_states["workspace"] = IncludedUnit(
                                state="included", record_count=len(workspace),
                                entries=tuple(entries),
                            )
                        else:
                            unit_states["workspace"] = ExcludedUnit(
                                state="excluded", reason="not-selected",
                            )

                        if "analysis" in selected:
                            async for analysis_snapshot, payload in stream_analysis(
                                snapshot, user_id, resource_budget=resource_budget,
                            ):
                                analysis_snapshots.append(analysis_snapshot)
                                payload_entries.append(write_bytes(
                                    archive, "analysis", analysis_snapshot.payload_path,
                                    payload,
                                    write_budget=write_budget,
                                ))
                            entries = _write_analysis_unit(
                                archive, analysis_snapshots, payload_entries,
                                write_budget=write_budget,
                            )
                            unit_states["analysis"] = IncludedUnit(
                                state="included",
                                record_count=len(analysis_snapshots),
                                entries=tuple(entries),
                            )
                        else:
                            unit_states["analysis"] = ExcludedUnit(
                                state="excluded", reason="not-selected",
                            )

                        loaded_units = LoadedArchiveUnits(
                            cards=(
                                LoadedCardsUnit(tuple(cards), card_metadata)
                                if "cards" in selected
                                else None
                            ),
                            library=(
                                LoadedLibraryUnit(tuple(library), library_metadata)
                                if "library" in selected
                                else None
                            ),
                            workspace=(
                                LoadedWorkspaceUnit(
                                    tuple(workspace), workspace_metadata,
                                )
                                if (
                                    "workspace" in selected
                                    and workspace_metadata is not None
                                )
                                else None
                            ),
                            analysis=(
                                LoadedAnalysisUnit(tuple(analysis_snapshots))
                                if "analysis" in selected
                                else None
                            ),
                        )
                        validated_units = validate_archive_units(
                            loaded_units, workspace_contract=workspace_contract,
                        )
                        if validated_units.included_units != frozenset(selected):
                            raise ValueError(
                                "exported archive units differ from the selected unit set"
                            )
                        manifest = BackupManifest(
                            archive_format="lengyue.study-backup",
                            archive_version=1,
                            created_at=datetime.now(timezone.utc),
                            source_code=code_identity,
                            backend_schema=backend_schema,
                            workspace_code_schema_version=workspace_schema_version,
                            workspace_schema_versions=_workspace_versions(workspace),
                            units=unit_states,
                        )
                        write_manifest(
                            archive, manifest, write_budget=write_budget,
                        )
                    # Export is not complete until it satisfies the same
                    # archive limits and entry-closure rules as restore.
                    preflight_archive_directory(temporary, budget=resource_budget)
                    with zipfile.ZipFile(temporary, mode="r") as verifier:
                        verify_archive(verifier, budget=resource_budget)
                except Exception:
                    if temporary.exists():
                        temporary.unlink()
                    raise
        os.replace(temporary, destination)
        print(f"Backup written: {destination}")
        print("Included units: " + ", ".join(sorted(selected)))
        if getattr(code_identity, "kind", None) == "unknown":
            print("WARNING: producer code identity is unknown; restore will require an explicit override.")
        elif getattr(code_identity, "dirty", False):
            print("WARNING: producer working tree is dirty; restore will require an explicit override.")
    finally:
        await database.dispose()
        if temporary.exists():
            temporary.unlink()


def _verify_build_pair(manifest: BackupManifest, *, allow_unverified: bool) -> None:
    archived = manifest.source_code
    current = source_build_identity(REPOSITORY_ROOT)
    archived_commit = getattr(archived, "commit", None)
    current_commit = getattr(current, "commit", None)

    if archived_commit and current_commit and archived_commit != current_commit:
        raise ValueError(
            "code commit mismatch: archive was produced by "
            f"{archived_commit}, current checkout is {current_commit}. "
            f"Run: git checkout {archived_commit}"
        )
    if (
        archived_commit is None or current_commit is None
        or getattr(archived, "dirty", False)
        or getattr(current, "dirty", False)
    ) and not allow_unverified:
        raise ValueError(
            "code identity is unknown or the working tree is dirty; restore "
            "requires a clean, matching checkout. Advanced override: "
            "--allow-unverified-code"
        )


def _load_selected_units(
    archive: zipfile.ZipFile,
    manifest: BackupManifest,
    selected: set[UnitName],
) -> LoadedArchiveUnits:
    cards: LoadedCardsUnit | None = None
    library: LoadedLibraryUnit | None = None
    workspace: LoadedWorkspaceUnit | None = None
    analysis: LoadedAnalysisUnit | None = None

    for name in selected:
        state = manifest.units[name]
        if not isinstance(state, IncludedUnit):
            raise ValueError(f"archive does not include requested unit {name!r}")
        entries = {entry.path: entry for entry in state.entries}
        if name == "cards":
            card_snapshots = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("cards"), CardSnapshot,
            )
            card_metadata = CardsUnitMetadata.model_validate_json(
                archive.read(ARCHIVE_LAYOUT.metadata_path("cards"))
            )
            if len(card_snapshots) != state.record_count:
                raise ValueError(
                    "Cards manifest count differs from "
                    f"{ARCHIVE_LAYOUT.index_path('cards')}"
                )
            cards = LoadedCardsUnit(tuple(card_snapshots), card_metadata)
        elif name == "library":
            library_snapshots = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("library"), LibrarySnapshot,
            )
            library_metadata = LibraryUnitMetadata.model_validate_json(
                archive.read(ARCHIVE_LAYOUT.metadata_path("library"))
            )
            if len(library_snapshots) != state.record_count:
                raise ValueError(
                    "Library manifest count differs from "
                    f"{ARCHIVE_LAYOUT.index_path('library')}"
                )
            library = LoadedLibraryUnit(tuple(library_snapshots), library_metadata)
        elif name == "workspace":
            workspace_snapshots = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("workspace"),
                WorkspaceDocumentSnapshot,
            )
            workspace_metadata = WorkspaceUnitMetadata.model_validate_json(
                archive.read(ARCHIVE_LAYOUT.metadata_path("workspace"))
            )
            if len(workspace_snapshots) != state.record_count:
                raise ValueError(
                    "Workspace manifest count differs from "
                    f"{ARCHIVE_LAYOUT.index_path('workspace')}"
                )
            workspace = LoadedWorkspaceUnit(
                tuple(workspace_snapshots), workspace_metadata,
            )
        elif name == "analysis":
            analysis_snapshots = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("analysis"),
                AnalysisBundleSnapshot,
            )
            if len(analysis_snapshots) != state.record_count:
                raise ValueError("Analysis manifest count differs from its index")
            listed_paths = set(entries)
            payload_paths = {bundle.payload_path for bundle in analysis_snapshots}
            binary_paths = listed_paths - {ARCHIVE_LAYOUT.index_path("analysis")}
            if payload_paths != binary_paths:
                raise ValueError(
                    "Analysis index and manifest payload entries differ; "
                    f"unreferenced={sorted(binary_paths - payload_paths)}, "
                    f"missing={sorted(payload_paths - binary_paths)}"
                )
            analysis = LoadedAnalysisUnit(tuple(analysis_snapshots))

    return LoadedArchiveUnits(
        cards=cards,
        library=library,
        workspace=workspace,
        analysis=analysis,
    )

async def restore_archive(
    source: Path,
    username: str,
    selected_values: list[str] | None,
    *,
    allow_unverified_code: bool,
    allow_detached_library_roots: bool = False,
) -> None:
    source = source.expanduser().resolve()
    resource_budget = _archive_resource_budget()
    preflight_archive_directory(source, budget=resource_budget)
    with zipfile.ZipFile(source, mode="r") as archive:
        manifest = verify_archive(archive, budget=resource_budget)
        available = included_units(manifest)
        selected = _selected_units(selected_values) if selected_values else available
        if not selected:
            raise ValueError("archive contains no included persistence units")
        missing = selected - available
        if missing:
            raise ValueError(f"archive omits requested units: {sorted(missing)}")
        _verify_build_pair(manifest, allow_unverified=allow_unverified_code)
        current_schema_version = (
            current_workspace_schema_version(REPOSITORY_ROOT)
            if "workspace" in selected
            else None
        )
        loaded_units = _load_selected_units(archive, manifest, selected)
        if loaded_units.included_units != frozenset(selected):
            raise ValueError(
                "loaded archive units differ from the selected unit set"
            )
        workspace_contract = load_workspace_document_contract()
        archive_units = validate_archive_units(
            loaded_units, workspace_contract=workspace_contract,
        )

        library_root_policy = (
            LibraryRootRestorePolicy.ALLOW_DETACHMENT
            if allow_detached_library_roots
            else LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY
        )
        card_unit = archive_units.cards
        library_unit = archive_units.library
        workspace_unit = archive_units.workspace
        analysis_unit = archive_units.analysis

        card_root_plan = None
        if card_unit is not None and library_unit is not None:
            card_root_plan = build_library_root_restore_plan(
                archive_library_root_references(archive_units),
                library_unit.client_game_ids,
                policy=library_root_policy,
            )

        if workspace_unit is not None:
            if manifest.workspace_code_schema_version is None:
                raise ValueError(
                    "archive does not identify the workspace code schema version"
                )
            if current_schema_version != manifest.workspace_code_schema_version:
                raise ValueError(
                    "workspace code schema mismatch: archive was produced by "
                    f"schema {manifest.workspace_code_schema_version}, current checkout "
                    f"uses {current_schema_version}"
                )
            versions = _workspace_versions(workspace_unit.snapshots)
            if versions != manifest.workspace_schema_versions:
                raise ValueError("workspace schema metadata differs from its document payloads")
            mismatched = {
                key: value for key, value in versions.items()
                if key == workspace_contract.active_workspace_document_key
                and value != manifest.workspace_code_schema_version
            }
            if mismatched:
                raise ValueError(
                    "workspace schema version is not the version expected by "
                    f"this checkout ({current_schema_version}); mismatched: {mismatched}. "
                    "Checkout the producing commit rather than allowing a hydrate migration."
                )

        if manifest.backend_schema.kind != "alembic":
            raise ValueError(
                "archive does not identify a managed backend schema revision; "
                "refusing an unverifiable restore"
            )

        database = Database.from_uri(config.DATABASE_URI)
        try:
            async with database.session() as session:
                async with restore_transaction(session) as restore_session:
                    user_id = await _user_id(restore_session, username)
                    target_schema = await schema_identity(restore_session)
                    if target_schema.model_dump() != manifest.backend_schema.model_dump():
                        raise ValueError(
                            "backend schema revision mismatch: archive has "
                            f"{manifest.backend_schema.model_dump()}, target has "
                            f"{target_schema.model_dump()}. Restore into a database "
                            "prepared by the matching checkout; this command never migrates."
                        )

                    if card_unit is not None and card_root_plan is None:
                        card_root_plan = await preflight_archived_library_roots(
                            restore_session, user_id, archive_units,
                            policy=library_root_policy,
                        )
                    library_root_plan = None
                    # Replace Library first when Cards are also selected. Cards
                    # then bind directly to the new stable identity map; no
                    # intermediate NULL source relationship is persisted.
                    if library_unit is not None:
                        card_mode: LibraryRestoreCardMode
                        if card_unit is not None:
                            card_mode = ReplaceCardsFromArchive()
                        else:
                            library_root_plan = await preflight_existing_library_roots(
                                restore_session, user_id, archive_units,
                                policy=library_root_policy,
                            )
                            card_mode = PreserveExistingCards(library_root_plan)
                        await restore_library(
                            restore_session, user_id, archive_units,
                            card_mode=card_mode,
                        )
                    if card_unit is not None:
                        if card_root_plan is None:
                            raise ValueError(
                                "Cards restore has no Library-root preflight plan"
                            )
                        await restore_cards(
                            restore_session, user_id, archive_units,
                            library_root_plan=card_root_plan,
                        )
                    if workspace_unit is not None:
                        await restore_workspace(
                            restore_session, user_id, archive_units,
                        )
                    if analysis_unit is not None:
                        await restore_analysis(
                            restore_session, user_id, archive_units, archive.read,
                        )
            print(
                "Restored units transactionally: "
                + ", ".join(sorted(selected))
            )
            print(f"Target tenant: {username!r}")
            permitted_detachments = (
                card_root_plan.permitted_detachments
                if card_root_plan is not None
                else (
                    library_root_plan.permitted_detachments
                    if library_root_plan is not None
                    else ()
                )
            )
            if permitted_detachments:
                samples = [
                    f"{item.card_public_id} -> {item.client_game_id}"
                    for item in permitted_detachments[:10]
                ]
                print(
                    "WARNING: explicitly detached "
                    f"{len(permitted_detachments)} card Library root(s) "
                    "under --allow-detached-library-roots; "
                    f"sample card -> game identities: {samples}"
                )
        finally:
            await database.dispose()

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


if __name__ == "__main__":
    main()
