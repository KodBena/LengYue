"""Allow detached card roots and reconcile SQLite's previously inert FK actions.

Revision ID: 0006_detached_card_roots
Revises: 0005_normalize_uuid_bind_format
Create Date: 2026-12-21

The declared card_source ON DELETE SET NULL actions and the library
delete contract already allow source detachment conceptually. The
previous exact-one CHECK made that resulting state impossible on
Postgres; SQLite connections, meanwhile, had foreign_keys disabled
and did not execute those actions. This revision makes the relational
constraint agree with the domain lifecycle and reconciles only the
orphan edges that the declared SET NULL / CASCADE actions would
already have removed.

No user data row is removed except an orphan card_source/card_tag
association whose owning card no longer exists, or an orphan
card_tag association whose referenced tag no longer exists.
Referenced card and library rows are retained; missing SET NULL
targets become explicit detached roots.
"""
import logging
from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy import text

from alembic import op

revision: str = "0006_detached_card_roots"
down_revision: Union[str, Sequence[str], None] = "0005_normalize_uuid_bind_format"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

logger = logging.getLogger("alembic.runtime.migration")


def _count(bind, statement: str) -> int:
    return int(bind.execute(text(statement)).scalar_one())


def _check_names(bind) -> set[str]:
    return {
        item["name"]
        for item in sa.inspect(bind).get_check_constraints("card_source")
        if item.get("name")
    }


def _replace_source_constraint(bind) -> None:
    names = _check_names(bind)
    if "check_at_most_one_source" in names:
        return
    if "check_one_source" not in names:
        raise RuntimeError(
            "card_source has neither the known check_one_source constraint "
            "nor the expected check_at_most_one_source constraint; refusing "
            "to guess the live schema state"
        )

    with op.batch_alter_table("card_source", recreate="auto") as batch:
        batch.drop_constraint("check_one_source", type_="check")
        batch.create_check_constraint(
            "check_at_most_one_source",
            "card_source_id IS NULL OR game_source_id IS NULL",
        )


