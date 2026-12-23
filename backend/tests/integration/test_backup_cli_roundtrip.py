"""tests/integration/test_backup_cli_roundtrip.py

Exercise the public backup CLI across isolated source and target databases.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Mapping, NamedTuple
from uuid import UUID, uuid4

import pytest
from sqlalchemy import delete, insert, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import Database
from db.schema import (
    analysis_bundles,
    card,
    card_source,
    card_tag,
    documents,
    game_source,
    metadata,
    tag,
    user_display_counters,
    users,
)
from domain.backup_archive import (
    AnalysisBundleSnapshot,
    BackupManifest,
    CardSnapshot,
    ExcludedUnit,
    IncludedUnit,
    LibrarySnapshot,
    WorkspaceDocumentSnapshot,
)
from domain.backup_archive_layout import ARCHIVE_LAYOUT
from domain.json_types import JsonObject, validate_json_object
from domain.workspace_document_contract import WorkspaceDocumentKey
from repositories.workspace_document_contract_repository import (
    active_workspace_document_key,
)
from scripts.backup_archive_provenance import current_workspace_schema_version
from tests.helpers import TreeBuilder


pytestmark = pytest.mark.integration

REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
BACKEND_ROOT = REPOSITORY_ROOT / "backend"
CLI_PATH = BACKEND_ROOT / "scripts" / "backup_restore.py"
TENANT_USERNAME = "testuser_1"
# Synthetic Alembic identity: source and target fixtures intentionally share it.
# The restore contract compares the two identities; this fixture does not claim
# that the literal is the repository's current migration head.
SCHEMA_REVISION = "0006_detached_card_roots"
WORKSPACE_KEY = WorkspaceDocumentKey("user_workspace_settings")


class CardPersistenceSnapshot(NamedTuple):
    """Named persistence projection; DB-local IDs remain distinct from UUIDs."""

    id: int
    public_id: UUID
    display_ordinal: int
    parent_id: int | None
    parent_public_id: UUID | None
    game_source_id: int | None
    root_client_game_id: UUID | None


@dataclass(frozen=True)
class TenantSnapshot:
    """Observable persistence projection used to compare source and target."""

    cards: tuple[CardPersistenceSnapshot, ...]
    library: tuple[tuple[UUID, int], ...]
    workspace: Mapping[WorkspaceDocumentKey, JsonObject]
    analysis: tuple[tuple[UUID, str, bytes, int, int], ...]
    card_tags: tuple[tuple[UUID, str], ...]
    counters: tuple[int, int] | None


def _database_uri(path: Path) -> str:
    return f"sqlite+aiosqlite:///{path}"


def _run_cli(database_uri: str, *arguments: str) -> subprocess.CompletedProcess[str]:
    """Invoke the shipped command in an isolated process environment.

    Export records Git provenance and restore rejects a dirty producer tree
    unless the explicit override is supplied. These tests intentionally omit
    that override, so run them from a clean checkout (no tracked or untracked
    changes); a dirty local worktree is expected to fail at restore.
    """
    environment = os.environ.copy()
    environment["DATABASE_URI"] = database_uri
    environment["SECRET_KEY"] = "backup-cli-roundtrip-test-secret"
    command = [sys.executable, str(CLI_PATH), *arguments]
    result = subprocess.run(
        command,
        cwd=BACKEND_ROOT,
        env=environment,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert result.returncode == 0, (
        f"CLI command {command!r} exited {result.returncode}.\n"
        f"stdout:\n{result.stdout}\nstderr:\n{result.stderr}"
    )
    return result


async def _install_schema_identity(session: AsyncSession) -> None:
    await session.execute(text(
        "CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"
    ))
    await session.execute(
        text(
            "INSERT INTO alembic_version (version_num) "
            "VALUES (:revision)"
        ),
        {"revision": SCHEMA_REVISION},
    )


async def _seed_populated_database(
    database_uri: str,
    *,
    workspace_marker: str,
    analysis_payload: bytes,
) -> None:
    """Create all units and a deliberate gap in the tenant's Card primary keys."""
    database = Database.from_uri(database_uri)
    try:
        async with database.engine.begin() as connection:
            await connection.run_sync(metadata.create_all)
        async with database.session() as session:
            async with session.begin():
                await _install_schema_identity(session)
                builder = TreeBuilder(session)
                await builder.setup_base()
                ids = await builder.build({
                    "root": None,
                    "deleted": "root",
                    "child": "root",
                })
                await builder.add_tags({
                    "root": ["opening"],
                    "child": ["tesuji"],
                }, ids)
                # Remove the dependent edge explicitly before deleting the
                # intermediate Card; the resulting [1, 3] IDs are the witness.
                await session.execute(
                    delete(card_source).where(card_source.c.card_id == ids["deleted"])
                )
                await session.execute(
                    delete(card).where(card.c.id == ids["deleted"])
                )
                await session.execute(
                    insert(user_display_counters).values(
                        user_id=1,
                        next_card_ordinal=4,
                        next_game_ordinal=2,
                    )
                )
                await session.execute(
                    insert(documents).values(
                        key=WORKSPACE_KEY,
                        user_id=1,
                        data={
                            "marker": workspace_marker,
                            "settings": {"boardSize": 19, "sound": False},
                        },
                    )
                )
                # Exercise the actual active-document path: schema-version
                # enforcement plus UUID archival of every declared CardId path.
                await session.execute(
                    insert(documents).values(
                        key=active_workspace_document_key(),
                        user_id=1,
                        data={
                            "schemaVersion": int(
                                current_workspace_schema_version(REPOSITORY_ROOT)
                            ),
                            "boards": [{"sourceCardId": ids["root"]}],
                            "session": {
                                "reviews": {
                                    "review": {
                                        "queue": [ids["child"]],
                                        "grindReviewedCardIds": [],
                                        "grindPendingCardIds": [],
                                        "loadFailure": None,
                                    },
                                },
                            },
                        },
                    )
                )
                await session.execute(
                    insert(analysis_bundles).values(
                        user_id=1,
                        board_id=uuid4(),
                        scheme="json",
                        payload=analysis_payload,
                        record_count=1,
                        byte_size=len(analysis_payload),
                        format_descriptor=None,
                        uncompressed_byte_size=None,
                    )
                )
    finally:
        await database.dispose()


