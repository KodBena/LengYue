"""tests/unit/domain/test_card_source.py
Validation tests for the card-source persistence Port type.

License: Public Domain (The Unlicense)"""
from __future__ import annotations

import pytest
from pydantic import TypeAdapter, ValidationError

from domain.card_source import (
    BranchCardSourceLink,
    CardSourceLink,
    DetachedCardSourceLink,
    LibraryCardSourceLink,
)

pytestmark = pytest.mark.unit

_SOURCE = TypeAdapter(CardSourceLink)


def test_card_source_link_has_exactly_three_named_states():
    branch = _SOURCE.validate_python({
        "kind": "branch",
        "parent_card_id": 41,
    })
    library_root = _SOURCE.validate_python({
        "kind": "library_root",
        "game_source_id": 73,
    })
    detached_root = _SOURCE.validate_python({
        "kind": "detached_root",
        "is_primary_source": True,
    })

    assert isinstance(branch, BranchCardSourceLink)
    assert isinstance(library_root, LibraryCardSourceLink)
    assert isinstance(detached_root, DetachedCardSourceLink)


@pytest.mark.parametrize(
    "value",
    [
        {"kind": "branch", "parent_card_id": 41, "game_source_id": 73},
        {"kind": "branch", "game_source_id": 73},
        {"kind": "library_root", "parent_card_id": 41},
        {"kind": "detached_root"},
        {"kind": "unknown", "parent_card_id": 41},
    ],
)
def test_card_source_link_rejects_unrepresentable_or_unknown_states(value):
    with pytest.raises(ValidationError):
        _SOURCE.validate_python(value)


@pytest.mark.parametrize("parent_id", [0, -1])
def test_branch_source_link_rejects_nonpositive_database_ids(parent_id):
    with pytest.raises(ValidationError):
        BranchCardSourceLink(kind="branch", parent_card_id=parent_id)
