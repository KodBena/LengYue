"""scripts/backup_restore_executor.py

Verify archive contracts and orchestrate the transactional tenant restore.
The repository root and resource budget are explicit invocation inputs.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import zipfile
from pathlib import Path

from core.config import config
from core.database import Database
from domain.backup_archive import (
    AnalysisBundleSnapshot,
    BackupManifest,
    CardSnapshot,
    CardsUnitMetadata,
    IncludedUnit,
    LibrarySnapshot,
    LibraryUnitMetadata,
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
from repositories.backup_export_repository import schema_identity
from repositories.backup_restore_roots import (
    LibraryRestoreCardMode,
    LibraryRootRestorePolicy,
    PreserveExistingCards,
    ReplaceCardsFromArchive,
    archive_library_root_references,
    build_library_root_restore_plan,
    preflight_archived_library_roots,
    preflight_existing_library_roots,
)
from repositories.backup_restore_transaction import restore_transaction
from repositories.backup_restore_cards import restore_cards
from repositories.backup_restore_library import restore_library
from repositories.backup_restore_workspace import restore_workspace
from repositories.backup_restore_analysis import restore_analysis
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)
from scripts.backup_archive_provenance import (
    current_workspace_schema_version,
    source_build_identity,
)
from scripts.backup_archive_reader import (
    included_units,
    preflight_archive_directory,
    read_jsonl,
    verify_archive,
)
from scripts.backup_tenant import user_id_for_username
from scripts.backup_workspace_schema import workspace_versions
from scripts.backup_unit_selection import select_backup_units


def _verify_build_pair(
    manifest: BackupManifest,
    *,
    allow_unverified: bool,
    repository_root: Path,
) -> None:
    archived = manifest.source_code
    current = source_build_identity(repository_root)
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
    repository_root: Path,
    resource_budget: BackupArchiveResourceBudget,
    allow_detached_library_roots: bool = False,
) -> None:
    source = source.expanduser().resolve()
    preflight_archive_directory(source, budget=resource_budget)
    with zipfile.ZipFile(source, mode="r") as archive:
        manifest = verify_archive(archive, budget=resource_budget)
        available = included_units(manifest)
        selected = select_backup_units(selected_values) if selected_values else available
        if not selected:
            raise ValueError("archive contains no included persistence units")
        missing = selected - available
        if missing:
            raise ValueError(f"archive omits requested units: {sorted(missing)}")
        _verify_build_pair(
            manifest,
            allow_unverified=allow_unverified_code,
            repository_root=repository_root,
        )
        current_schema_version = (
            current_workspace_schema_version(repository_root)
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
            versions = workspace_versions(workspace_unit.snapshots)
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
                    user_id = await user_id_for_username(restore_session, username)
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


