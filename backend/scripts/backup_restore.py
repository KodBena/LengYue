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
from pathlib import Path
from typing import cast
from uuid import UUID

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
    BranchSource,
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
from domain.workspace_card_ids import workspace_card_public_id_references
from domain.workspace_document_contract import WorkspaceDocumentContract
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
from scripts.backup_archive_io import (
    current_workspace_schema_version,
    included_units,
    read_jsonl,
    source_build_identity,
    verify_archive,
    write_bytes,
    write_jsonl,
    write_json_record,
)



ALL_UNITS: tuple[UnitName, ...] = ("cards", "library", "workspace", "analysis")
BACKEND_REPOSITORY_ROOT = BACKEND_ROOT.parent
REPOSITORY_ROOT = (
    BACKEND_REPOSITORY_ROOT
    if (BACKEND_REPOSITORY_ROOT / "frontend" / "src" / "store" / "migrations.ts").is_file()
    else BACKEND_ROOT
)
LoadedUnits = tuple[
    list[CardSnapshot],
    CardsUnitMetadata | None,
    list[LibrarySnapshot],
    LibraryUnitMetadata | None,
    list[WorkspaceDocumentSnapshot],
    WorkspaceUnitMetadata | None,
    list[AnalysisBundleSnapshot],
]


def _selected_units(values: list[str] | None) -> set[UnitName]:
    if not values:
        return set(ALL_UNITS)
    return cast(set[UnitName], set(values))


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
    documents: list[WorkspaceDocumentSnapshot],
) -> dict[str, int | None]:
    versions: dict[str, int | None] = {}
    for document in documents:
        value = document.data.get("schemaVersion")
        versions[document.key] = value if type(value) is int else None
    return versions


def _write_analysis_unit(
    archive: zipfile.ZipFile,
    snapshots: list[AnalysisBundleSnapshot],
    payload_entries: list[ArchiveEntry],
) -> list[ArchiveEntry]:
    index = write_jsonl(
        archive, "analysis", ARCHIVE_LAYOUT.index_path("analysis"), snapshots,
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
                                ),
                                write_json_record(
                                    archive,
                                    "cards",
                                    ARCHIVE_LAYOUT.metadata_path("cards"),
                                    card_metadata,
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
                                ),
                                write_json_record(
                                    archive,
                                    "library",
                                    ARCHIVE_LAYOUT.metadata_path("library"),
                                    library_metadata,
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
                            entries = [
                                write_jsonl(
                                    archive, "workspace",
                                    ARCHIVE_LAYOUT.index_path("workspace"), workspace,
                                ),
                                write_json_record(
                                    archive, "workspace",
                                    ARCHIVE_LAYOUT.metadata_path("workspace"),
                                    workspace_metadata,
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
                                snapshot, user_id
                            ):
                                analysis_snapshots.append(analysis_snapshot)
                                payload_entries.append(write_bytes(
                                    archive, "analysis", analysis_snapshot.payload_path,
                                    payload,
                                ))
                            entries = _write_analysis_unit(
                                archive, analysis_snapshots, payload_entries,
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

                        _validate_loaded_units(
                            selected, cards, card_metadata, library,
                            library_metadata, workspace, workspace_metadata,
                            analysis_snapshots,
                            workspace_contract=workspace_contract,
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
                        archive.writestr(
                            ARCHIVE_LAYOUT.manifest_path,
                            manifest.model_dump_json(indent=2),
                        )
                    # Export is not complete until it satisfies the same
                    # archive limits and entry-closure rules as restore.
                    with zipfile.ZipFile(temporary, mode="r") as verifier:
                        verify_archive(verifier)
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
) -> LoadedUnits:
    cards: list[CardSnapshot] = []
    library: list[LibrarySnapshot] = []
    workspace: list[WorkspaceDocumentSnapshot] = []
    workspace_metadata: WorkspaceUnitMetadata | None = None
    analysis: list[AnalysisBundleSnapshot] = []
    card_metadata: CardsUnitMetadata | None = None
    library_metadata: LibraryUnitMetadata | None = None

    for name in selected:
        state = manifest.units[name]
        if not isinstance(state, IncludedUnit):
            raise ValueError(f"archive does not include requested unit {name!r}")
        entries = {entry.path: entry for entry in state.entries}
        if name == "cards":
            cards = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("cards"), CardSnapshot,
            )
            card_metadata = CardsUnitMetadata.model_validate_json(
                archive.read(ARCHIVE_LAYOUT.metadata_path("cards"))
            )
            if len(cards) != state.record_count:
                raise ValueError(
                    "Cards manifest count differs from "
                    f"{ARCHIVE_LAYOUT.index_path('cards')}"
                )
        elif name == "library":
            library = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("library"), LibrarySnapshot,
            )
            library_metadata = LibraryUnitMetadata.model_validate_json(
                archive.read(ARCHIVE_LAYOUT.metadata_path("library"))
            )
            if len(library) != state.record_count:
                raise ValueError(
                    "Library manifest count differs from "
                    f"{ARCHIVE_LAYOUT.index_path('library')}"
                )
        elif name == "workspace":
            workspace = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("workspace"),
                WorkspaceDocumentSnapshot,
            )
            workspace_metadata = WorkspaceUnitMetadata.model_validate_json(
                archive.read(ARCHIVE_LAYOUT.metadata_path("workspace"))
            )
            if len(workspace) != state.record_count:
                raise ValueError(
                    "Workspace manifest count differs from "
                    f"{ARCHIVE_LAYOUT.index_path('workspace')}"
                )
        elif name == "analysis":
            analysis = read_jsonl(
                archive, ARCHIVE_LAYOUT.index_path("analysis"),
                AnalysisBundleSnapshot,
            )
            if len(analysis) != state.record_count:
                raise ValueError("Analysis manifest count differs from its index")
            listed_paths = set(entries)
            payload_paths = {bundle.payload_path for bundle in analysis}
            if len(payload_paths) != len(analysis):
                raise ValueError("Analysis unit contains duplicate board IDs or payload paths")
            binary_paths = listed_paths - {ARCHIVE_LAYOUT.index_path("analysis")}
            if payload_paths != binary_paths:
                raise ValueError(
                    "Analysis index and manifest payload entries differ; "
                    f"unreferenced={sorted(binary_paths - payload_paths)}, "
                    f"missing={sorted(payload_paths - binary_paths)}"
                )
    return (
        cards, card_metadata, library, library_metadata,
        workspace, workspace_metadata, analysis,
    )


