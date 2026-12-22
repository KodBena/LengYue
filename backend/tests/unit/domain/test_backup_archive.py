"""backend/tests/unit/domain/test_backup_archive.py

Pure validation tests for the versioned study-backup contract.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from pydantic import TypeAdapter, ValidationError

from domain.backup_archive import (
    AnalysisBundleSnapshot,
    ArchiveEntry,
    BackupManifest,
    BranchBuildIdentity,
    BranchSource,
    CardSourceSnapshot,
    DetachedRootSource,
    ExcludedUnit,
    IncludedUnit,
    LibraryRootSource,
    PositionSnapshot,
    WorkspaceUnitMetadata,
)

pytestmark = pytest.mark.unit


_SOURCE_ADAPTER = TypeAdapter(CardSourceSnapshot)


def test_card_source_is_a_closed_three_way_discriminated_union():
    parent_id = uuid4()
    game_id = uuid4()

    branch = _SOURCE_ADAPTER.validate_python({
        "kind": "branch",
        "parent_public_id": str(parent_id),
        "is_primary_source": False,
        "created_at": None,
    })
    library_root = _SOURCE_ADAPTER.validate_python({
        "kind": "library_root",
        "client_game_id": str(game_id),
        "is_primary_source": True,
        "created_at": None,
    })
    detached_root = _SOURCE_ADAPTER.validate_python({
        "kind": "detached_root",
        "is_primary_source": True,
        "created_at": None,
    })

    assert isinstance(branch, BranchSource)
    assert branch.parent_public_id == parent_id
    assert isinstance(library_root, LibraryRootSource)
    assert library_root.client_game_id == game_id
    assert isinstance(detached_root, DetachedRootSource)


def test_card_source_rejects_an_unknown_state():
    with pytest.raises(ValidationError):
        _SOURCE_ADAPTER.validate_python({
            "kind": "unresolved",
            "is_primary_source": False,
            "created_at": None,
        })


def test_position_snapshot_requires_content_to_match_its_digest():
    canonical = "(;FF[4]C[canonical])"
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    snapshot = PositionSnapshot(
        content_hash=digest,
        canonical_content=canonical,
    )

    assert snapshot.content_hash == digest
    with pytest.raises(ValidationError, match="does not match"):
        PositionSnapshot(
            content_hash="0" * 64,
            canonical_content=canonical,
        )


def test_analysis_payload_path_is_derived_from_stable_board_identity():
    board_id = uuid4()
    valid = {
        "board_id": board_id,
        "scheme": "json+gzip",
        "payload_path": f"units/analysis/{board_id}.bin",
        "record_count": 1,
        "byte_size": 5,
        "format_descriptor": None,
        "uncompressed_byte_size": None,
        "updated_at": datetime.now(timezone.utc),
    }

    assert AnalysisBundleSnapshot(**valid).payload_path == valid["payload_path"]
    with pytest.raises(ValidationError, match="payload path"):
        AnalysisBundleSnapshot(**{**valid, "payload_path": "units/analysis/other.bin"})


def _entry(unit: str, path: str, count: int | None = None) -> ArchiveEntry:
    return ArchiveEntry(
        unit=unit,
        path=path,
        sha256=hashlib.sha256(b"").hexdigest(),
        byte_size=0,
        record_count=count,
    )


def _manifest(units: dict) -> dict:
    return {
        "archive_format": "lengyue.study-backup",
        "archive_version": 1,
        "created_at": datetime.now(timezone.utc),
        "source_code": {
            "kind": "branch",
            "branch": "test",
            "commit": "a" * 40,
            "dirty": False,
        },
        "backend_schema": {
            "kind": "alembic",
            "revision": "0006_detached_card_roots",
        },
        "workspace_code_schema_version": None,
        "workspace_schema_versions": {},
        "units": units,
    }


def test_manifest_requires_explicit_state_for_every_unit():
    units = {
        "cards": IncludedUnit(
            state="included",
            record_count=0,
            entries=(
                _entry("cards", "units/cards.jsonl", 0),
                _entry("cards", "units/cards-metadata.json", 1),
            ),
        ),
        "library": ExcludedUnit(state="excluded", reason="not-selected"),
        "workspace": ExcludedUnit(state="excluded", reason="not-selected"),
        # Analysis is intentionally omitted: absence is not an implicit
        # declaration that the unit was excluded.
    }
    with pytest.raises(ValidationError, match="missing"):
        BackupManifest.model_validate(_manifest(units))


def test_manifest_rejects_entry_assigned_to_the_wrong_unit():
    units = {
        "cards": IncludedUnit(
            state="included",
            record_count=0,
            entries=(
                _entry("library", "units/cards.jsonl", 0),
                _entry("cards", "units/cards-metadata.json", 1),
            ),
        ),
        "library": ExcludedUnit(state="excluded", reason="not-selected"),
        "workspace": ExcludedUnit(state="excluded", reason="not-selected"),
        "analysis": ExcludedUnit(state="excluded", reason="not-selected"),
    }
    with pytest.raises(ValidationError, match="belongs to"):
        BackupManifest.model_validate(_manifest(units))


def test_build_identity_requires_a_full_git_object_id():
    with pytest.raises(ValidationError):
        BranchBuildIdentity(
            kind="branch", branch="main", commit="short", dirty=False,
        )



def test_workspace_metadata_rejects_duplicate_card_public_ids():
    public_id = uuid4()
    with pytest.raises(ValidationError, match="duplicate"):
        WorkspaceUnitMetadata(card_public_ids=(public_id, public_id))
