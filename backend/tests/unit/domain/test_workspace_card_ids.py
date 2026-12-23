"""backend/tests/unit/domain/test_workspace_card_ids.py

One-table Workspace CardId path traversal and transformation tests.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from typing import cast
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
from domain.workspace_document_contract import (
    RuntimeWorkspaceDocument,
    decode_archived_workspace_document,
    decode_runtime_workspace_document,
    workspace_document_to_json_object,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)

pytestmark = pytest.mark.unit

_CONTRACT = load_workspace_document_contract()


def _workspace_data() -> dict[str, object]:
    return {
        "extraTop": "keep-me",
        "schemaVersion": 86,
        "boards": [
            {
                "id": "board-1",
                "sourceCardId": 17,
                "extraBoard": {"preserved": True},
            },
            {"id": "board-2"},
        ],
        "session": {
            "extraSession": "keep-me",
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
                        "extraFailure": "keep-me",
                    },
                    "extraReview": "keep-me",
                },
            },
        },
    }


def _boards_data(data: dict[str, object]) -> list[dict[str, object]]:
    return cast(list[dict[str, object]], data["boards"])


def _review_data(data: dict[str, object]) -> dict[str, object]:
    session = cast(dict[str, object], data["session"])
    reviews = cast(dict[str, object], session["reviews"])
    return cast(dict[str, object], reviews["board-1"])


def _workspace() -> RuntimeWorkspaceDocument:
    return decode_runtime_workspace_document(_workspace_data())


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
    assert archived.boards[0].sourceCardId == first_public_id
    archived_review = archived.session.reviews["board-1"]
    assert archived_review.queue == [first_public_id, second_public_id]
    assert archived_review.grindReviewedCardIds == [second_public_id]
    assert archived_review.grindPendingCardIds == [first_public_id]
    assert archived_review.loadFailure is not None
    assert archived_review.loadFailure.cardId == second_public_id
    assert set(workspace_card_public_id_references(
        archived, contract=_CONTRACT,
    )) == set(referenced_ids)

    remapped = remap_workspace_card_ids(
        workspace,
        source_id_to_public_id,
        target_public_id_to_id,
        contract=_CONTRACT,
    )
    remapped_review = remapped.session.reviews["board-1"]
    assert remapped.boards[0].sourceCardId == 501
    assert remapped_review.queue == [501, 902]
    assert remapped_review.grindReviewedCardIds == [902]
    assert remapped_review.grindPendingCardIds == [501]
    assert remapped_review.loadFailure is not None
    assert remapped_review.loadFailure.cardId == 902

    restored = restore_workspace_card_ids(
        archived,
        target_public_id_to_id,
        contract=_CONTRACT,
    )
    restored_review = restored.session.reviews["board-1"]
    assert restored.boards[0].sourceCardId == 501
    assert restored_review.queue == [501, 902]
    assert restored_review.grindReviewedCardIds == [902]
    assert restored_review.grindPendingCardIds == [501]
    assert restored_review.loadFailure is not None
    assert restored_review.loadFailure.cardId == 902

    expected = _workspace_data()
    _boards_data(expected)[0]["sourceCardId"] = 501
    expected_review = _review_data(expected)
    expected_review["queue"] = [501, 902]
    expected_review["grindReviewedCardIds"] = [902]
    expected_review["grindPendingCardIds"] = [501]
    cast(dict[str, object], expected_review["loadFailure"])["cardId"] = 902
    assert workspace_document_to_json_object(restored) == expected
    assert workspace_document_to_json_object(workspace) == _workspace_data()


def test_open_fields_survive_validation_and_transformation():
    workspace = _workspace()
    archived, _ = archive_workspace_card_ids(
        workspace,
        {17: uuid4(), 29: uuid4()},
        contract=_CONTRACT,
    )
    archived_json = workspace_document_to_json_object(archived)

    assert archived_json["extraTop"] == "keep-me"
    assert archived_json["schemaVersion"] == 86
    boards = cast(list[dict[str, object]], archived_json["boards"])
    assert boards[0]["extraBoard"] == {"preserved": True}
    session = cast(dict[str, object], archived_json["session"])
    assert session["extraSession"] == "keep-me"
    reviews = cast(dict[str, object], session["reviews"])
    review = cast(dict[str, object], reviews["board-1"])
    assert review["extraReview"] == "keep-me"
    failure = cast(dict[str, object], review["loadFailure"])
    assert failure["extraFailure"] == "keep-me"


def test_optional_card_id_and_nullable_failure_have_distinct_semantics():
    data = _workspace_data()
    _boards_data(data)[0].pop("sourceCardId")
    _review_data(data)["loadFailure"] = None
    workspace = decode_runtime_workspace_document(data)

    assert workspace_card_id_references(
        workspace, contract=_CONTRACT,
    ) == (17, 29, 29, 17)
    assert workspace_document_to_json_object(workspace) == data

    _boards_data(data)[0]["sourceCardId"] = None
    with pytest.raises(ValueError, match="sourceCardId"):
        decode_runtime_workspace_document(data)


def test_required_review_fields_and_map_values_fail_closed():
    missing_load_failure = _workspace_data()
    del _review_data(missing_load_failure)["loadFailure"]
    with pytest.raises(ValueError, match="loadFailure"):
        decode_runtime_workspace_document(missing_load_failure)

    null_review_row = _workspace_data()
    session = cast(dict[str, object], null_review_row["session"])
    reviews = cast(dict[str, object], session["reviews"])
    reviews["board-1"] = None
    with pytest.raises(ValueError):
        decode_runtime_workspace_document(null_review_row)


def test_malformed_card_ids_are_refused_including_boolean_values():
    malformed = _workspace_data()
    _boards_data(malformed)[0]["sourceCardId"] = True

    with pytest.raises(ValueError, match="integer"):
        decode_runtime_workspace_document(malformed)


def test_runtime_and_archived_card_id_states_are_distinct():
    workspace = _workspace()
    archived, _ = archive_workspace_card_ids(
        workspace,
        {17: uuid4(), 29: uuid4()},
        contract=_CONTRACT,
    )

    with pytest.raises(ValueError):
        decode_runtime_workspace_document(workspace_document_to_json_object(archived))
    with pytest.raises(ValueError):
        decode_archived_workspace_document(_workspace_data())


def test_missing_identity_is_refused_with_the_declared_paths():
    data = _workspace_data()
    failure = cast(dict[str, object], _review_data(data)["loadFailure"])
    failure["cardId"] = 777
    workspace = decode_runtime_workspace_document(data)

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
