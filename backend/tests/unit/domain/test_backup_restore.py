"""tests/unit/domain/test_backup_restore.py
Pure tests for cross-record backup archive validation.

License: Public Domain (The Unlicense)"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timezone
from uuid import UUID, uuid4

import pytest

from domain.backup_archive import (
    AnalysisBundleSnapshot,
    BranchSource,
    CardSnapshot,
    CardsUnitMetadata,
    DetachedRootSource,
    LibrarySnapshot,
    LibraryUnitMetadata,
    WorkspaceDocumentSnapshot,
    WorkspaceUnitMetadata,
)
from domain.backup_restore import (
    LoadedAnalysisUnit,
    LoadedArchiveUnits,
    LoadedCardsUnit,
    LoadedLibraryUnit,
    LoadedWorkspaceUnit,
    ValidatedArchiveUnits,
    ValidatedCardsUnit,
    validate_archive_units,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)

pytestmark = pytest.mark.unit


def _card(
    public_id: UUID,
    ordinal: int,
    *,
    parent_public_id: UUID,
) -> CardSnapshot:
    source = BranchSource(
        kind="branch",
        parent_public_id=parent_public_id,
        is_primary_source=False,
        created_at=None,
    )
    return CardSnapshot(
        public_id=public_id,
        num_moves=5,
        alpha=3.0,
        beta=3.0,
        t=1.0,
        last_reviewed_at=None,
        num_reviews=0,
        suspended=False,
        creation_date=None,
        grading_parameter=None,
        position=None,
        display_ordinal=ordinal,
        source=source,
        tags=(),
    )


def _detached_card(public_id: UUID, ordinal: int = 1) -> CardSnapshot:
    return CardSnapshot(
        public_id=public_id,
        num_moves=5,
        alpha=3.0,
        beta=3.0,
        t=1.0,
        last_reviewed_at=None,
        num_reviews=0,
        suspended=False,
        creation_date=None,
        grading_parameter=None,
        position=None,
        display_ordinal=ordinal,
        source=DetachedRootSource(
            kind="detached_root",
            is_primary_source=True,
            created_at=None,
        ),
        tags=(),
    )


def _library(client_game_id: UUID, ordinal: int = 1) -> LibrarySnapshot:
    return LibrarySnapshot(
        client_game_id=client_game_id,
        position=None,
        player_white=None,
        player_black=None,
        raw_content=None,
        description=None,
        created_at=None,
        date=None,
        result=None,
        ruleset=None,
        board_size=None,
        metadata_extra=None,
        display_ordinal=ordinal,
    )


def _workspace(
    card_ids: tuple[UUID, ...] = (), *, key: str | None = None,
) -> WorkspaceDocumentSnapshot:
    contract = load_workspace_document_contract()
    active_key = key or contract.active_workspace_document_key
    return WorkspaceDocumentSnapshot(
        key=active_key,
        data={
            "boards": [{"sourceCardId": str(card_id)} for card_id in card_ids],
            "session": {"reviews": {}},
        },
        updated_at=None,
    )


def _validate(loaded: LoadedArchiveUnits) -> ValidatedArchiveUnits:
    return validate_archive_units(
        loaded, workspace_contract=load_workspace_document_contract(),
    )


def test_cards_validation_returns_a_capability_for_a_valid_source_graph() -> None:
    parent_id, child_id = uuid4(), uuid4()
    cards_unit = LoadedCardsUnit(
        snapshots=(
            _detached_card(parent_id, 1),
            _card(child_id, 2, parent_public_id=parent_id),
        ),
        metadata=CardsUnitMetadata(next_card_ordinal=2),
    )
    loaded = LoadedArchiveUnits(cards=cards_unit)

    validated = _validate(loaded).require_cards()

    assert validated.public_ids == frozenset({parent_id, child_id})
    constructor: Callable[..., object] = ValidatedCardsUnit
    with pytest.raises(TypeError):
        constructor(
            snapshots=cards_unit.snapshots,
            metadata=cards_unit.metadata,
            public_ids=validated.public_ids,
        )


def test_cards_validation_rejects_a_missing_branch_parent() -> None:
    missing_parent_id = uuid4()
    loaded = LoadedArchiveUnits(
        cards=LoadedCardsUnit(
            snapshots=(_card(uuid4(), 1, parent_public_id=missing_parent_id),),
            metadata=CardsUnitMetadata(next_card_ordinal=1),
        )
    )

    with pytest.raises(ValueError, match="branch parent .* is absent"):
        _validate(loaded)


def test_cards_validation_rejects_a_source_cycle() -> None:
    first_id, second_id = uuid4(), uuid4()
    loaded = LoadedArchiveUnits(
        cards=LoadedCardsUnit(
            snapshots=(
                _card(first_id, 1, parent_public_id=second_id),
                _card(second_id, 2, parent_public_id=first_id),
            ),
            metadata=CardsUnitMetadata(next_card_ordinal=2),
        )
    )

    with pytest.raises(ValueError, match="source cycle"):
        _validate(loaded)


def test_cards_validation_rejects_duplicate_public_ids() -> None:
    public_id = uuid4()
    loaded = LoadedArchiveUnits(
        cards=LoadedCardsUnit(
            snapshots=(
                _detached_card(public_id, 1),
                _detached_card(public_id, 2),
            ),
            metadata=CardsUnitMetadata(next_card_ordinal=2),
        )
    )

    with pytest.raises(ValueError, match="duplicate public_id"):
        _validate(loaded)



def test_cards_validation_rejects_duplicate_display_ordinals() -> None:
    loaded = LoadedArchiveUnits(
        cards=LoadedCardsUnit(
            snapshots=(
                _detached_card(uuid4(), 1),
                _detached_card(uuid4(), 1),
            ),
            metadata=CardsUnitMetadata(next_card_ordinal=1),
        )
    )

    with pytest.raises(ValueError, match="duplicate display ordinals"):
        _validate(loaded)


def test_cards_validation_rejects_a_counter_below_the_highest_ordinal() -> None:
    loaded = LoadedArchiveUnits(
        cards=LoadedCardsUnit(
            snapshots=(_detached_card(uuid4(), 2),),
            metadata=CardsUnitMetadata(next_card_ordinal=1),
        )
    )

    with pytest.raises(ValueError, match="counter is lower"):
        _validate(loaded)


def test_library_validation_rejects_duplicate_stable_game_identities() -> None:
    client_game_id = uuid4()
    loaded = LoadedArchiveUnits(
        library=LoadedLibraryUnit(
            snapshots=(
                _library(client_game_id, 1),
                _library(client_game_id, 2),
            ),
            metadata=LibraryUnitMetadata(next_game_ordinal=2),
        )
    )

    with pytest.raises(ValueError, match="duplicate client_game_id"):
        _validate(loaded)



def test_library_validation_rejects_duplicate_display_ordinals() -> None:
    loaded = LoadedArchiveUnits(
        library=LoadedLibraryUnit(
            snapshots=(
                _library(uuid4(), 1),
                _library(uuid4(), 1),
            ),
            metadata=LibraryUnitMetadata(next_game_ordinal=1),
        )
    )

    with pytest.raises(ValueError, match="duplicate display ordinals"):
        _validate(loaded)


def test_library_validation_rejects_a_counter_below_the_highest_ordinal() -> None:
    loaded = LoadedArchiveUnits(
        library=LoadedLibraryUnit(
            snapshots=(_library(uuid4(), 3),),
            metadata=LibraryUnitMetadata(next_game_ordinal=2),
        )
    )

    with pytest.raises(ValueError, match="counter is lower"):
        _validate(loaded)


def test_workspace_validation_requires_metadata_to_match_document_references() -> None:
    document_card_id = uuid4()
    metadata_card_id = uuid4()
    loaded = LoadedArchiveUnits(
        workspace=LoadedWorkspaceUnit(
            snapshots=(_workspace((document_card_id,)),),
            metadata=WorkspaceUnitMetadata(card_public_ids=(metadata_card_id,)),
        )
    )

    with pytest.raises(ValueError, match="Workspace metadata and active document"):
        _validate(loaded)


def test_workspace_validation_rejects_duplicate_document_keys() -> None:
    key = "user_workspace_settings"
    loaded = LoadedArchiveUnits(
        workspace=LoadedWorkspaceUnit(
            snapshots=(
                _workspace(key=key),
                _workspace(key=key),
            ),
            metadata=WorkspaceUnitMetadata(card_public_ids=()),
        )
    )

    with pytest.raises(ValueError, match="duplicate document keys"):
        _validate(loaded)



def test_validated_workspace_snapshots_are_isolated_from_nested_mutation() -> None:
    card_id = uuid4()
    workspace_unit = LoadedWorkspaceUnit(
        snapshots=(_workspace((card_id,)),),
        metadata=WorkspaceUnitMetadata(card_public_ids=(card_id,)),
    )
    loaded = LoadedArchiveUnits(workspace=workspace_unit)

    validated = _validate(loaded).require_workspace()
    returned_snapshot = validated.snapshots[0]
    returned_snapshot.data["boards"].clear()
    workspace_unit.snapshots[0].data["boards"].clear()

    assert validated.snapshots[0].data["boards"] == [
        {"sourceCardId": str(card_id)}
    ]
    assert validated.card_public_ids == frozenset({card_id})


def test_workspace_refs_must_exist_in_included_cards_unit() -> None:
    referenced_card_id = uuid4()
    unrelated_card_id = uuid4()
    loaded = LoadedArchiveUnits(
        cards=LoadedCardsUnit(
            snapshots=(_detached_card(unrelated_card_id),),
            metadata=CardsUnitMetadata(next_card_ordinal=1),
        ),
        workspace=LoadedWorkspaceUnit(
            snapshots=(_workspace((referenced_card_id,)),),
            metadata=WorkspaceUnitMetadata(card_public_ids=(referenced_card_id,)),
        ),
    )

    with pytest.raises(ValueError, match="absent from the included Cards unit"):
        _validate(loaded)


def test_analysis_validation_rejects_duplicate_board_identities() -> None:
    board_id = uuid4()
    timestamp = datetime.now(timezone.utc)
    snapshot = AnalysisBundleSnapshot(
        board_id=board_id,
        scheme="json+gzip",
        payload_path=f"units/analysis/{board_id}.bin",
        record_count=1,
        byte_size=5,
        format_descriptor=None,
        uncompressed_byte_size=None,
        updated_at=timestamp,
    )
    loaded = LoadedArchiveUnits(
        analysis=LoadedAnalysisUnit(snapshots=(snapshot, snapshot)),
    )

    with pytest.raises(ValueError, match="duplicate board IDs or payload paths"):
        _validate(loaded)



def test_loaded_archive_rejects_an_empty_unit_selection() -> None:
    with pytest.raises(ValueError, match="at least one unit"):
        LoadedArchiveUnits()


def test_validator_preserves_independent_unit_omission() -> None:
    loaded = LoadedArchiveUnits(
        cards=LoadedCardsUnit(
            snapshots=(_detached_card(uuid4()),),
            metadata=CardsUnitMetadata(next_card_ordinal=1),
        )
    )

    validated = _validate(loaded)

    assert validated.included_units == frozenset({"cards"})
    with pytest.raises(ValueError, match="does not include Library"):
        validated.require_library()

    constructor: Callable[..., object] = ValidatedArchiveUnits
    with pytest.raises(TypeError):
        constructor(cards=validated.require_cards())
