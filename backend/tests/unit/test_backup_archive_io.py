"""backend/tests/unit/test_backup_archive_io.py

Archive-integrity tests for the versioned backup ZIP boundary.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import asyncio
import hashlib
import struct
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID
from zipfile import ZipFile

import pytest
from pydantic import ValidationError

from domain.backup_resource_budget import (
    ArchiveResourceLimit,
    ArchiveResourceLimitExceeded,
    BackupArchiveResourceBudget,
)
from domain.backup_archive import (
    AlembicSchemaIdentity,
    ArchiveEntry,
    BackupManifest,
    CardsUnitMetadata,
    ExcludedUnit,
    IncludedUnit,
    UnknownBuildIdentity,
)
from domain.backup_archive_layout import ARCHIVE_LAYOUT
from scripts import backup_restore_executor
from scripts.backup_archive_provenance import (
    _environment_build_identity,
    current_workspace_schema_version,
)
from scripts.backup_archive_reader import (
    preflight_archive_directory,
    verify_archive,
)
from scripts.backup_archive_writer import (
    ArchiveWriteBudget,
    write_bytes,
    write_json_record,
    write_jsonl,
    write_manifest,
)

pytestmark = pytest.mark.unit


TEST_RESOURCE_BUDGET = BackupArchiveResourceBudget(
    analysis_storage_limit_bytes=16 * 1024 * 1024,
    non_analysis_storage_limit_bytes=16 * 1024 * 1024,
    max_single_analysis_payload_bytes=2 * 1024 * 1024,
)


def _write_cards_archive(path, *, corrupt_digest: bool = False, omit_metadata: bool = False):
    write_budget = ArchiveWriteBudget(TEST_RESOURCE_BUDGET)
    with ZipFile(path, "w") as archive:
        cards_entry = write_jsonl(
            archive, "cards", ARCHIVE_LAYOUT.index_path("cards"), [],
            write_budget=write_budget,
        )
        metadata_entry = write_json_record(
            archive,
            "cards",
            ARCHIVE_LAYOUT.metadata_path("cards"),
            CardsUnitMetadata(next_card_ordinal=0),
            write_budget=write_budget,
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
        write_manifest(archive, manifest, write_budget=write_budget)


def test_verify_archive_accepts_an_explicit_empty_cards_unit(tmp_path):
    path = tmp_path / "empty-cards.zip"
    _write_cards_archive(path)

    with ZipFile(path) as archive:
        manifest = verify_archive(archive, budget=TEST_RESOURCE_BUDGET)

    assert manifest.units["cards"].state == "included"
    assert manifest.units["cards"].record_count == 0
    assert manifest.units["library"].state == "excluded"


def test_verify_archive_rejects_checksum_mismatch_before_restore(tmp_path):
    path = tmp_path / "corrupt.zip"
    _write_cards_archive(path, corrupt_digest=True)

    with ZipFile(path) as archive:
        with pytest.raises(ValueError, match="checksum"):
            verify_archive(archive, budget=TEST_RESOURCE_BUDGET)


def test_verify_archive_rejects_an_incomplete_included_unit(tmp_path):
    path = tmp_path / "incomplete.zip"
    _write_cards_archive(path, omit_metadata=True)

    with ZipFile(path) as archive:
        with pytest.raises(ValueError, match="missing required entries"):
            verify_archive(archive, budget=TEST_RESOURCE_BUDGET)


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


def test_archive_resource_budget_derives_all_limits_from_working_sets():
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=2 * 1024 * 1024 * 1024,
        non_analysis_storage_limit_bytes=4 * 1024 * 1024 * 1024,
        max_single_analysis_payload_bytes=100 * 1024 * 1024,
    )

    assert budget.max_expanded_archive_bytes == 6 * 1024 * 1024 * 1024
    assert budget.max_manifest_bytes == 8 * 1024 * 1024
    assert budget.max_zip_entries == 8176


def test_archive_writer_enforces_non_analysis_component_before_write(tmp_path):
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=8,
        non_analysis_storage_limit_bytes=4,
        max_single_analysis_payload_bytes=4,
        manifest_working_set_bytes=4096,
        manifest_expansion_factor=4,
        zip_directory_working_set_bytes=8192,
        zip_info_bytes_per_entry=4096,
        manifest_fixed_metadata_bytes=0,
        manifest_entry_reservation_bytes=128,
    )
    write_budget = ArchiveWriteBudget(budget)
    path = tmp_path / "over-budget.zip"

    with ZipFile(path, "w") as archive:
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            write_bytes(
                archive, "cards", "units/cards/payload.bin", b"x" * 5,
                write_budget=write_budget,
            )
        assert error.value.limit is ArchiveResourceLimit.NON_ANALYSIS_STORAGE_BYTES

    with ZipFile(path) as archive:
        assert archive.namelist() == []


def test_archive_writer_enforces_composed_expanded_budget_including_manifest():
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=4,
        non_analysis_storage_limit_bytes=4,
        max_single_analysis_payload_bytes=4,
        manifest_working_set_bytes=4096,
        manifest_expansion_factor=4,
        zip_directory_working_set_bytes=3 * 4096,
        zip_info_bytes_per_entry=4096,
        manifest_fixed_metadata_bytes=0,
        manifest_entry_reservation_bytes=128,
    )
    write_budget = ArchiveWriteBudget(budget)
    write_budget.begin_entry(
        unit="analysis", path=ARCHIVE_LAYOUT.index_path("analysis"),
    )
    write_budget.account_write(4)
    write_budget.end_entry()
    write_budget.begin_entry(
        unit="cards", path=ARCHIVE_LAYOUT.index_path("cards"),
    )
    write_budget.account_write(4)
    write_budget.end_entry()
    write_budget.begin_entry(
        unit=None, path=ARCHIVE_LAYOUT.manifest_path,
    )
    with pytest.raises(ArchiveResourceLimitExceeded) as error:
        write_budget.account_write(1)
    assert error.value.limit is ArchiveResourceLimit.EXPANDED_ARCHIVE_BYTES
    write_budget.end_entry()


def test_archive_writer_refuses_entry_before_open_when_count_budget_is_exhausted(
    tmp_path,
):
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=32,
        non_analysis_storage_limit_bytes=32,
        max_single_analysis_payload_bytes=4,
        manifest_working_set_bytes=4096,
        manifest_expansion_factor=4,
        zip_directory_working_set_bytes=4096,
        zip_info_bytes_per_entry=4096,
        manifest_fixed_metadata_bytes=0,
        manifest_entry_reservation_bytes=128,
    )
    write_budget = ArchiveWriteBudget(budget)
    path = tmp_path / "entry-budget.zip"

    with ZipFile(path, "w") as archive:
        write_bytes(
            archive, "cards", ARCHIVE_LAYOUT.index_path("cards"), b"",
            write_budget=write_budget,
        )
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            write_bytes(
                archive, "cards", ARCHIVE_LAYOUT.metadata_path("cards"), b"x",
                write_budget=write_budget,
            )
        assert error.value.limit is ArchiveResourceLimit.ZIP_ENTRY_COUNT

    with ZipFile(path) as archive:
        assert archive.namelist() == [ARCHIVE_LAYOUT.index_path("cards")]


def test_archive_writer_applies_single_analysis_payload_limit_before_open(tmp_path):
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=32,
        non_analysis_storage_limit_bytes=32,
        max_single_analysis_payload_bytes=4,
        manifest_working_set_bytes=4096,
        manifest_expansion_factor=4,
        zip_directory_working_set_bytes=8192,
        zip_info_bytes_per_entry=4096,
        manifest_fixed_metadata_bytes=0,
        manifest_entry_reservation_bytes=128,
    )
    write_budget = ArchiveWriteBudget(budget)
    path = tmp_path / "oversized-analysis.zip"
    payload_path = ARCHIVE_LAYOUT.analysis_payload_path(
        UUID("00000000-0000-0000-0000-000000000001")
    )

    with ZipFile(path, "w") as archive:
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            write_bytes(
                archive, "analysis", payload_path, b"x" * 5,
                write_budget=write_budget,
            )
        assert error.value.limit is ArchiveResourceLimit.ANALYSIS_PAYLOAD_BYTES
        assert error.value.allowed == 4
        assert error.value.actual == 5

    with ZipFile(path) as archive:
        assert archive.namelist() == []


def test_manifest_writer_refuses_oversized_manifest_before_writestr(tmp_path):
    path = tmp_path / "valid-manifest.zip"
    _write_cards_archive(path)
    with ZipFile(path, "r") as source:
        manifest = BackupManifest.model_validate_json(
            source.read(ARCHIVE_LAYOUT.manifest_path)
        )

    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=32,
        non_analysis_storage_limit_bytes=32,
        max_single_analysis_payload_bytes=4,
        manifest_working_set_bytes=1024,
        manifest_expansion_factor=4,
        zip_directory_working_set_bytes=16 * 4096,
        zip_info_bytes_per_entry=4096,
        manifest_fixed_metadata_bytes=0,
        manifest_entry_reservation_bytes=64,
    )
    write_budget = ArchiveWriteBudget(budget)
    destination = tmp_path / "oversized-manifest-output.zip"
    with ZipFile(destination, "w") as archive:
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            write_manifest(archive, manifest, write_budget=write_budget)
        assert error.value.limit is ArchiveResourceLimit.MANIFEST_BYTES
    with ZipFile(destination) as archive:
        assert archive.namelist() == []


def test_verify_archive_enforces_manifest_and_zip_directory_working_sets(tmp_path):
    path = tmp_path / "limited.zip"
    _write_cards_archive(path)
    manifest_limited = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=32,
        non_analysis_storage_limit_bytes=32,
        max_single_analysis_payload_bytes=4,
        manifest_working_set_bytes=1024,
        manifest_expansion_factor=4,
        zip_directory_working_set_bytes=16 * 4096,
        zip_info_bytes_per_entry=4096,
        manifest_fixed_metadata_bytes=0,
        manifest_entry_reservation_bytes=64,
    )
    with ZipFile(path) as archive:
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            verify_archive(archive, budget=manifest_limited)
        assert error.value.limit is ArchiveResourceLimit.MANIFEST_BYTES

    directory_limited = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=32,
        non_analysis_storage_limit_bytes=32,
        max_single_analysis_payload_bytes=4,
        manifest_working_set_bytes=4096,
        manifest_expansion_factor=4,
        zip_directory_working_set_bytes=4096,
        zip_info_bytes_per_entry=4096,
        manifest_fixed_metadata_bytes=0,
        manifest_entry_reservation_bytes=128,
    )
    with ZipFile(path) as archive:
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            verify_archive(archive, budget=directory_limited)
        assert error.value.limit is ArchiveResourceLimit.ZIP_ENTRY_COUNT


def test_archive_entry_path_is_bounded_for_manifest_accounting():
    with pytest.raises(ValidationError, match="string_too_long|UTF-8 bytes"):
        ArchiveEntry(
            unit="cards",
            path="x" * 257,
            sha256=hashlib.sha256(b"").hexdigest(),
            byte_size=0,
            record_count=0,
        )



def _write_analysis_archive(path, payload: bytes) -> str:
    """Write a valid Analysis archive fixture with one binary payload."""
    payload_path = ARCHIVE_LAYOUT.analysis_payload_path(
        UUID("00000000-0000-0000-0000-000000000002")
    )
    index_path = ARCHIVE_LAYOUT.index_path("analysis")
    index_entry = ArchiveEntry(
        unit="analysis",
        path=index_path,
        sha256=hashlib.sha256(b"").hexdigest(),
        byte_size=0,
        record_count=0,
    )
    payload_entry = ArchiveEntry(
        unit="analysis",
        path=payload_path,
        sha256=hashlib.sha256(payload).hexdigest(),
        byte_size=len(payload),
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
            "cards": ExcludedUnit(state="excluded", reason="not-selected"),
            "library": ExcludedUnit(state="excluded", reason="not-selected"),
            "workspace": ExcludedUnit(state="excluded", reason="not-selected"),
            "analysis": IncludedUnit(
                state="included", record_count=0,
                entries=(index_entry, payload_entry),
            ),
        },
    )
    with ZipFile(path, "w") as archive:
        archive.writestr(index_path, b"")
        archive.writestr(payload_path, payload)
        archive.writestr(
            ARCHIVE_LAYOUT.manifest_path,
            manifest.model_dump_json(),
        )
    return payload_path


def test_verify_archive_rejects_oversized_analysis_payload_before_checksum_read(
    tmp_path,
):
    path = tmp_path / "oversized-analysis-archive.zip"
    _write_analysis_archive(path, b"oversized")
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=8 * 1024 * 1024,
        non_analysis_storage_limit_bytes=8 * 1024 * 1024,
        max_single_analysis_payload_bytes=4,
    )

    with ZipFile(path) as archive:
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            verify_archive(archive, budget=budget)
    assert error.value.limit is ArchiveResourceLimit.ANALYSIS_PAYLOAD_BYTES


def test_restore_rejects_oversized_analysis_payload_before_member_access(
    tmp_path, monkeypatch,
):
    payload = b"oversized"
    path = tmp_path / "oversized-analysis-restore.zip"
    payload_path = _write_analysis_archive(path, payload)
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=8 * 1024 * 1024,
        non_analysis_storage_limit_bytes=8 * 1024 * 1024,
        max_single_analysis_payload_bytes=4,
    )
    # read(), streaming reads, and extract() all pass through open(). Guard
    # that common member-access boundary rather than one convenience API.
    original_open = ZipFile.open

    def reject_payload_open(
        self, name, mode="r", pwd=None, *, force_zip64=False,
    ):
        if name == payload_path:
            pytest.fail(
                "restore opened an oversized Analysis member before enforcing "
                "the single-payload resource budget"
            )
        return original_open(
            self, name, mode, pwd, force_zip64=force_zip64,
        )

    monkeypatch.setattr(ZipFile, "open", reject_payload_open)
    monkeypatch.setattr(
        backup_restore_executor.Database,
        "from_uri",
        lambda *args, **kwargs: pytest.fail(
            "restore opened the target database before validating Analysis payload size"
        ),
    )

    with pytest.raises(ArchiveResourceLimitExceeded) as error:
        asyncio.run(backup_restore_executor.restore_archive(
            path,
            "unused-user",
            ["analysis"],
            allow_unverified_code=True,
            repository_root=Path(__file__).resolve().parents[3],
            resource_budget=budget,
        ))

    assert error.value.limit is ArchiveResourceLimit.ANALYSIS_PAYLOAD_BYTES
    assert error.value.allowed == 4
    assert error.value.actual == len(payload)


def test_archive_writer_enforces_analysis_and_non_analysis_budgets_separately(
    tmp_path,
):
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=4,
        non_analysis_storage_limit_bytes=4,
        max_single_analysis_payload_bytes=8,
    )
    write_budget = ArchiveWriteBudget(budget)
    path = tmp_path / "component-budgets.zip"
    payload_path = ARCHIVE_LAYOUT.analysis_payload_path(
        UUID("00000000-0000-0000-0000-000000000003")
    )

    with ZipFile(path, "w") as archive:
        write_bytes(
            archive, "analysis", ARCHIVE_LAYOUT.index_path("analysis"), b"aaaa",
            write_budget=write_budget,
        )
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            write_bytes(
                archive, "analysis", payload_path, b"x" * 5,
                write_budget=write_budget,
            )
        assert error.value.limit is ArchiveResourceLimit.ANALYSIS_STORAGE_BYTES

        write_bytes(
            archive, "cards", ARCHIVE_LAYOUT.index_path("cards"), b"bbbb",
            write_budget=write_budget,
        )
        with pytest.raises(ArchiveResourceLimitExceeded) as error:
            write_bytes(
                archive, "library", ARCHIVE_LAYOUT.index_path("library"), b"x",
                write_budget=write_budget,
            )
        assert error.value.limit is ArchiveResourceLimit.NON_ANALYSIS_STORAGE_BYTES


def _write_zip_end_record(
    path, *, entry_count: int, central_directory_bytes: int,
) -> None:
    path.write_bytes(
        struct.pack(
            "<4s4H2LH",
            bytes.fromhex("504b0506"),
            0, 0, entry_count, entry_count,
            central_directory_bytes, 0, 0,
        )
    )


def test_zip_directory_preflight_rejects_entry_count_before_zipfile_open(tmp_path):
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=8,
        non_analysis_storage_limit_bytes=8,
        max_single_analysis_payload_bytes=4,
    )
    path = tmp_path / "too-many-entries.zip"
    _write_zip_end_record(
        path, entry_count=budget.max_zip_entries + 1,
        central_directory_bytes=0,
    )

    with pytest.raises(ArchiveResourceLimitExceeded) as error:
        preflight_archive_directory(path, budget=budget)
    assert error.value.limit is ArchiveResourceLimit.ZIP_ENTRY_COUNT


def test_zip_directory_preflight_rejects_excess_central_directory_bytes(tmp_path):
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=8,
        non_analysis_storage_limit_bytes=8,
        max_single_analysis_payload_bytes=4,
    )
    path = tmp_path / "large-central-directory.zip"
    _write_zip_end_record(
        path, entry_count=1,
        central_directory_bytes=budget.max_zip_directory_bytes + 1,
    )

    with pytest.raises(ArchiveResourceLimitExceeded) as error:
        preflight_archive_directory(path, budget=budget)
    assert error.value.limit is ArchiveResourceLimit.ZIP_CENTRAL_DIRECTORY_BYTES


def test_zip_directory_preflight_accepts_a_normal_archive(tmp_path):
    path = tmp_path / "normal.zip"
    _write_cards_archive(path)

    preflight_archive_directory(path, budget=TEST_RESOURCE_BUDGET)
