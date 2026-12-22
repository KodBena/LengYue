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
    StaleWorkspaceCardReferenceError,
    WorkspaceUnitMetadata,
    archive_workspace_card_ids,
    remap_workspace_card_ids,
    restore_workspace_card_ids,
    workspace_card_id_references,
    workspace_card_public_id_references,
)
from repositories.workspace_document_contract_repository import active_workspace_document_key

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



def test_workspace_card_ids_rebind_through_public_identity_without_mutating_source():
    first_public_id = uuid4()
    second_public_id = uuid4()
    workspace = {
        "boards": [
            {"id": "board-1", "sourceCardId": 17},
            {"id": "board-2", "sourceCardId": None},
        ],
        "session": {
            "reviews": {
                "board-1": {
                    "queue": [17, 29],
                    "grindReviewedCardIds": [29],
                    "grindPendingCardIds": [17],
                },
            },
        },
        "sessionOnlyOpaqueValue": "preserved",
    }

    assert workspace_card_id_references(workspace) == (17, 17, 29, 29, 17)
    remapped = remap_workspace_card_ids(
        workspace,
        {17: first_public_id, 29: second_public_id},
        {first_public_id: 501, second_public_id: 902},
    )

    assert remapped["boards"][0]["sourceCardId"] == 501
    assert remapped["boards"][1]["sourceCardId"] is None
    review = remapped["session"]["reviews"]["board-1"]
    assert review["queue"] == [501, 902]
    assert review["grindReviewedCardIds"] == [902]
    assert review["grindPendingCardIds"] == [501]
    assert remapped["sessionOnlyOpaqueValue"] == "preserved"
    assert workspace["boards"][0]["sourceCardId"] == 17
    assert workspace["session"]["reviews"]["board-1"]["queue"] == [17, 29]


def test_workspace_card_id_rebind_refuses_missing_source_or_target_identity():
    public_id = uuid4()
    workspace = {
        "boards": [{"sourceCardId": 17}],
        "session": {"reviews": {}},
    }

    with pytest.raises(ValueError, match="no archived identity"):
        remap_workspace_card_ids(workspace, {}, {public_id: 501})

    with pytest.raises(ValueError, match="absent from the target tenant"):
        remap_workspace_card_ids(workspace, {17: public_id}, {})


def test_workspace_card_id_reference_scanner_rejects_malformed_numeric_ids():
    with pytest.raises(ValueError, match="positive integer"):
        workspace_card_id_references({
            "boards": [{"sourceCardId": True}],
            "session": {"reviews": {}},
        })



def test_workspace_archive_uses_stable_public_ids_and_restores_target_card_ids():
    first_public_id = uuid4()
    second_public_id = uuid4()
    workspace = {
        "boards": [
            {"id": "board-1", "sourceCardId": 17},
            {"id": "board-2", "sourceCardId": None},
        ],
        "session": {
            "reviews": {
                "board-1": {
                    "queue": [17, 29],
                    "grindReviewedCardIds": [29],
                    "grindPendingCardIds": [17],
                },
            },
        },
    }

    archived, referenced_ids = archive_workspace_card_ids(
        workspace,
        {17: first_public_id, 29: second_public_id},
        workspace_document_key=active_workspace_document_key(),
    )
    metadata = WorkspaceUnitMetadata(card_public_ids=referenced_ids)

    assert archived["boards"][0]["sourceCardId"] == str(first_public_id)
    assert archived["session"]["reviews"]["board-1"]["queue"] == [
        str(first_public_id), str(second_public_id),
    ]
    assert set(workspace_card_public_id_references(archived)) == set(
        metadata.card_public_ids
    )
    assert workspace["boards"][0]["sourceCardId"] == 17

    restored = restore_workspace_card_ids(
        archived, {first_public_id: 501, second_public_id: 902},
    )
    assert restored["boards"][0]["sourceCardId"] == 501
    assert restored["boards"][1]["sourceCardId"] is None
    review = restored["session"]["reviews"]["board-1"]
    assert review["queue"] == [501, 902]
    assert review["grindReviewedCardIds"] == [902]
    assert review["grindPendingCardIds"] == [501]


def test_workspace_archive_refuses_stale_card_ids_with_repair_guidance():
    with pytest.raises(StaleWorkspaceCardReferenceError) as raised:
        archive_workspace_card_ids(
            {
                "boards": [{"sourceCardId": 99}],
                "session": {"reviews": {}},
            },
            {},
            workspace_document_key=active_workspace_document_key(),
        )

    error = raised.value
    assert error.card_id == 99
    assert error.location == "boards[0].sourceCardId"
    assert active_workspace_document_key() in str(error)
    assert "remove this reference if the Card was deleted intentionally" in str(error)
    assert "restore/create the intended Card in this tenant" in str(error)
    assert "session.reviews[*].queue" in str(error)
    assert "export --unit cards --unit library --unit analysis" in str(error)
    assert "refusing to write an incomplete backup" in str(error)


def test_workspace_restore_refuses_stable_ids_missing_from_target():
    with pytest.raises(ValueError, match="absent from the target tenant"):
        restore_workspace_card_ids(
            {
                "boards": [{"sourceCardId": str(uuid4())}],
                "session": {"reviews": {}},
            },
            {},
        )


def test_workspace_metadata_rejects_duplicate_card_public_ids():
    public_id = uuid4()
    with pytest.raises(ValidationError, match="duplicate"):
        WorkspaceUnitMetadata(card_public_ids=(public_id, public_id))
