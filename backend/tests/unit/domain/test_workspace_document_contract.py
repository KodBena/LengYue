"""Tests for the pure Workspace document contract decoder.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import pytest
from pydantic import ValidationError

from domain.workspace_document_contract import decode_workspace_document_contract

pytestmark = pytest.mark.unit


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
