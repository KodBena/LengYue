"""scripts/backup_unit_selection.py

Own the closed selection rule for independently restorable archive units.
Both CLI parsing and restore orchestration consume this one vocabulary.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from typing import Final, get_args

from domain.backup_archive_layout import UnitName


ALL_UNITS: Final[tuple[UnitName, ...]] = get_args(UnitName)


def select_backup_units(values: list[str] | None) -> set[UnitName]:
    if not values:
        return set(ALL_UNITS)

    selected = set(values)
    unknown = selected.difference(ALL_UNITS)
    if unknown:
        raise ValueError(
            "unknown backup unit(s): "
            f"{', '.join(sorted(repr(value) for value in unknown))}; "
            f"expected one or more of: {', '.join(ALL_UNITS)}"
        )

    return {unit for unit in ALL_UNITS if unit in selected}




