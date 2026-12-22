"""Archive-integrity tests for the versioned backup ZIP boundary."""
from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from zipfile import ZipFile

import pytest
from pydantic import ValidationError

from domain.backup_archive import (
    ARCHIVE_LAYOUT,
    AlembicSchemaIdentity,
    ArchiveEntry,
    BackupManifest,
    CardsUnitMetadata,
    ExcludedUnit,
    IncludedUnit,
    UnknownBuildIdentity,
)
from scripts.backup_archive_io import (
    _environment_build_identity,
    current_workspace_schema_version,
    verify_archive,
    write_json_record,
    write_jsonl,
)

pytestmark = pytest.mark.unit


def _write_cards_archive(path, *, corrupt_digest: bool = False, omit_metadata: bool = False):
    with ZipFile(path, "w") as archive:
        cards_entry = write_jsonl(
            archive, "cards", ARCHIVE_LAYOUT.index_path("cards"), [],
        )
        metadata_entry = write_json_record(
            archive,
            "cards",
            ARCHIVE_LAYOUT.metadata_path("cards"),
            CardsUnitMetadata(next_card_ordinal=0),
        )
        entries = [cards_entry]
        if not omit_metadata:
            entries.append(metadata_entry)
        if corrupt_digest:
            entries[0] = entries[0].model_copy(
                update={"sha256": "0" * 64}
            )

        manifest = BackupManifest(
            archive_format="lengyue.study-backup",
            archive_version=1,
            created_at=datetime.now(timezone.utc),
            source_code=UnknownBuildIdentity(
                kind="unknown", reason="unit test fixture",
            ),
            backend_schema=AlembicSchemaIdentity(
                kind="alembic", revision="0006_detached_card_roots",
            ),
            workspace_code_schema_version=None,
            workspace_schema_versions={},
            units={
                "cards": IncludedUnit(
                    state="included", record_count=0, entries=tuple(entries),
                ),
                "library": ExcludedUnit(
                    state="excluded", reason="not-selected",
                ),
                "workspace": ExcludedUnit(
                    state="excluded", reason="not-selected",
                ),
                "analysis": ExcludedUnit(
                    state="excluded", reason="not-selected",
                ),
            },
        )
        archive.writestr(ARCHIVE_LAYOUT.manifest_path, manifest.model_dump_json())


def test_verify_archive_accepts_an_explicit_empty_cards_unit(tmp_path):
    path = tmp_path / "empty-cards.zip"
    _write_cards_archive(path)

    with ZipFile(path) as archive:
        manifest = verify_archive(archive)

    assert manifest.units["cards"].state == "included"
    assert manifest.units["cards"].record_count == 0
    assert manifest.units["library"].state == "excluded"


def test_verify_archive_rejects_checksum_mismatch_before_restore(tmp_path):
    path = tmp_path / "corrupt.zip"
    _write_cards_archive(path, corrupt_digest=True)

    with ZipFile(path) as archive:
        with pytest.raises(ValueError, match="checksum"):
            verify_archive(archive)


def test_verify_archive_rejects_an_incomplete_included_unit(tmp_path):
    path = tmp_path / "incomplete.zip"
    _write_cards_archive(path, omit_metadata=True)

    with ZipFile(path) as archive:
        with pytest.raises(ValueError, match="missing required entries"):
            verify_archive(archive)


def test_manifest_paths_cannot_escape_the_archive():
    with pytest.raises(ValidationError):
        ArchiveEntry(
            unit="cards",
            path="../outside.jsonl",
            sha256=hashlib.sha256(b"").hexdigest(),
            byte_size=0,
            record_count=0,
        )



def test_malformed_embedded_docker_identity_degrades_to_unknown(monkeypatch):
    monkeypatch.setenv("LENGYUE_BUILD_KIND", "branch")
    monkeypatch.setenv("LENGYUE_BUILD_COMMIT", "short")
    monkeypatch.setenv("LENGYUE_BUILD_BRANCH", "main")
    monkeypatch.setenv("LENGYUE_BUILD_DIRTY", "false")

    identity = _environment_build_identity()

    assert isinstance(identity, UnknownBuildIdentity)
    assert "malformed" in identity.reason



def _write_workspace_schema_source(repository_root, declaration: str) -> None:
    path = (
        repository_root
        / "frontend"
        / "src"
        / "store"
        / "migrations.ts"
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(declaration, encoding="utf-8")


def test_current_workspace_schema_version_uses_the_canonical_source_parser(
    tmp_path, monkeypatch,
):
    monkeypatch.delenv("LENGYUE_WORKSPACE_SCHEMA_VERSION", raising=False)
    _write_workspace_schema_source(
        tmp_path,
        "export const CURRENT_SCHEMA_VERSION: number = 86; // current",
    )

    assert current_workspace_schema_version(tmp_path) == 86


def test_current_workspace_schema_version_accepts_matching_embedded_identity(
    tmp_path, monkeypatch,
):
    monkeypatch.setenv("LENGYUE_WORKSPACE_SCHEMA_VERSION", "86")
    _write_workspace_schema_source(
        tmp_path,
        "export const CURRENT_SCHEMA_VERSION = 86;\n",
    )

    assert current_workspace_schema_version(tmp_path) == 86


def test_current_workspace_schema_version_rejects_source_embedded_drift(
    tmp_path, monkeypatch,
):
    monkeypatch.setenv("LENGYUE_WORKSPACE_SCHEMA_VERSION", "87")
    _write_workspace_schema_source(
        tmp_path,
        "export const CURRENT_SCHEMA_VERSION = 86;\n",
    )

    with pytest.raises(RuntimeError, match="differs from source"):
        current_workspace_schema_version(tmp_path)


def test_current_workspace_schema_version_uses_embedded_value_without_source(
    tmp_path, monkeypatch,
):
    monkeypatch.setenv("LENGYUE_WORKSPACE_SCHEMA_VERSION", "86")

    assert current_workspace_schema_version(tmp_path) == 86


def test_current_workspace_schema_version_rejects_empty_embedded_value(
    tmp_path, monkeypatch,
):
    monkeypatch.setenv("LENGYUE_WORKSPACE_SCHEMA_VERSION", "")

    with pytest.raises(RuntimeError, match="positive integer"):
        current_workspace_schema_version(tmp_path)
