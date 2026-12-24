"""repositories/sqlite_parameter_pages.py

Bounded value pages for SQLite IN predicates.

SQLite builds commonly retain the historical 999-variable ceiling. A 900-value
page leaves room for other predicates in the same statement while keeping the
bound denominated in the resource that actually fails: bind parameters.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from typing import Final, Generic, TypeVar


SQLITE_IN_PARAMETER_PAGE_SIZE: Final[int] = 900
_PageValueT = TypeVar("_PageValueT")


@dataclass(frozen=True, slots=True)
class SQLiteInParameterPage(Generic[_PageValueT]):
    """A non-empty, validated page safe for one SQLite IN predicate."""

    values: tuple[_PageValueT, ...]

    def __post_init__(self) -> None:
        if not isinstance(self.values, tuple):
            raise TypeError("SQLite IN parameter page values must be an immutable tuple")
        if not self.values:
            raise ValueError("SQLite IN parameter pages cannot be empty")
        if len(self.values) > SQLITE_IN_PARAMETER_PAGE_SIZE:
            raise ValueError(
                "SQLite IN parameter page exceeds the declared bind-parameter limit"
            )


def sqlite_in_parameter_pages(
    values: Iterable[_PageValueT],
) -> Iterator[SQLiteInParameterPage[_PageValueT]]:
    """Translate an arbitrary collection into validated SQLite-safe pages."""
    materialized = tuple(values)
    for start in range(0, len(materialized), SQLITE_IN_PARAMETER_PAGE_SIZE):
        yield SQLiteInParameterPage(
            materialized[start:start + SQLITE_IN_PARAMETER_PAGE_SIZE]
        )
