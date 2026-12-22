"""backend/tests/unit/test_backup_restore_cli.py

Runtime validation for the backup CLI's closed persistence-unit selector.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from typing import get_args

import pytest

from domain.backup_archive import UnitName
from scripts.backup_restore import ALL_UNITS, _selected_units

pytestmark = pytest.mark.unit


def test_all_units_are_derived_from_the_closed_literal_contract() -> None:
    assert ALL_UNITS == get_args(UnitName)


def test_selected_units_defaults_to_all_units_for_absent_or_empty_input() -> None:
    expected = set(ALL_UNITS)

    assert _selected_units(None) == expected
    assert _selected_units([]) == expected


def test_selected_units_returns_only_valid_requested_units_and_deduplicates() -> None:
    assert _selected_units(["cards", "analysis", "cards"]) == {
        "cards",
        "analysis",
    }


def test_selected_units_rejects_unknown_values_instead_of_filtering_them() -> None:
    with pytest.raises(ValueError, match=r"unknown backup unit.*'not-a-unit'"):
        _selected_units(["cards", "not-a-unit"])