def _validate_loaded_units(
    selected: set[UnitName],
    cards: list[CardSnapshot],
    card_metadata: CardsUnitMetadata | None,
    library: list[LibrarySnapshot],
    library_metadata: LibraryUnitMetadata | None,
    workspace: list[WorkspaceDocumentSnapshot],
    workspace_metadata: WorkspaceUnitMetadata | None,
    analysis: list[AnalysisBundleSnapshot],
    *,
    workspace_contract: WorkspaceDocumentContract,
) -> None:
    """Validate cross-record invariants before opening a database transaction."""
    if "cards" in selected:
        if card_metadata is None:
            raise ValueError("Cards unit has no counter metadata")
        public_ids = {item.public_id for item in cards}
        ordinals = {item.display_ordinal for item in cards}
        if len(public_ids) != len(cards):
            raise ValueError("Cards unit contains duplicate public_id values")
        if len(ordinals) != len(cards):
            raise ValueError("Cards unit contains duplicate display ordinals")
        if card_metadata.next_card_ordinal < max(ordinals, default=0):
            raise ValueError("Cards counter is lower than a card display_ordinal")

        parents: dict[UUID, UUID] = {}
        for item in cards:
            if isinstance(item.source, BranchSource):
                parent_id = item.source.parent_public_id
                if parent_id not in public_ids:
                    raise ValueError(
                        f"branch parent {parent_id} is absent from Cards unit"
                    )
                parents[item.public_id] = parent_id

        resolved: set[UUID] = set()
        for start_id in parents:
            path: set[UUID] = set()
            current_id = start_id
            while current_id in parents and current_id not in resolved:
                if current_id in path:
                    raise ValueError("Cards unit contains a source cycle")
                path.add(current_id)
                current_id = parents[current_id]
            resolved.update(path)

    if "library" in selected:
        if library_metadata is None:
            raise ValueError("Library unit has no counter metadata")
        game_ids = {item.client_game_id for item in library}
        ordinals = {item.display_ordinal for item in library}
        if len(game_ids) != len(library):
            raise ValueError("Library unit contains duplicate client_game_id values")
        if len(ordinals) != len(library):
            raise ValueError("Library unit contains duplicate display ordinals")
        if library_metadata.next_game_ordinal < max(ordinals, default=0):
            raise ValueError("Library counter is lower than a game display_ordinal")

    if "workspace" in selected:
        if workspace_metadata is None:
            raise ValueError("Workspace unit has no card-identity metadata")
        keys = {item.key for item in workspace}
        if len(keys) != len(workspace):
            raise ValueError("Workspace unit contains duplicate document keys")
        active_document = next(
            (
                document for document in workspace
                if document.key == workspace_contract.active_workspace_document_key
            ),
            None,
        )
        references = (
            set(workspace_card_public_id_references(
                active_document.data, contract=workspace_contract,
            ))
            if active_document is not None
            else set()
        )
        metadata_public_ids = set(workspace_metadata.card_public_ids)
        if references != metadata_public_ids:
            raise ValueError(
                "Workspace metadata and active document card identities differ; "
                f"metadata-only={sorted(map(str, metadata_public_ids - references))[:10]}, "
                f"document-only={sorted(map(str, references - metadata_public_ids))[:10]}"
            )
        if "cards" in selected:
            card_public_ids = {item.public_id for item in cards}
            missing_cards = references - card_public_ids
            if missing_cards:
                raise ValueError(
                    "Workspace references cards absent from the included Cards unit: "
                    f"{sorted(map(str, missing_cards))[:10]}"
                )

    if "analysis" in selected:
        board_ids = {item.board_id for item in analysis}
        payload_paths = {item.payload_path for item in analysis}
        if len(board_ids) != len(analysis) or len(payload_paths) != len(analysis):
            raise ValueError("Analysis unit contains duplicate board IDs or payload paths")


