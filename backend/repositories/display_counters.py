"""
repositories/display_counters.py

Single owner for per-user display-counter allocation and restoration.
The increment is one INSERT ... ON CONFLICT DO UPDATE ... RETURNING;
restore updates the selected counters and derives an omitted counter from
the target rows if a legacy/empty tenant has no counter row yet.

Not a Port: adapter-internal plumbing shared by CardRepository,
GameLibraryRepository, and the backup/restore adapter.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from sqlalchemy import case, func, select, update
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.postgresql.dml import Insert as PostgreSQLInsert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.dialects.sqlite.dml import Insert as SQLiteInsert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.elements import Case

from db.schema import card, game_source, user_display_counters
from domain.auth import UserId


DisplayCounterAxis = Literal["next_card_ordinal", "next_game_ordinal"]


@dataclass(frozen=True, slots=True)
class DisplayCounterRestore:
    """Selected archive counter values; None means preserve target state."""

    next_card_ordinal: int | None = None
    next_game_ordinal: int | None = None

    def __post_init__(self) -> None:
        if self.next_card_ordinal is None and self.next_game_ordinal is None:
            raise ValueError("at least one display counter must be selected")
        for name, value in (
            ("next_card_ordinal", self.next_card_ordinal),
            ("next_game_ordinal", self.next_game_ordinal),
        ):
            if value is not None and (type(value) is not int or value < 0):
                raise ValueError(f"{name} must be a non-negative integer")


def _insert_for_dialect(session: AsyncSession) -> SQLiteInsert | PostgreSQLInsert:
    dialect_name = session.get_bind().dialect.name
    if dialect_name == "sqlite":
        return sqlite_insert(user_display_counters)
    if dialect_name == "postgresql":
        return postgresql_insert(user_display_counters)
    raise RuntimeError(
        "display counters require SQLite or PostgreSQL ON CONFLICT support; "
        f"got {dialect_name!r}"
    )


async def _increment(
    session: AsyncSession,
    *,
    user_id: UserId,
    counter: DisplayCounterAxis,
) -> int:
    """Atomically create/increment one counter column in a single statement."""
    card_maximum = (
        select(func.coalesce(func.max(card.c.display_ordinal), 0))
        .where(card.c.user_id == user_id)
        .scalar_subquery()
    )
    game_maximum = (
        select(func.coalesce(func.max(game_source.c.display_ordinal), 0))
        .where(game_source.c.user_id == user_id)
        .scalar_subquery()
    )
    if counter == "next_card_ordinal":
        column = user_display_counters.c.next_card_ordinal
        initial_values = {
            "next_card_ordinal": card_maximum + 1,
            "next_game_ordinal": game_maximum,
        }
    else:
        column = user_display_counters.c.next_game_ordinal
        initial_values = {
            "next_card_ordinal": card_maximum,
            "next_game_ordinal": game_maximum + 1,
        }

    statement = (
        _insert_for_dialect(session)
        .values(user_id=user_id, **initial_values)
        .on_conflict_do_update(
            index_elements=[user_display_counters.c.user_id],
            set_={counter: column + 1},
        )
        .returning(column)
    )
    return int((await session.execute(statement)).scalar_one())


async def next_card_display_ordinal(
    session: AsyncSession,
    *,
    user_id: UserId,
) -> int:
    """Atomically assign and return the next per-user card display ordinal."""
    return await _increment(
        session,
        user_id=user_id,
        counter="next_card_ordinal",
    )


async def next_game_display_ordinal(
    session: AsyncSession,
    *,
    user_id: UserId,
) -> int:
    """Atomically assign and return the next per-user game display ordinal."""
    return await _increment(
        session,
        user_id=user_id,
        counter="next_game_ordinal",
    )


async def restore_display_counters(
    session: AsyncSession,
    *,
    user_id: int,
    values: DisplayCounterRestore,
) -> None:
    """Restore selected counters and preserve or derive their unselected sibling.

    Existing counter rows are updated only in selected columns and returned
    immediately. When the row is absent, the sibling is initialized from the
    target tenant's surviving rows. If a first mint wins the concurrent
    insert, the conflict branch takes the greater of its advanced counter
    and the derived maximum, never moving that unselected axis backwards.
    """
    updates: dict[str, int] = {}
    if values.next_card_ordinal is not None:
        updates["next_card_ordinal"] = values.next_card_ordinal
    if values.next_game_ordinal is not None:
        updates["next_game_ordinal"] = values.next_game_ordinal

    updated_user = (
        await session.execute(
            update(user_display_counters)
            .where(user_display_counters.c.user_id == user_id)
            .values(**updates)
            .returning(user_display_counters.c.user_id)
        )
    ).scalar_one_or_none()
    if updated_user is not None:
        return

    card_ordinal = values.next_card_ordinal
    if card_ordinal is None:
        card_ordinal = (
            await session.scalar(
                select(func.coalesce(func.max(card.c.display_ordinal), 0)).where(
                    card.c.user_id == user_id
                )
            )
        ) or 0

    game_ordinal = values.next_game_ordinal
    if game_ordinal is None:
        game_ordinal = (
            await session.scalar(
                select(func.coalesce(func.max(game_source.c.display_ordinal), 0)).where(
                    game_source.c.user_id == user_id
                )
            )
        ) or 0

    statement = (
        _insert_for_dialect(session)
        .values(
            user_id=user_id,
            next_card_ordinal=card_ordinal,
            next_game_ordinal=game_ordinal,
        )
    )
    conflict_updates: dict[str, int | Case[int]] = dict(updates)
    if values.next_card_ordinal is None:
        current = user_display_counters.c.next_card_ordinal
        incoming = statement.excluded.next_card_ordinal
        conflict_updates["next_card_ordinal"] = case(
            (current < incoming, incoming),
            else_=current,
        )
    if values.next_game_ordinal is None:
        current = user_display_counters.c.next_game_ordinal
        incoming = statement.excluded.next_game_ordinal
        conflict_updates["next_game_ordinal"] = case(
            (current < incoming, incoming),
            else_=current,
        )
    await session.execute(
        statement.on_conflict_do_update(
            index_elements=[user_display_counters.c.user_id],
            set_=conflict_updates,
        )
    )