async def _seed_empty_tenant_database(database_uri: str) -> None:
    database = Database.from_uri(database_uri)
    try:
        async with database.engine.begin() as connection:
            await connection.run_sync(metadata.create_all)
        async with database.session() as session:
            async with session.begin():
                await _install_schema_identity(session)
                await session.execute(
                    insert(users).values(
                        id=1, username=TENANT_USERNAME, has_password=False,
                    )
                )
    finally:
        await database.dispose()


async def _seed_workspace_only_database(
    database_uri: str,
    *,
    workspace_marker: str,
) -> None:
    database = Database.from_uri(database_uri)
    try:
        async with database.engine.begin() as connection:
            await connection.run_sync(metadata.create_all)
        async with database.session() as session:
            async with session.begin():
                await _install_schema_identity(session)
                await session.execute(
                    insert(users).values(
                        id=1, username=TENANT_USERNAME, has_password=False,
                    )
                )
                await session.execute(
                    insert(documents).values(
                        key=WORKSPACE_KEY,
                        user_id=1,
                        data={"marker": workspace_marker},
                    )
                )
                await session.execute(
                    insert(documents).values(
                        key=active_workspace_document_key(),
                        user_id=1,
                        data={
                            "schemaVersion": int(
                                current_workspace_schema_version(REPOSITORY_ROOT)
                            ),
                            "boards": [],
                            "session": {"reviews": {}},
                        },
                    )
                )
    finally:
        await database.dispose()


async def _insert_analysis_bundle(
    database_uri: str,
    *,
    payload: bytes,
) -> None:
    database = Database.from_uri(database_uri)
    try:
        async with database.session() as session:
            async with session.begin():
                await session.execute(
                    insert(analysis_bundles).values(
                        user_id=1,
                        board_id=uuid4(),
                        scheme="json",
                        payload=payload,
                        record_count=1,
                        byte_size=len(payload),
                        format_descriptor=None,
                        uncompressed_byte_size=None,
                    )
                )
    finally:
        await database.dispose()


