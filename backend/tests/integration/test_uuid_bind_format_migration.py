"""
tests/integration/test_uuid_bind_format_migration.py

Regression coverage for the live defect diagnosed under ledger rows
607 (Cards-tab `${gameSourceId}` macro "faceplant" on Run Pipeline)
and 613 (Lineage Explorer showing nothing for cards visible in
Browse): `alembic/versions/0005_normalize_uuid_bind_format.py`.

This test replays the ACTUAL historical mechanism rather than
asserting a symptom (ADR-0021). `db/schema.py` only describes the
CURRENT (head) schema shape, so — mirroring
`test_alembic_bootstrap.py::test_bootstrap_v1_baseline_db_upgrades_to_head`'s
precedent — the pre-`0004` state is built by running
`metadata.create_all` and then surgically stripping the columns/
indexes `0004` adds, before seeding a card and stamping
`alembic_version` at `0003`. `alembic upgrade` from there onto `0004`
runs the REAL backfill code (the one with the bug), then `0005`'s fix
on top.

The bug: `0004`'s backfill (`alembic/versions/0004_per_user_id_
enumeration.py`, "Step 2") writes the freshly minted `card.public_id`
via raw `text()` SQL with a plain `str(uuid4())` parameter, bypassing
`sa.Uuid()`'s SQLite bind processor — which every subsequent ORM
`WHERE card.c.public_id == some_uuid` comparison (including
`LineageRepository.fetch_tree_by_root`'s root-ownership check, the
exact query behind `/lineage/tree-by-root`) binds in the
dashless-hex form. The result: a card that unquestionably belongs to
the user, 404s.

File-backed (not `:memory:`) SQLite: Alembic's `env.py` opens its own
engine via the `DATABASE_URI` env var / `core.config.config`, which
needs to resolve to the same physical file this test's session writes
through.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import asyncio
import os
from uuid import UUID, uuid4

import pytest
from sqlalchemy import Uuid, insert, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations

from db.schema import (
    analysis_bundles,
    card,
    card_source,
    game_source,
    metadata,
    normalized_position,
    users,
)
from domain.auth import UserId
from domain.errors import CardNotFoundError
from repositories.lineage_repository import LineageRepository

pytestmark = pytest.mark.integration

BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

_REVISION_WITH_BUG = "0004_per_user_id_enumeration"
_REVISION_WITH_FIX = "0005_normalize_uuid_bind_format"


def _alembic_config(uri: str) -> Config:
    cfg = Config(os.path.join(BACKEND_ROOT, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND_ROOT, "alembic"))
    cfg.set_main_option("sqlalchemy.url", uri)
    return cfg


def test_batch_recreated_tables_have_no_unreflected_sqlite_table_options():
    """Pin the SQLite table options SQLAlchemy reflection cannot preserve."""
    for table in (card, game_source, analysis_bundles):
        sqlite_options = table.dialect_options["sqlite"]
        assert sqlite_options["autoincrement"] is False, (
            f"{table.name} uses sqlite_autoincrement; batch recreation needs "
            "an explicit copy_from definition"
        )
        assert sqlite_options["with_rowid"] is True, (
            f"{table.name} disables rowid; batch recreation needs an explicit "
            "copy_from definition"
        )


@pytest.fixture
def temp_db_uri(tmp_path):
    db_path = tmp_path / "uuid-bind-format.db"
    uri = f"sqlite+aiosqlite:///{db_path}"

    import core.config
    prev_env = os.environ.get("DATABASE_URI")
    prev_config = core.config.config.DATABASE_URI
    os.environ["DATABASE_URI"] = uri
    core.config.config.DATABASE_URI = uri
    try:
        yield uri
    finally:
        if prev_env is None:
            os.environ.pop("DATABASE_URI", None)
        else:
            os.environ["DATABASE_URI"] = prev_env
        core.config.config.DATABASE_URI = prev_config


def _strip_0004_schema(connection: Connection) -> None:
    """Rebuild the predecessor without relying on native SQLite DROP COLUMN."""
    operations = Operations(MigrationContext.configure(connection))
    operations.drop_index(
        "uniq_game_source_user_display_ordinal",
        table_name="game_source",
    )
    operations.drop_index(
        "uniq_card_user_display_ordinal",
        table_name="card",
    )
    operations.drop_index("ix_card_public_id", table_name="card")

    # "always" pins fixture setup to table recreation. The production
    # migration's "auto" also selects recreation for these SQLite
    # alter/drop operations, independent of native DROP COLUMN support.
    with operations.batch_alter_table("game_source", recreate="always") as batch:
        batch.alter_column(
            "client_game_id",
            existing_type=Uuid(),
            existing_nullable=False,
            nullable=True,
        )
        batch.drop_column("display_ordinal")

    with operations.batch_alter_table("card", recreate="always") as batch:
        batch.drop_column("display_ordinal")
        batch.drop_column("public_id")


async def _build_pre_0004_db_with_one_card(uri: str) -> int:
    """
    `metadata.create_all` (head shape), then reconstruct the 0003
    predecessor: remove the three columns added by 0004 and restore
    `game_source.client_game_id` to nullable. The forced batch
    recreation avoids relying on SQLite's native DROP COLUMN support;
    the production migration's `recreate="auto"` takes the same
    rebuild path for these operations on SQLite. The subsequent seed
    and `alembic upgrade` exercise all four 0004 backfills and
    nullability transitions. Returns the seeded card's internal id.
    """
    engine = create_async_engine(uri)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(metadata.create_all)
            await conn.run_sync(_strip_0004_schema)

            await conn.execute(insert(users).values(id=1, username="quark", has_password=False))
            pos_id = (await conn.execute(
                insert(normalized_position)
                .values(content_hash=b"\xab", canonical_content="(;FF[4]SZ[19])")
                .returning(normalized_position.c.id)
            )).scalar()
            gs_id = (await conn.execute(
                insert(game_source)
                .values(
                    position_id=pos_id, user_id=1, description="seed game",
                    client_game_id=None,
                )
                .returning(game_source.c.id)
            )).scalar()
            card_id = (await conn.execute(
                insert(card)
                .values(num_moves=5, alpha=3.0, beta=3.0, t=1.0, user_id=1)
                .returning(card.c.id)
            )).scalar()
            await conn.execute(insert(card_source).values(
                card_id=card_id, game_source_id=gs_id, is_primary_source=True,
            ))

        # Stamp at 0003 — the revision immediately before the bug —
        # so `alembic upgrade` runs 0004 (and only 0004) forward from
        # here, exercising its real backfill against the row above.
        cfg = _alembic_config(uri)
        await asyncio.to_thread(command.stamp, cfg, "0003_analysis_bundle_v2_columns")
        return card_id
    finally:
        await engine.dispose()


async def _read_public_id(uri: str, card_id: int) -> UUID:
    """Read `card.public_id` back the same way `/stats/forests` does —
    a plain typed SELECT, which decodes correctly regardless of
    whether the stored form has dashes (this is why the bug is
    invisible on the read side; it's a WHERE-clause-only defect)."""
    engine = create_async_engine(uri)
    try:
        async with engine.connect() as conn:
            row = (await conn.execute(
                text("SELECT public_id FROM card WHERE id = :cid"),
                {"cid": card_id},
            )).fetchone()
            return UUID(row[0])
    finally:
        await engine.dispose()


async def test_migration_0004_backfill_makes_tree_by_root_404_for_owned_card(temp_db_uri):
    """
    RED, pre-fix: reproduces the live defect exactly. `0004`'s own
    backfill mints and stores `card.public_id` for the seeded card;
    `LineageRepository.fetch_tree_by_root` — the adapter method behind
    `/lineage/tree-by-root` — then can't find it, even though the
    card indisputably belongs to `user_id=1` and is a genuine
    game-source root. This is the exact `CardNotFoundError` / 404
    "root card ... not found for this user" the maintainer hit
    (ledger row 607) and the sibling report (ledger row 613).
    """
    card_id = await _build_pre_0004_db_with_one_card(temp_db_uri)
    cfg = _alembic_config(temp_db_uri)

    # This is the buggy backfill running for real.
    await asyncio.to_thread(command.upgrade, cfg, _REVISION_WITH_BUG)

    public_id = await _read_public_id(temp_db_uri, card_id)

    engine = create_async_engine(temp_db_uri)
    try:
        async with AsyncSession(engine) as session:
            repo = LineageRepository(session)
            with pytest.raises(CardNotFoundError):
                await repo.fetch_tree_by_root(public_id, user_id=UserId(1))
    finally:
        await engine.dispose()


async def test_migration_0005_fixes_tree_by_root_for_pre_existing_card(temp_db_uri):
    """
    GREEN, post-fix: the same seed and the same backfilled
    `public_id`, but with `0005_normalize_uuid_bind_format` applied on
    top. `fetch_tree_by_root` now finds the card — this is the
    regression pin for the fix.
    """
    card_id = await _build_pre_0004_db_with_one_card(temp_db_uri)
    cfg = _alembic_config(temp_db_uri)
    await asyncio.to_thread(command.upgrade, cfg, _REVISION_WITH_BUG)

    public_id_before = await _read_public_id(temp_db_uri, card_id)

    await asyncio.to_thread(command.upgrade, cfg, _REVISION_WITH_FIX)

    # The public_id STRING changed (dashes stripped) but the value it
    # denotes is unaffected — UUID equality is format-independent, and
    # nothing round-trips the raw string.
    public_id_after = await _read_public_id(temp_db_uri, card_id)
    assert public_id_after == public_id_before

    engine = create_async_engine(temp_db_uri)
    try:
        async with AsyncSession(engine) as session:
            repo = LineageRepository(session)
            rooted = await repo.fetch_tree_by_root(public_id_before, user_id=UserId(1))
            assert rooted.root_card_public_id == public_id_before
            assert rooted.tree.id == card_id
    finally:
        await engine.dispose()


async def test_migration_0005_is_idempotent_on_already_dashless_data(temp_db_uri):
    """
    A fresh install (or a DB where every row was already inserted
    through the typed Core path, never through `0004`'s raw-text
    bypass) has nothing to normalize: a card created after `0005` is
    already head-shaped and typed-insert, so its `public_id` is
    already dashless. `0005`'s guard (`length(public_id) = 36`) must
    leave it untouched.
    """
    engine = create_async_engine(temp_db_uri)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(metadata.create_all)

        cfg = _alembic_config(temp_db_uri)
        await asyncio.to_thread(command.stamp, cfg, _REVISION_WITH_FIX)

        async with engine.begin() as conn:
            await conn.execute(insert(users).values(id=2, username="fresh", has_password=False))
            pos_id = (await conn.execute(
                insert(normalized_position)
                .values(content_hash=b"\xcd", canonical_content="(;FF[4]SZ[19])")
                .returning(normalized_position.c.id)
            )).scalar()
            await conn.execute(insert(game_source).values(
                position_id=pos_id, user_id=2, description="fresh game",
                client_game_id=uuid4(), display_ordinal=1,
            ))
            fresh_public_id = uuid4()
            fresh_card_id = (await conn.execute(
                insert(card).values(
                    num_moves=3, alpha=3.0, beta=3.0, t=1.0, user_id=2,
                    public_id=fresh_public_id, display_ordinal=1,
                ).returning(card.c.id)
            )).scalar()

        before = await _read_public_id(temp_db_uri, fresh_card_id)

        # Re-run 0005's own upgrade body directly against the
        # already-fixed DB — this is the idempotency guard itself,
        # not a second alembic revision step (command.upgrade would
        # no-op at the alembic_version bookkeeping level without ever
        # re-executing the SQL).
        async with engine.begin() as conn:
            await conn.execute(text(
                "UPDATE card SET public_id = REPLACE(public_id, '-', '') "
                "WHERE length(public_id) = 36"
            ))
        after = await _read_public_id(temp_db_uri, fresh_card_id)
        assert after == before == fresh_public_id
    finally:
        await engine.dispose()


async def test_migration_0004_nullability_and_all_downgrades_preserve_sqlite_schema(
    temp_db_uri,
):
    """Exercise the SQLite batch transitions and their full rollback chain."""
    card_id = await _build_pre_0004_db_with_one_card(temp_db_uri)
    cfg = _alembic_config(temp_db_uri)
    await asyncio.to_thread(command.upgrade, cfg, _REVISION_WITH_FIX)

    public_id = await _read_public_id(temp_db_uri, card_id)
    engine = create_async_engine(temp_db_uri)
    try:
        async with engine.connect() as conn:
            card_columns = {
                row[1]: bool(row[3])
                for row in (await conn.execute(text("PRAGMA table_info(card)"))).fetchall()
            }
            game_source_columns = {
                row[1]: bool(row[3])
                for row in (
                    await conn.execute(text("PRAGMA table_info(game_source)"))
                ).fetchall()
            }
            assert card_columns["display_ordinal"] is True
            assert card_columns["public_id"] is True
            assert game_source_columns["display_ordinal"] is True
            # The fixture starts from the historical nullable column; 0004
            # must backfill its NULL and make the column NOT NULL.
            assert game_source_columns["client_game_id"] is True

            card_indexes = {
                row[1]
                for row in (await conn.execute(text("PRAGMA index_list(card)"))).fetchall()
            }
            game_source_indexes = {
                row[1]
                for row in (
                    await conn.execute(text("PRAGMA index_list(game_source)"))
                ).fetchall()
            }
            assert "uniq_card_user_display_ordinal" in card_indexes
            assert "ix_card_public_id" in card_indexes
            assert "uniq_game_source_user_display_ordinal" in game_source_indexes
            assert "uniq_game_source_user_client_game_id" in game_source_indexes

            card_source_foreign_keys = (
                await conn.execute(text("PRAGMA foreign_key_list(card_source)"))
            ).fetchall()
            foreign_key_targets = {row[2] for row in card_source_foreign_keys}
            assert {"card", "game_source"} <= foreign_key_targets

            assert await _read_public_id(temp_db_uri, card_id) == public_id

            source_row = (
                await conn.execute(
                    text(
                        "SELECT game_source.id, game_source.client_game_id, "
                        "game_source.display_ordinal "
                        "FROM game_source "
                        "JOIN card_source ON card_source.game_source_id = game_source.id "
                        "WHERE card_source.card_id = :card_id"
                    ),
                    {"card_id": card_id},
                )
            ).one()
            assert source_row[1] is not None
            assert source_row[2] == 1
            foreign_key_errors = (
                await conn.execute(text("PRAGMA foreign_key_check"))
            ).fetchall()
            assert foreign_key_errors == []

        await asyncio.to_thread(command.downgrade, cfg, "0001_baseline")

        async with engine.connect() as conn:
            card_columns_after = {
                row[1]: bool(row[3])
                for row in (await conn.execute(text("PRAGMA table_info(card)"))).fetchall()
            }
            game_source_columns_after = {
                row[1]: bool(row[3])
                for row in (
                    await conn.execute(text("PRAGMA table_info(game_source)"))
                ).fetchall()
            }
            analysis_columns_after = {
                row[1]
                for row in (
                    await conn.execute(text("PRAGMA table_info(analysis_bundles)"))
                ).fetchall()
            }

            assert "display_ordinal" not in card_columns_after
            assert "public_id" not in card_columns_after
            assert "display_ordinal" not in game_source_columns_after
            assert game_source_columns_after["client_game_id"] is False
            assert not {
                "created_at", "date", "result", "ruleset", "board_size", "metadata_extra",
            } & game_source_columns_after.keys()
            assert "format_descriptor" not in analysis_columns_after
            assert "uncompressed_byte_size" not in analysis_columns_after

            preserved_card = (
                await conn.execute(
                    text("SELECT id FROM card WHERE id = :card_id"),
                    {"card_id": card_id},
                )
            ).scalar_one()
            preserved_source = (
                await conn.execute(
                    text(
                        "SELECT game_source.id, game_source.client_game_id "
                        "FROM game_source "
                        "JOIN card_source ON card_source.game_source_id = game_source.id "
                        "WHERE card_source.card_id = :card_id"
                    ),
                    {"card_id": card_id},
                )
            ).one()
            assert preserved_card == card_id
            assert preserved_source[1] is not None
            foreign_key_errors = (
                await conn.execute(text("PRAGMA foreign_key_check"))
            ).fetchall()
            assert foreign_key_errors == []
    finally:
        await engine.dispose()
