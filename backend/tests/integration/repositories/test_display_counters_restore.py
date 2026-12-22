"""backend/tests/integration/repositories/test_display_counters_restore.py

Restore-counter regressions: one owner, unselected sibling preservation,
and derivation from surviving target rows when no counter record exists.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from uuid import uuid4

import pytest
from sqlalchemy import insert, select

from db.schema import card, game_source, user_display_counters, users
from domain.auth import UserId
from repositories.display_counters import (
    DisplayCounterRestore,
    next_card_display_ordinal,
    next_game_display_ordinal,
    restore_display_counters,
)

pytestmark = pytest.mark.integration

ALICE = UserId(1)


async def _seed_user(session) -> None:
    await session.execute(
        insert(users).values(
            id=int(ALICE),
            username="counter-restore-alice",
            has_password=False,
        )
    )


async def test_partial_restore_derives_unselected_counter_from_target_rows(
    async_session,
):
    session = async_session
    await _seed_user(session)
    await session.execute(
        insert(game_source).values(
            user_id=int(ALICE),
            client_game_id=uuid4(),
            display_ordinal=7,
        )
    )

    await restore_display_counters(
        session,
        user_id=int(ALICE),
        values=DisplayCounterRestore(next_card_ordinal=23),
    )

    row = (
        await session.execute(
            select(user_display_counters).where(
                user_display_counters.c.user_id == int(ALICE)
            )
        )
    ).one()
    assert row.next_card_ordinal == 23
    assert row.next_game_ordinal == 7

    assert await next_game_display_ordinal(session, user_id=ALICE) == 8


async def test_partial_restore_preserves_unselected_existing_counter(async_session):
    session = async_session
    await _seed_user(session)
    await session.execute(
        insert(user_display_counters).values(
            user_id=int(ALICE),
            next_card_ordinal=4,
            next_game_ordinal=13,
        )
    )

    await restore_display_counters(
        session,
        user_id=int(ALICE),
        values=DisplayCounterRestore(next_card_ordinal=20),
    )

    row = (
        await session.execute(
            select(user_display_counters).where(
                user_display_counters.c.user_id == int(ALICE)
            )
        )
    ).one()
    assert row.next_card_ordinal == 20
    assert row.next_game_ordinal == 13


@pytest.mark.parametrize(
    "values",
    [
        {"next_card_ordinal": None, "next_game_ordinal": None},
        {"next_card_ordinal": -1, "next_game_ordinal": None},
        {"next_card_ordinal": True, "next_game_ordinal": None},
        {"next_card_ordinal": None, "next_game_ordinal": 1.5},
    ],
)
def test_restore_counter_contract_rejects_empty_or_invalid_values(values):
    with pytest.raises(ValueError):
        DisplayCounterRestore(**values)



async def test_first_card_mint_seeds_counter_from_existing_card_ordinals(
    async_session,
):
    session = async_session
    await _seed_user(session)
    await session.execute(
        insert(card).values(
            num_moves=1,
            alpha=3.0,
            beta=3.0,
            t=1.0,
            user_id=int(ALICE),
            public_id=uuid4(),
            display_ordinal=11,
        )
    )

    assert await next_card_display_ordinal(session, user_id=ALICE) == 12


async def test_first_game_mint_seeds_counter_from_existing_game_ordinals(
    async_session,
):
    session = async_session
    await _seed_user(session)
    await session.execute(
        insert(game_source).values(
            user_id=int(ALICE),
            client_game_id=uuid4(),
            display_ordinal=17,
        )
    )

    assert await next_game_display_ordinal(session, user_id=ALICE) == 18