async def _read_tenant(database_uri: str) -> TenantSnapshot:
    database = Database.from_uri(database_uri)
    try:
        async with database.session() as session:
            parent = card.alias("backup_cli_parent")
            card_rows = (await session.execute(
                select(
                    card.c.id,
                    card.c.public_id,
                    card.c.display_ordinal,
                    card_source.c.card_source_id,
                    parent.c.public_id.label("parent_public_id"),
                    card_source.c.game_source_id,
                    game_source.c.client_game_id.label("root_client_game_id"),
                )
                .select_from(
                    card.join(card_source, card_source.c.card_id == card.c.id)
                    .outerjoin(parent, parent.c.id == card_source.c.card_source_id)
                    .outerjoin(
                        game_source,
                        game_source.c.id == card_source.c.game_source_id,
                    )
                )
                .where(card.c.user_id == 1)
                .order_by(card.c.display_ordinal)
            )).all()
            cards = tuple(
                CardPersistenceSnapshot(
                    id=int(row.id),
                    public_id=row.public_id,
                    display_ordinal=int(row.display_ordinal),
                    parent_id=(
                        int(row.card_source_id)
                        if row.card_source_id is not None else None
                    ),
                    parent_public_id=row.parent_public_id,
                    game_source_id=(
                        int(row.game_source_id)
                        if row.game_source_id is not None else None
                    ),
                    root_client_game_id=row.root_client_game_id,
                )
                for row in card_rows
            )
            library = tuple(
                (
                    row.client_game_id,
                    int(row.display_ordinal),
                )
                for row in (await session.execute(
                    select(
                        game_source.c.client_game_id,
                        game_source.c.display_ordinal,
                    )
                    .where(game_source.c.user_id == 1)
                    .order_by(game_source.c.display_ordinal)
                )).all()
            )
            workspace = MappingProxyType({
                WorkspaceDocumentKey(row.key): validate_json_object(row.data)
                for row in (await session.execute(
                    select(documents.c.key, documents.c.data)
                    .where(documents.c.user_id == 1)
                    .order_by(documents.c.key)
                )).all()
            })
            analysis = tuple(
                (
                    row.board_id,
                    row.scheme,
                    bytes(row.payload),
                    int(row.record_count),
                    int(row.byte_size),
                )
                for row in (await session.execute(
                    select(
                        analysis_bundles.c.board_id,
                        analysis_bundles.c.scheme,
                        analysis_bundles.c.payload,
                        analysis_bundles.c.record_count,
                        analysis_bundles.c.byte_size,
                    )
                    .where(analysis_bundles.c.user_id == 1)
                    .order_by(analysis_bundles.c.board_id)
                )).all()
            )
            card_tags = tuple(
                (row.public_id, row.name)
                for row in (await session.execute(
                    select(card.c.public_id, tag.c.name)
                    .select_from(
                        card.join(card_tag, card_tag.c.card_id == card.c.id)
                        .join(tag, tag.c.id == card_tag.c.tag_id)
                    )
                    .where(card.c.user_id == 1)
                    .order_by(card.c.public_id, tag.c.name)
                )).all()
            )
            counter_row = (await session.execute(
                select(
                    user_display_counters.c.next_card_ordinal,
                    user_display_counters.c.next_game_ordinal,
                ).where(user_display_counters.c.user_id == 1)
            )).one_or_none()
            counters = (
                (
                    int(counter_row.next_card_ordinal),
                    int(counter_row.next_game_ordinal),
                )
                if counter_row is not None else None
            )
            return TenantSnapshot(
                cards=cards,
                library=library,
                workspace=workspace,
                analysis=analysis,
                card_tags=card_tags,
                counters=counters,
            )
    finally:
        await database.dispose()


