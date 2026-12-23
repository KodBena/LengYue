"""backend/tests/unit/domain/test_json_types.py

Tests for recursive JSON and active Workspace document contracts.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest
from pydantic import ValidationError

from domain.json_types import validate_json_object
from domain.workspace_document_contract import decode_active_workspace_document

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


def test_active_workspace_document_accepts_legacy_partial_shape():
    document = decode_active_workspace_document({
        "boards": [],
        "session": {},
        "schemaVersion": 86,
    })

    assert document["boards"] == []
    assert document["schemaVersion"] == 86


def test_active_workspace_document_refuses_missing_required_fields():
    with pytest.raises(ValidationError):
        decode_active_workspace_document({"boards": []})
