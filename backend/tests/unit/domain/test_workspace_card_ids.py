"""backend/tests/unit/domain/test_workspace_card_ids.py

One-table Workspace CardId path traversal and transformation tests.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from typing import cast

from pydantic import BaseModel
from uuid import uuid4

import pytest

from domain.workspace_card_ids import (
    _compiled_path_plan,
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
                "clientGameId": "client-board-1",
                "sourceFileName": "board-1.sgf",
                "maxVisitsTarget": 100,
                "extraBoard": {"preserved": True},
            },
            {"id": "board-2"},
        ],
        "session": {
            "id": "session-1",
            "profileId": "profile-1",
            "ui": {"activeTab": "board"},
            "extraSession": "keep-me",
            "reviews": {
                "board-1": {
                    "queue": [17, 29],
                    "status": "IDLE",
                    "currentIndex": 1,
                    "reviewAttemptId": 7,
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

    for document in (workspace, archived):
        serialized = workspace_document_to_json_object(document)
        assert serialized["extraTop"] == "keep-me"
        assert serialized["schemaVersion"] == 86

        board = cast(list[dict[str, object]], serialized["boards"])[0]
        assert board["id"] == "board-1"
        assert board["clientGameId"] == "client-board-1"
        assert board["sourceFileName"] == "board-1.sgf"
        assert board["maxVisitsTarget"] == 100
        assert board["extraBoard"] == {"preserved": True}

        session = cast(dict[str, object], serialized["session"])
        assert session["id"] == "session-1"
        assert session["profileId"] == "profile-1"
        assert session["ui"] == {"activeTab": "board"}
        assert session["extraSession"] == "keep-me"

        reviews = cast(dict[str, object], session["reviews"])
        review = cast(dict[str, object], reviews["board-1"])
        assert review["status"] == "IDLE"
        assert review["currentIndex"] == 1
        assert review["reviewAttemptId"] == 7
        assert review["extraReview"] == "keep-me"

        failure = cast(dict[str, object], review["loadFailure"])
        assert failure["kind"] == "hydration"
        assert failure["index"] == 1
        assert failure["detail"] == "temporary fetch failure"
        assert failure["extraFailure"] == "keep-me"


def test_archived_decoder_round_trips_known_and_extension_fields():
    archived, _ = archive_workspace_card_ids(
        _workspace(),
        {17: uuid4(), 29: uuid4()},
        contract=_CONTRACT,
    )
    payload = workspace_document_to_json_object(archived)

    decoded = decode_archived_workspace_document(payload)

    assert workspace_document_to_json_object(decoded) == payload


@pytest.mark.parametrize("location", ["extension", "number", "json"])
def test_non_finite_numbers_are_rejected(location):
    data = _workspace_data()
    if location == "extension":
        data["extraTop"] = float("nan")
    elif location == "number":
        _boards_data(data)[0]["maxVisitsTarget"] = float("inf")
    else:
        _review_data(data)["persistence"] = float("-inf")

    with pytest.raises(ValueError):
        decode_runtime_workspace_document(data)


@pytest.mark.parametrize("location", ["top", "board", "session", "review", "failure"])
def test_non_json_extension_values_are_rejected(location):
    data = _workspace_data()
    if location == "top":
        data["extraTop"] = {"invalid": object()}
    elif location == "board":
        _boards_data(data)[0]["extraBoard"] = {"invalid": object()}
    elif location == "session":
        cast(dict[str, object], data["session"])["extraSession"] = {"invalid": object()}
    elif location == "review":
        _review_data(data)["extraReview"] = {"invalid": object()}
    else:
        cast(dict[str, object], _review_data(data)["loadFailure"])["extraFailure"] = {
            "invalid": object(),
        }

    with pytest.raises(ValueError):
        decode_runtime_workspace_document(data)


def test_legacy_partial_load_failure_remains_accepted():
    data = _workspace_data()
    failure = cast(dict[str, object], _review_data(data)["loadFailure"])
    for name in ("kind", "index", "detail", "extraFailure"):
        failure.pop(name)

    document = decode_runtime_workspace_document(data)

    assert document.session.reviews["board-1"].loadFailure is not None
    assert document.session.reviews["board-1"].loadFailure.cardId == 29
    assert workspace_document_to_json_object(document) == data


@pytest.mark.parametrize("location", ["board", "session", "review", "failure"])
def test_known_structural_fields_reject_wrong_types(location):
    data = _workspace_data()
    if location == "board":
        _boards_data(data)[0]["clientGameId"] = 17
    elif location == "session":
        cast(dict[str, object], data["session"])["id"] = 17
    elif location == "review":
        _review_data(data)["status"] = 17
    else:
        cast(dict[str, object], _review_data(data)["loadFailure"])["detail"] = 17

    with pytest.raises(ValueError):
        decode_runtime_workspace_document(data)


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


def test_transformations_walk_typed_models_without_json_projection(monkeypatch):
    workspace = _workspace()
    first_public_id = uuid4()
    second_public_id = uuid4()

    def forbid_model_dump(*args, **kwargs):
        raise AssertionError("CardId traversal must not serialize typed models")

    monkeypatch.setattr(BaseModel, "model_dump", forbid_model_dump)

    assert workspace_card_id_references(
        workspace, contract=_CONTRACT,
    ) == (17, 17, 29, 29, 17, 29)

    remapped = remap_workspace_card_ids(
        workspace,
        {17: first_public_id, 29: second_public_id},
        {first_public_id: 117, second_public_id: 129},
        contract=_CONTRACT,
    )
    assert remapped.boards[0].sourceCardId == 117
    assert remapped.session.reviews["board-1"].queue == [117, 129]

    archived, referenced = archive_workspace_card_ids(
        workspace,
        {17: first_public_id, 29: second_public_id},
        contract=_CONTRACT,
    )
    assert archived.boards[0].sourceCardId == first_public_id
    # Board 2 omits sourceCardId; it must still be reconstructed with the
    # archived generic parameter rather than retaining a runtime model class.
    assert type(archived.boards[0]) is type(archived.boards[1])
    assert archived.session.reviews["board-1"].queue == [
        first_public_id, second_public_id,
    ]
    assert set(workspace_card_public_id_references(
        archived, contract=_CONTRACT,
    )) == set(referenced)

    restored = restore_workspace_card_ids(
        archived,
        {first_public_id: 501, second_public_id: 902},
        contract=_CONTRACT,
    )
    assert restored.boards[0].sourceCardId == 501
    assert type(restored.boards[0]) is type(restored.boards[1])
    assert restored.session.reviews["board-1"].queue == [501, 902]


def test_typed_reconstruction_keeps_source_and_result_deeply_independent():
    workspace = _workspace()
    workspace.__pydantic_extra__["extraTop"] = {
        "nested": [{"values": [1, 2, 3]}],
    }
    workspace.__pydantic_extra__["optional_non_null_fields"] = {
        "extension": ["preserved"],
    }
    workspace.boards[0].__pydantic_extra__["extraBoard"] = {
        "nested": [{"values": [4, 5, 6]}],
    }

    archived, _ = archive_workspace_card_ids(
        workspace,
        {17: uuid4(), 29: uuid4()},
        contract=_CONTRACT,
    )

    archived_top = archived.__pydantic_extra__["extraTop"]
    archived_top["nested"][0]["values"].append(7)
    assert archived.__pydantic_extra__["optional_non_null_fields"] == {
        "extension": ["preserved"],
    }
    assert archived.optional_non_null_fields == type(archived).optional_non_null_fields
    archived_board = archived.boards[0].__pydantic_extra__["extraBoard"]
    archived_board["nested"][0]["values"].append(8)

    assert workspace.__pydantic_extra__["extraTop"]["nested"][0]["values"] == [1, 2, 3]
    assert workspace.boards[0].__pydantic_extra__["extraBoard"]["nested"][0]["values"] == [
        4, 5, 6,
    ]


def test_compiled_path_plan_rejects_a_path_that_extends_a_card_id_leaf():
    with pytest.raises(ValueError, match="continues beyond a declared CardId leaf"):
        _compiled_path_plan((
            "boards![]!.sourceCardId?",
            "boards![]!.sourceCardId?.nested?",
        ))


def test_compiled_path_plan_rejects_model_and_mapping_shape_conflicts():
    with pytest.raises(ValueError, match="incompatible model/container shapes"):
        _compiled_path_plan((
            "session!.reviews!.*?.queue![]!",
            "session!.reviews!.special.queue![]!",
        ))