async def test_public_cli_roundtrips_all_four_units_without_copying_card_ids(
    tmp_path: Path,
) -> None:
    source_uri = _database_uri(tmp_path / "source.db")
    target_uri = _database_uri(tmp_path / "target.db")
    archive_path = tmp_path / "all-units.zip"
    payload = b'{"boardId":"round-trip","records":[{"move":"D4"}]}'
    await _seed_populated_database(
        source_uri,
        workspace_marker="source-workspace",
        analysis_payload=payload,
    )
    await _seed_empty_tenant_database(target_uri)

    source = await _read_tenant(source_uri)
    assert [row.id for row in source.cards] == [1, 3]
    assert len(source.library) == len(source.analysis) == 1
    assert set(source.workspace) == {
        WORKSPACE_KEY, active_workspace_document_key(),
    }

    export_result = _run_cli(
        source_uri, "export", str(archive_path), "--username", TENANT_USERNAME,
    )
    assert "Backup written:" in export_result.stdout
    inspect_result = _run_cli(source_uri, "inspect", str(archive_path))
    assert '"archive_format": "lengyue.study-backup"' in inspect_result.stdout

    with zipfile.ZipFile(archive_path, mode="r") as archive:
        manifest = BackupManifest.model_validate_json(
            archive.read(ARCHIVE_LAYOUT.manifest_path)
        )
        for unit in ("cards", "library", "workspace", "analysis"):
            state = manifest.units[unit]
            assert isinstance(state, IncludedUnit)
            assert state.record_count > 0

        card_records = tuple(
            CardSnapshot.model_validate_json(line)
            for line in archive.read(ARCHIVE_LAYOUT.index_path("cards")).splitlines()
        )
        library_records = tuple(
            LibrarySnapshot.model_validate_json(line)
            for line in archive.read(ARCHIVE_LAYOUT.index_path("library")).splitlines()
        )
        workspace_records = tuple(
            WorkspaceDocumentSnapshot.model_validate_json(line)
            for line in archive.read(
                ARCHIVE_LAYOUT.index_path("workspace")
            ).splitlines()
        )
        workspace_records_by_key = {
            WorkspaceDocumentKey(item.key): item for item in workspace_records
        }
        assert len(workspace_records_by_key) == len(workspace_records)
        assert set(workspace_records_by_key) == set(source.workspace)
        # Non-active documents round-trip as ordinary JSON. The active document
        # deliberately changes CardId representation from runtime integers to
        # archived public UUID strings, asserted below against the Card records.
        assert workspace_records_by_key[WORKSPACE_KEY].data == source.workspace[WORKSPACE_KEY]
        analysis_records = tuple(
            AnalysisBundleSnapshot.model_validate_json(line)
            for line in archive.read(
                ARCHIVE_LAYOUT.index_path("analysis")
            ).splitlines()
        )

        assert len(card_records) == 2
        assert len(library_records) == 1
        assert len(workspace_records) == len(source.workspace)
        root = next(item for item in card_records if item.source.kind == "library_root")
        child = next(item for item in card_records if item.source.kind == "branch")
        active_workspace = workspace_records_by_key[active_workspace_document_key()]
        assert active_workspace.data["schemaVersion"] == int(
            current_workspace_schema_version(REPOSITORY_ROOT)
        )
        assert active_workspace.data["boards"][0]["sourceCardId"] == str(root.public_id)
        assert active_workspace.data["session"]["reviews"]["review"]["queue"] == [
            str(child.public_id),
        ]
        workspace_metadata = json.loads(
            archive.read(ARCHIVE_LAYOUT.metadata_path("workspace"))
        )
        assert set(workspace_metadata["card_public_ids"]) == {
            str(item.public_id) for item in source.cards
        }
        assert len(analysis_records) == 1
        assert child.source.parent_public_id == root.public_id
        assert library_records[0].client_game_id == root.source.client_game_id
        assert workspace_records_by_key[WORKSPACE_KEY].data["marker"] == "source-workspace"
        assert archive.read(analysis_records[0].payload_path) == payload
        assert len(archive.namelist()) == len(set(archive.namelist()))

    restore_result = _run_cli(
        target_uri, "restore", str(archive_path), "--username", TENANT_USERNAME,
    )
    assert "Restored units transactionally:" in restore_result.stdout
    restored = await _read_tenant(target_uri)

    assert [row.id for row in restored.cards] == [1, 2]
    source_by_public_id = {row.public_id: row for row in source.cards}
    restored_by_public_id = {row.public_id: row for row in restored.cards}
    assert set(restored_by_public_id) == set(source_by_public_id)
    root_public_id = next(
        item.public_id for item in card_records if item.source.kind == "library_root"
    )
    child_public_id = next(
        item.public_id for item in card_records if item.source.kind == "branch"
    )
    assert restored_by_public_id[child_public_id].parent_id == (
        restored_by_public_id[root_public_id].id
    )
    assert restored_by_public_id[child_public_id].parent_public_id == root_public_id
    assert (
        restored_by_public_id[root_public_id].root_client_game_id
        == source_by_public_id[root_public_id].root_client_game_id
    )
    assert restored.library == source.library
    source_workspace_by_key = dict(source.workspace)
    restored_workspace_by_key = dict(restored.workspace)
    assert restored_workspace_by_key[WORKSPACE_KEY] == source_workspace_by_key[WORKSPACE_KEY]
    restored_active_workspace = restored_workspace_by_key[active_workspace_document_key()]
    assert restored_active_workspace["boards"][0]["sourceCardId"] == (
        restored_by_public_id[root_public_id].id
    )
    assert restored_active_workspace["session"]["reviews"]["review"]["queue"] == [
        restored_by_public_id[child_public_id].id,
    ]
    assert restored.analysis == source.analysis
    assert restored.card_tags == source.card_tags
    assert restored.counters == source.counters == (4, 2)


