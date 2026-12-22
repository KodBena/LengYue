"""backend/tests/unit/domain/test_workspace_card_ids.py

One-table Workspace CardId path traversal and transformation tests.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from typing import Any
from uuid import uuid4

import pytest

from domain.workspace_card_ids import (
    StaleWorkspaceCardReferenceError,
    archive_workspace_card_ids,
    remap_workspace_card_ids,
    restore_workspace_card_ids,
    workspace_card_id_references,
    workspace_card_public_id_references,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)

pytestmark = pytest.mark.unit

_CONTRACT = load_workspace_document_contract()


def _workspace() -> dict[str, Any]:
    return {
        "boards": [
            {"id": "board-1", "sourceCardId": 17},
            {"id": "board-2"},
        ],
        "session": {
            "reviews": {
                "board-1": {
                    "queue": [17, 29],
                    "grindReviewedCardIds": [29],
                    "grindPendingCardIds": [17],
                    "loadFailure": {
                        "kind": "hydration",
                        "index": 1,
                        "cardId": 29,
                        "detail": "temporary fetch failure",
                    },
                },
            },
        },
    }


def test_one_path_table_drives_all_five_card_identity_operations():
    first_public_id = uuid4()
    second_public_id = uuid4()
    workspace = _workspace()
    source_id_to_public_id = {
        17: first_public_id,
        29: second_public_id,
    }
    target_public_id_to_id = {
        first_public_id: 501,
        second_public_id: 902,
    }

    assert workspace_card_id_references(
        workspace, contract=_CONTRACT,
    ) == (17, 17, 29, 29, 17, 29)

    archived, referenced_ids = archive_workspace_card_ids(
        workspace,
        source_id_to_public_id,
        contract=_CONTRACT,
    )
    assert archived["boards"][0]["sourceCardId"] == str(first_public_id)
    archived_review = archived["session"]["reviews"]["board-1"]
    assert archived_review["queue"] == [
        str(first_public_id), str(second_public_id),
    ]
    assert archived_review["grindReviewedCardIds"] == [str(second_public_id)]
    assert archived_review["grindPendingCardIds"] == [str(first_public_id)]
    assert archived_review["loadFailure"]["cardId"] == str(second_public_id)
    assert set(workspace_card_public_id_references(
        archived, contract=_CONTRACT,
    )) == set(referenced_ids)

    remapped = remap_workspace_card_ids(
        workspace,
        source_id_to_public_id,
        target_public_id_to_id,
        contract=_CONTRACT,
    )
    remapped_review = remapped["session"]["reviews"]["board-1"]
    assert remapped["boards"][0]["sourceCardId"] == 501
    assert remapped_review["queue"] == [501, 902]
    assert remapped_review["grindReviewedCardIds"] == [902]
    assert remapped_review["grindPendingCardIds"] == [501]
    assert remapped_review["loadFailure"]["cardId"] == 902

    restored = restore_workspace_card_ids(
        archived,
        target_public_id_to_id,
        contract=_CONTRACT,
    )
    restored_review = restored["session"]["reviews"]["board-1"]
    assert restored["boards"][0]["sourceCardId"] == 501
    assert restored["boards"][1] == {"id": "board-2"}
    assert restored_review["queue"] == [501, 902]
    assert restored_review["grindReviewedCardIds"] == [902]
    assert restored_review["grindPendingCardIds"] == [501]
    assert restored_review["loadFailure"]["cardId"] == 902

    # All transformations are value-preserving for their input.
    assert workspace == _workspace()
    assert (
        archived["session"]["reviews"]["board-1"]["loadFailure"]["cardId"]
        == str(second_public_id)
    )


def test_optional_card_id_and_nullable_failure_have_distinct_semantics():
    workspace = _workspace()
    workspace["boards"][0].pop("sourceCardId")
    workspace["session"]["reviews"]["board-1"]["loadFailure"] = None

    assert workspace_card_id_references(
        workspace, contract=_CONTRACT,
    ) == (17, 29, 29, 17)

    workspace["boards"][0]["sourceCardId"] = None
    with pytest.raises(ValueError, match="sourceCardId must not be null"):
        workspace_card_id_references(workspace, contract=_CONTRACT)


def test_required_review_fields_and_map_values_fail_closed():
    missing_load_failure = _workspace()
    del missing_load_failure["session"]["reviews"]["board-1"]["loadFailure"]
    with pytest.raises(ValueError, match="loadFailure.*required"):
        workspace_card_id_references(
            missing_load_failure, contract=_CONTRACT,
        )

    null_review_row = _workspace()
    null_review_row["session"]["reviews"]["board-1"] = None
    with pytest.raises(ValueError, match="must not be null"):
        workspace_card_id_references(null_review_row, contract=_CONTRACT)


def test_malformed_card_ids_are_refused_including_boolean_values():
    malformed = _workspace()
    malformed["boards"][0]["sourceCardId"] = True

    with pytest.raises(ValueError, match="positive integer"):
        workspace_card_id_references(malformed, contract=_CONTRACT)


def test_missing_identity_is_refused_with_the_declared_paths():
    workspace = _workspace()
    workspace["session"]["reviews"]["board-1"]["loadFailure"]["cardId"] = 777

    with pytest.raises(StaleWorkspaceCardReferenceError) as raised:
        archive_workspace_card_ids(
            workspace,
            {17: uuid4(), 29: uuid4()},
            contract=_CONTRACT,
        )

    error = raised.value
    message = str(error)
    assert error.card_id == 777
    assert error.location == "session.reviews['board-1'].loadFailure.cardId"
    assert "session!.reviews!.*?.loadFailure~.cardId!" in message
    assert "boards![]!.sourceCardId?" in message
    assert "session!.reviews!.*?.queue![]!" in message
    assert "session!.reviews!.*?.grindReviewedCardIds![]!" in message
    assert "session!.reviews!.*?.grindPendingCardIds![]!" in message
    assert "remove this reference if the Card was deleted intentionally" in message
    assert "restore/create the intended Card in this tenant" in message
    assert "export --unit cards --unit library --unit analysis" in message
    assert "refusing to write an incomplete backup" in message


def test_remapping_and_restore_refuse_missing_source_or_target_identity():
    workspace = _workspace()
    public_id = uuid4()

    with pytest.raises(ValueError, match="no archived identity"):
        remap_workspace_card_ids(
            workspace,
            {29: public_id},
            {public_id: 902},
            contract=_CONTRACT,
        )

    archived, _ = archive_workspace_card_ids(
        workspace,
        {17: uuid4(), 29: public_id},
        contract=_CONTRACT,
    )
    with pytest.raises(ValueError, match="absent from the target tenant"):
        restore_workspace_card_ids(
            archived,
            {},
            contract=_CONTRACT,
        )