async def restore_archive(
    source: Path,
    username: str,
    selected_values: list[str] | None,
    *,
    allow_unverified_code: bool,
    allow_detached_library_roots: bool = False,
) -> None:
    source = source.expanduser().resolve()
    with zipfile.ZipFile(source, mode="r") as archive:
        manifest = verify_archive(archive)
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
        (
            cards, card_metadata, library, library_metadata,
            workspace, workspace_metadata, analysis,
        ) = _load_selected_units(archive, manifest, selected)
        workspace_contract = load_workspace_document_contract()
        _validate_loaded_units(
            selected, cards, card_metadata, library, library_metadata,
            workspace, workspace_metadata, analysis,
            workspace_contract=workspace_contract,
        )
        library_root_policy = (
            LibraryRootRestorePolicy.ALLOW_DETACHMENT
            if allow_detached_library_roots
            else LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY
        )
        card_root_plan = None
        if "cards" in selected and "library" in selected:
            card_root_plan = build_library_root_restore_plan(
                archive_library_root_references(cards),
                (item.client_game_id for item in library),
                policy=library_root_policy,
            )

        if "workspace" in selected:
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
            versions = _workspace_versions(workspace)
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

                    if "cards" in selected and card_root_plan is None:
                        card_root_plan = await preflight_archived_library_roots(
                            restore_session, user_id, cards, policy=library_root_policy,
                        )
                    library_root_plan = None
                    # Replace Library first when Cards are also selected. Cards
                    # then bind directly to the new stable identity map; no
                    # intermediate NULL source relationship is persisted.
                    if "library" in selected:
                        if library_metadata is None:
                            raise ValueError("Library unit has no counter metadata")
                        if "cards" in selected:
                            card_mode = ReplaceCardsFromArchive()
                        else:
                            library_root_plan = await preflight_existing_library_roots(
                                restore_session, user_id, library, policy=library_root_policy,
                            )
                            card_mode = PreserveExistingCards(library_root_plan)
                        await restore_library(
                            restore_session, user_id, library, library_metadata,
                            card_mode=card_mode,
                        )
                    if "cards" in selected:
                        if card_metadata is None:
                            raise ValueError("Cards unit has no counter metadata")
                        if card_root_plan is None:
                            raise ValueError(
                                "Cards restore has no Library-root preflight plan"
                            )
                        await restore_cards(
                            restore_session, user_id, cards, card_metadata,
                            workspace_is_being_restored=("workspace" in selected),
                            library_root_plan=card_root_plan,
                        )
                    if "workspace" in selected:
                        if workspace_metadata is None:
                            raise ValueError("Workspace unit has no card-identity metadata")
                        await restore_workspace(
                            restore_session, user_id, workspace, workspace_metadata,
                        )
                    if "analysis" in selected:
                        await restore_analysis(
                            restore_session, user_id, analysis, archive.read,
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
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    export = commands.add_parser("export", help="write a versioned backup (default: all units)")
    export.add_argument("archive", nargs="?", type=Path)
    export.add_argument("--username", default="local_user")
    export.add_argument("--unit", action="append", choices=ALL_UNITS)

    restore = commands.add_parser("restore", help="restore included units (default: all)")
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

    inspect = commands.add_parser("inspect", help="verify and display an archive manifest")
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
    with zipfile.ZipFile(args.archive, mode="r") as archive:
        manifest = verify_archive(archive)
        print(manifest.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
