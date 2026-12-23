"""scripts/backup_export.py

Compose the validated tenant snapshot into a versioned backup archive.
Resource policy and repository root are explicit inputs; ZIP primitives and
persistence projections are owned by their respective adapters.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import os
import zipfile
from collections.abc import Sequence
from datetime import datetime, timezone
from pathlib import Path

from core.config import config
from core.database import Database
from domain.backup_archive import (
    AnalysisBundleSnapshot,
    ArchiveEntry,
    BackupManifest,
    CardSnapshot,
    CardsUnitMetadata,
    ExcludedUnit,
    IncludedUnit,
    LibrarySnapshot,
    LibraryUnitMetadata,
    UnitState,
    WorkspaceDocumentSnapshot,
    WorkspaceUnitMetadata,
)
from domain.backup_archive_layout import ARCHIVE_LAYOUT, UnitName
from domain.backup_resource_budget import BackupArchiveResourceBudget
from domain.backup_restore import (
    LoadedAnalysisUnit,
    LoadedArchiveUnits,
    LoadedCardsUnit,
    LoadedLibraryUnit,
    LoadedWorkspaceUnit,
    validate_archive_units,
)
from repositories.backup_export_repository import (
    export_cards,
    export_library,
    export_read_snapshot,
    export_schema_identity,
    export_workspace,
    stream_analysis,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)
from scripts.backup_archive_provenance import (
    current_workspace_schema_version,
    source_build_identity,
)
from scripts.backup_archive_reader import (
    preflight_archive_directory,
    verify_archive,
)
from scripts.backup_archive_writer import (
    ArchiveWriteBudget,
    write_bytes,
    write_jsonl,
    write_json_record,
    write_manifest,
)
from scripts.backup_tenant import user_id_for_username
from scripts.backup_workspace_schema import workspace_versions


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
    destination: Path,
    username: str,
    selected: set[UnitName],
    *,
    repository_root: Path,
    resource_budget: BackupArchiveResourceBudget,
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
                user_id = await user_id_for_username(snapshot, username)
                backend_schema = await export_schema_identity(snapshot)
                code_identity = source_build_identity(repository_root)
                workspace_schema_version = (
                    current_workspace_schema_version(repository_root)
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
                            workspace_schema_versions=workspace_versions(workspace),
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