def _reconcile_declared_delete_actions(bind) -> None:
    orphan_sources = _count(bind, """
        SELECT COUNT(*)
        FROM card_source
        WHERE NOT EXISTS (
            SELECT 1 FROM card WHERE card.id = card_source.card_id
        )
    """)
    dangling_card_parents = _count(bind, """
        SELECT COUNT(*)
        FROM card_source
        WHERE card_source_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM card parent
              WHERE parent.id = card_source.card_source_id
          )
    """)
    dangling_library_parents = _count(bind, """
        SELECT COUNT(*)
        FROM card_source
        WHERE game_source_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM game_source source
              WHERE source.id = card_source.game_source_id
          )
    """)
    orphan_tags = _count(bind, """
        SELECT COUNT(*)
        FROM card_tag
        WHERE NOT EXISTS (
            SELECT 1 FROM card WHERE card.id = card_tag.card_id
        )
        OR NOT EXISTS (
            SELECT 1 FROM tag WHERE tag.id = card_tag.tag_id
        )
    """)
    if any((
        orphan_sources,
        dangling_card_parents,
        dangling_library_parents,
        orphan_tags,
    )):
        logger.warning(
            "0006 detached-root reconciliation: found %d orphan card_source "
            "rows, %d dangling parent-card references, %d dangling library "
            "references, and %d orphan card_tag rows; applying the declared "
            "CASCADE/SET NULL semantics",
            orphan_sources,
            dangling_card_parents,
            dangling_library_parents,
            orphan_tags,
        )

    # card_id -> card has ON DELETE CASCADE: an edge without its card
    # is dead association data, not a recoverable card.
    result = bind.execute(text("""
        DELETE FROM card_source
        WHERE NOT EXISTS (
            SELECT 1 FROM card WHERE card.id = card_source.card_id
        )
    """))
    if result.rowcount:
        logger.warning("0006 removed %d orphan card_source rows", result.rowcount)

    # Both parent references declare ON DELETE SET NULL. SQLite databases
    # created before FK enforcement was enabled may retain their dangling
    # values; normalize those exactly as the declared action specifies.
    result = bind.execute(text("""
        UPDATE card_source
        SET card_source_id = NULL
        WHERE card_source_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM card parent
              WHERE parent.id = card_source.card_source_id
          )
    """))
    if result.rowcount:
        logger.warning(
            "0006 detached %d cards with missing parent-card references",
            result.rowcount,
        )
    result = bind.execute(text("""
        UPDATE card_source
        SET game_source_id = NULL
        WHERE game_source_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM game_source source
              WHERE source.id = card_source.game_source_id
          )
    """))
    if result.rowcount:
        logger.warning(
            "0006 detached %d cards with missing library references",
            result.rowcount,
        )

    # card_tag has ON DELETE CASCADE from both card and tag.
    result = bind.execute(text("""
        DELETE FROM card_tag
        WHERE NOT EXISTS (
            SELECT 1 FROM card WHERE card.id = card_tag.card_id
        )
        OR NOT EXISTS (
            SELECT 1 FROM tag WHERE tag.id = card_tag.tag_id
        )
    """))
    if result.rowcount:
        logger.warning("0006 removed %d orphan card_tag rows", result.rowcount)

    # A source edge may never cross tenant boundaries. A non-null
    # reference that resolves to another tenant is not an orphan and
    # must not be silently detached or imported.
    cross_tenant = bind.execute(text("""
        SELECT card_source.id
        FROM card_source
        JOIN card child ON child.id = card_source.card_id
        LEFT JOIN card parent ON parent.id = card_source.card_source_id
        LEFT JOIN game_source source ON source.id = card_source.game_source_id
        WHERE (
            parent.id IS NOT NULL AND parent.user_id <> child.user_id
        ) OR (
            source.id IS NOT NULL AND source.user_id <> child.user_id
        )
        LIMIT 5
    """)).fetchall()
    if cross_tenant:
        raise RuntimeError(
            "card_source contains cross-tenant source references; "
            f"sample edge IDs: {[row[0] for row in cross_tenant]}"
        )

    # foreign_key_check covers the whole database. Do not silently hide
    # unrelated pre-existing violations: fail closed with the table,
    # rowid, referenced table, and FK ordinal so an operator can repair
    # the affected relationship explicitly. The known card_source and
    # card_tag violations above have already been reconciled.
    if bind.dialect.name == "sqlite":
        violations = bind.execute(text("PRAGMA foreign_key_check")).fetchmany(10)
        if violations:
            sample = [tuple(row) for row in violations]
            raise RuntimeError(
                "SQLite foreign_key_check found unresolved references after "
                "0006's card-source reconciliation; each tuple is "
                "(table, rowid, parent_table, fk_index). Sample: "
                f"{sample}. Repair these unrelated references and retry."
            )

def upgrade() -> None:
    bind = op.get_bind()
    _replace_source_constraint(bind)
    _reconcile_declared_delete_actions(bind)


def downgrade() -> None:
    bind = op.get_bind()
    detached_count = bind.execute(text("""
        SELECT COUNT(*)
        FROM card_source
        WHERE card_source_id IS NULL AND game_source_id IS NULL
    """)).scalar_one()
    if detached_count:
        raise RuntimeError(
            "cannot downgrade check_at_most_one_source while detached roots "
            f"exist ({detached_count} rows); the old exact-one constraint "
            "cannot represent this persisted state"
        )

    names = _check_names(bind)
    if "check_one_source" in names:
        return
    if "check_at_most_one_source" not in names:
        raise RuntimeError(
            "card_source has neither recognized source constraint; "
            "refusing to guess the live schema state"
        )
    with op.batch_alter_table("card_source", recreate="auto") as batch:
        batch.drop_constraint("check_at_most_one_source", type_="check")
        batch.create_check_constraint(
            "check_one_source",
            "(card_source_id IS NOT NULL AND game_source_id IS NULL) OR "
            "(card_source_id IS NULL AND game_source_id IS NOT NULL)",
        )