async def test_cli_selected_subsets_distinguish_included_empty_from_excluded(
    tmp_path: Path,
) -> None:
    source_uri = _database_uri(tmp_path / "subset-source.db")
    target_uri = _database_uri(tmp_path / "subset-target.db")
    empty_analysis_archive = tmp_path / "empty-analysis.zip"
    workspace_archive = tmp_path / "workspace-only.zip"
    target_payload = b'{"boardId":"target","records":[{"move":"Q16"}]}'
    await _seed_workspace_only_database(
        source_uri,
        workspace_marker="subset-source",
    )
    source_workspace = await _read_tenant(source_uri)
    assert set(source_workspace.workspace) == {
        WORKSPACE_KEY, active_workspace_document_key(),
    }
    await _seed_populated_database(
        target_uri,
        workspace_marker="target-workspace",
        analysis_payload=target_payload,
    )
    before_empty_restore = await _read_tenant(target_uri)

    _run_cli(
        source_uri,
        "export",
        str(empty_analysis_archive),
        "--username",
        TENANT_USERNAME,
        "--unit",
        "analysis",
    )
    with zipfile.ZipFile(empty_analysis_archive, mode="r") as archive:
        manifest = BackupManifest.model_validate_json(
            archive.read(ARCHIVE_LAYOUT.manifest_path)
        )
        assert isinstance(manifest.units["analysis"], IncludedUnit)
        assert manifest.units["analysis"].record_count == 0
        assert archive.read(ARCHIVE_LAYOUT.index_path("analysis")) == b""
        assert isinstance(manifest.units["cards"], ExcludedUnit)
        assert isinstance(manifest.units["library"], ExcludedUnit)
        assert isinstance(manifest.units["workspace"], ExcludedUnit)

    _run_cli(
        target_uri,
        "restore",
        str(empty_analysis_archive),
        "--username",
        TENANT_USERNAME,
        "--unit",
        "analysis",
    )
    after_empty_restore = await _read_tenant(target_uri)
    assert after_empty_restore.analysis == ()
    assert after_empty_restore.cards == before_empty_restore.cards
    assert after_empty_restore.library == before_empty_restore.library
    assert after_empty_restore.workspace == before_empty_restore.workspace

    preserved_payload = b'{"boardId":"preserved","records":[{"move":"C3"}]}'
    await _insert_analysis_bundle(target_uri, payload=preserved_payload)
    before_workspace_restore = await _read_tenant(target_uri)

    _run_cli(
        source_uri,
        "export",
        str(workspace_archive),
        "--username",
        TENANT_USERNAME,
        "--unit",
        "workspace",
    )
    with zipfile.ZipFile(workspace_archive, mode="r") as archive:
        manifest = BackupManifest.model_validate_json(
            archive.read(ARCHIVE_LAYOUT.manifest_path)
        )
        assert isinstance(manifest.units["workspace"], IncludedUnit)
        assert manifest.units["workspace"].record_count == len(source_workspace.workspace)
        workspace_records = tuple(
            WorkspaceDocumentSnapshot.model_validate_json(line)
            for line in archive.read(
                ARCHIVE_LAYOUT.index_path("workspace")
            ).splitlines()
        )
        workspace_records_by_key = {
            WorkspaceDocumentKey(item.key): item for item in workspace_records
        }
        assert len(workspace_records_by_key) == len(workspace_records)
        assert set(workspace_records_by_key) == set(source_workspace.workspace)
        assert {
            key: item.data for key, item in workspace_records_by_key.items()
        } == dict(source_workspace.workspace)
        assert isinstance(manifest.units["analysis"], ExcludedUnit)
        assert ARCHIVE_LAYOUT.index_path("analysis") not in archive.namelist()

    _run_cli(
        target_uri,
        "restore",
        str(workspace_archive),
        "--username",
        TENANT_USERNAME,
        "--unit",
        "workspace",
    )
    after_workspace_restore = await _read_tenant(target_uri)
    assert after_workspace_restore.workspace == source_workspace.workspace
    assert after_workspace_restore.workspace[WORKSPACE_KEY] == {"marker": "subset-source"}
    assert after_workspace_restore.workspace[active_workspace_document_key()] == {
        "schemaVersion": int(current_workspace_schema_version(REPOSITORY_ROOT)),
        "boards": [],
        "session": {"reviews": {}},
    }
    assert after_workspace_restore.cards == before_workspace_restore.cards
    assert after_workspace_restore.library == before_workspace_restore.library
    assert after_workspace_restore.analysis == before_workspace_restore.analysis
