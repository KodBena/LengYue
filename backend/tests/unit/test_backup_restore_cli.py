"""backend/tests/unit/test_backup_restore_cli.py

Runtime validation for the backup CLI's closed persistence-unit selector.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from typing import get_args

import pytest

from domain.backup_archive_layout import UnitName

from domain.backup_resource_budget import BackupArchiveResourceBudget
from scripts.backup_restore import _archive_resource_summary
from scripts.backup_unit_selection import (
    ALL_UNITS,
    select_backup_units as _selected_units,
)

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


def test_archive_help_summary_advertises_every_resource_ceiling() -> None:
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=2 * 1024**3,
        non_analysis_storage_limit_bytes=4 * 1024**3,
        max_single_analysis_payload_bytes=100 * 1024**2,
    )

    summary = _archive_resource_summary(budget)

    assert "6 GiB total" in summary
    assert "2 GiB Analysis payloads" in summary
    assert "4 GiB Cards/Library/Workspace" in summary
    assert "100 MiB per Analysis payload" in summary
    assert "8 MiB manifest" in summary
    assert "8 MiB ZIP central directory" in summary
    assert "8,176 ZIP entries including the manifest" in summary
