"""tests/unit/domain/test_backup_resource_budget.py

Domain contract for the backup archive resource budget.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest

from domain.backup_resource_budget import BackupArchiveResourceBudget


def test_archive_budget_composes_persistence_and_backup_allowances() -> None:
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=2 * 1024**3,
        non_analysis_storage_limit_bytes=4 * 1024**3,
        max_single_analysis_payload_bytes=100 * 1024**2,
    )

    assert budget.max_expanded_archive_bytes == 6 * 1024**3


@pytest.mark.parametrize(
    "field,value",
    [
        ("analysis_storage_limit_bytes", 0),
        ("non_analysis_storage_limit_bytes", -1),
        ("max_single_analysis_payload_bytes", True),
        ("manifest_expansion_factor", 0),
        ("zip_info_bytes_per_entry", 0),
        ("zip_directory_expansion_factor", 0),
    ],
)
def test_archive_budget_rejects_non_positive_or_non_integer_limits(
    field: str, value: object,
) -> None:
    values: dict[str, object] = {
        "analysis_storage_limit_bytes": 1,
        "non_analysis_storage_limit_bytes": 1,
        "max_single_analysis_payload_bytes": 1,
    }
    values[field] = value

    with pytest.raises(ValueError):
        BackupArchiveResourceBudget(**values)


def test_archive_budget_derives_central_directory_bytes_from_working_set() -> None:
    budget = BackupArchiveResourceBudget(
        analysis_storage_limit_bytes=1,
        non_analysis_storage_limit_bytes=1,
        max_single_analysis_payload_bytes=1,
    )

    assert budget.max_zip_directory_bytes == 8 * 1024 * 1024
