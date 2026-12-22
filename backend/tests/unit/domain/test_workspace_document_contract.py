"""Tests for the single-source-of-truth Workspace document contract.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import pytest
from pydantic import ValidationError

from domain.workspace_document_contract import (
    active_workspace_document_key,
    decode_workspace_document_contract,
    load_workspace_document_contract,
)

pytestmark = pytest.mark.unit


def test_checked_in_contract_is_loaded_through_the_typed_boundary():
    contract = load_workspace_document_contract()
    key = active_workspace_document_key()

    assert key == contract.active_workspace_document_key
    assert key
    assert "/" not in key
    assert key.strip() == key


def test_contract_decoder_accepts_a_well_formed_document_key():
    contract = decode_workspace_document_contract({
        "active_workspace_document_key": "valid_workspace_key",
    })

    assert contract.active_workspace_document_key == "valid_workspace_key"


@pytest.mark.parametrize(
    "value",
    [
        {},
        {"active_workspace_document_key": ""},
        {"active_workspace_document_key": "nested/key"},
        {"active_workspace_document_key": "key with spaces"},
        {"active_workspace_document_key": 17},
        {
            "active_workspace_document_key": "valid_workspace_key",
            "unexpected": True,
        },
    ],
)
def test_contract_decoder_refuses_unrepresentable_or_unknown_shapes(value):
    with pytest.raises(ValidationError):
        decode_workspace_document_contract(value)
