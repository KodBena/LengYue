"""backend/tests/unit/domain/test_json_types.py

Tests for recursive JSON and active Workspace document contracts.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest
from pydantic import ValidationError

from domain.json_types import validate_json_object
from domain.workspace_document_contract import (
    decode_archived_workspace_document,
    decode_runtime_workspace_document,
    workspace_document_to_json_object,
)

pytestmark = pytest.mark.unit


def test_json_object_accepts_recursive_json_values():
    value = {
        "boards": [{"sourceCardId": 17}],
        "session": {"reviews": {}},
    }

    assert validate_json_object(value) == value


@pytest.mark.parametrize("value", [[], {"invalid": object()}])
def test_json_object_refuses_non_json_shapes(value):
    with pytest.raises(ValidationError):
        validate_json_object(value)


@pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
def test_json_object_refuses_non_finite_floats(value):
    with pytest.raises(ValidationError):
        validate_json_object({"nested": [value]})


def test_runtime_workspace_document_accepts_empty_reviews_and_open_fields():
    document = decode_runtime_workspace_document({
        "boards": [],
        "session": {"reviews": {}},
        "schemaVersion": 86,
        "extraTop": "keep-me",
    })

    assert document.boards == []
    assert document.schemaVersion == 86
    assert workspace_document_to_json_object(document)["extraTop"] == "keep-me"


def test_archived_workspace_document_uses_uuid_card_ids():
    document = decode_archived_workspace_document({
        "boards": [{"sourceCardId": "8f14e45f-ea3d-4f2f-9f3f-2f7f6f6f6f6f"}],
        "session": {"reviews": {}},
    })

    assert document.boards[0].sourceCardId is not None
    assert str(document.boards[0].sourceCardId) == "8f14e45f-ea3d-4f2f-9f3f-2f7f6f6f6f6f"


def test_active_workspace_document_refuses_missing_required_fields():
    with pytest.raises(ValidationError):
        decode_runtime_workspace_document({"boards": []})


def test_active_workspace_document_refuses_explicit_null_optional_fields():
    with pytest.raises(ValidationError):
        decode_runtime_workspace_document({
            "boards": [],
            "session": {"reviews": {}},
            "schemaVersion": None,
        })
