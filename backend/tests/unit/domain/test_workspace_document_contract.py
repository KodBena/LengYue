"""tests/unit/domain/test_workspace_document_contract.py
Tests for the pure Workspace document contract decoder.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import pytest
from pydantic import ValidationError

from domain.workspace_document_contract import decode_workspace_document_contract

pytestmark = pytest.mark.unit


_VALID_PATHS = [
    "boards![]!.sourceCardId?",
    "session!.reviews!.*?.queue![]!",
    "session!.reviews!.*?.grindReviewedCardIds![]!",
    "session!.reviews!.*?.grindPendingCardIds![]!",
    "session!.reviews!.*?.loadFailure~.cardId!",
]


def _contract(
    *,
    key: object = "valid_workspace_key",
    paths: object = _VALID_PATHS,
) -> dict[str, object]:
    return {
        "active_workspace_document_key": key,
        "card_id_reference_paths": paths,
    }


def test_contract_decoder_accepts_document_identity_and_unique_path_table():
    contract = decode_workspace_document_contract(_contract())

    assert contract.active_workspace_document_key == "valid_workspace_key"
    assert contract.card_id_reference_paths == tuple(_VALID_PATHS)
    assert contract.structural_fields == {}


def test_contract_decoder_accepts_typed_structural_field_catalog():
    contract = decode_workspace_document_contract({
        **_contract(),
        "structural_fields": {
            "BoardState": {
                "id": {"type": "string", "required": True},
                "sourceCardId": {"type": "cardId"},
            },
        },
    })

    assert contract.structural_fields["BoardState"]["id"].required is True
    assert contract.structural_fields["BoardState"]["sourceCardId"].type == "cardId"


@pytest.mark.parametrize(
    "structural_fields",
    [
        {"BoardState": {}},
        {"not a model": {"id": {"type": "string"}}},
        {"BoardState": {"not a field": {"type": "string"}}},
        {"BoardState": {"id": {"type": "unknown"}}},
        {"BoardState": {"id": {"type": "string", "unexpected": True}}},
        {"BoardState": {"id": {"type": "string", "nullable": []}}},
    ],
)
def test_contract_decoder_refuses_malformed_structural_catalogs(structural_fields):
    with pytest.raises(ValidationError):
        decode_workspace_document_contract({
            **_contract(),
            "structural_fields": structural_fields,
        })


@pytest.mark.parametrize(
    "value",
    [
        {},
        {"active_workspace_document_key": "valid_workspace_key"},
        {"active_workspace_document_key": "", "card_id_reference_paths": _VALID_PATHS},
        {"active_workspace_document_key": "nested/key", "card_id_reference_paths": _VALID_PATHS},
        {"active_workspace_document_key": 17, "card_id_reference_paths": _VALID_PATHS},
        {
            **_contract(),
            "card_id_reference_paths": ["session.reviews.*.queue[0]"],
        },
        {
            **_contract(),
            "card_id_reference_paths": ["session!.reviews!.*?.queue![]?"],
        },
        {
            **_contract(),
            "card_id_reference_paths": ["session!.reviews!.*?.queue![]!"] * 2,
        },
        {
            **_contract(),
            "unexpected": True,
        },
    ],
)
def test_contract_decoder_refuses_unrepresentable_or_unknown_shapes(value):
    with pytest.raises(ValidationError):
        decode_workspace_document_contract(value)
