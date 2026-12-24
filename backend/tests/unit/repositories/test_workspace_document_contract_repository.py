"""tests/unit/repositories/test_workspace_document_contract_repository.py
Tests for the shipped Workspace document contract repository.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import pytest

from repositories.workspace_document_contract_repository import (
    active_workspace_document_key,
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
    assert contract.card_id_reference_paths == (
        "boards![]!.sourceCardId?",
        "session!.reviews!.*?.queue![]!",
        "session!.reviews!.*?.grindReviewedCardIds![]!",
        "session!.reviews!.*?.grindPendingCardIds![]!",
        "session!.reviews!.*?.loadFailure~.cardId!",
    )
    assert load_workspace_document_contract() is contract
