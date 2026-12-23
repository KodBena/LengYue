"""repositories/backup_restore_library.py

Replace the tenant's Library persistence unit and apply the validated
preserve-or-replace Cards relationship mode.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from uuid import UUID

from sqlalchemy import delete, insert, update

from db.schema import card_source, game_source
from domain.backup_restore import ValidatedArchiveUnits
from repositories.backup_restore_roots import (
    ExplicitlyDetachedLibraryRoot,
    LibraryRestoreCardMode,
    LibraryRootReference,
    MatchedLibraryRoot,
    PreserveExistingCards,
    ReplaceCardsFromArchive,
    _assert_library_root_plan_matches,
    _assert_library_root_plan_targets,
    _existing_library_root_rows,
)
from repositories.backup_restore_support import (
    _position_id_for_snapshot,
    _reject_cross_tenant_card_dependants,
)
from repositories.backup_restore_transaction import RestoreTransactionSession
from repositories.display_counters import (
    DisplayCounterRestore,
    restore_display_counters,
)


async def restore_library(
    session: RestoreTransactionSession,
    user_id: int,
    archive_units: ValidatedArchiveUnits,
    *,
    card_mode: LibraryRestoreCardMode,
) -> dict[UUID, int]:
    archive_unit = archive_units.require_library()
    snapshots = archive_unit.snapshots
    metadata = archive_unit.metadata
    await _reject_cross_tenant_card_dependants(
        session, user_id, cards=False, library=True,
    )

    existing_links: list[tuple[int, UUID, UUID, bool]] = []
    if isinstance(card_mode, PreserveExistingCards):
        existing_root_plan = card_mode.library_root_plan
        existing_links = await _existing_library_root_rows(session, user_id)
        _assert_library_root_plan_matches(
            existing_root_plan,
            (
                LibraryRootReference(card_public_id, client_game_id)
                for _, card_public_id, client_game_id, _ in existing_links
            ),
        )
        _assert_library_root_plan_targets(
            existing_root_plan,
            archive_unit.client_game_ids,
        )
    elif not isinstance(card_mode, ReplaceCardsFromArchive):
        raise TypeError(
            f"unhandled Library restore card mode: {type(card_mode).__name__}"
        )

    # FK enforcement applies ON DELETE SET NULL to current root links.
    await session.execute(delete(game_source).where(game_source.c.user_id == user_id))

    game_ids: dict[UUID, int] = {}
    for item in snapshots:
        position_id = await _position_id_for_snapshot(session, item.position)
        result = await session.execute(
            insert(game_source).values(
                position_id=position_id, user_id=user_id,
                player_white=item.player_white, player_black=item.player_black,
                raw_content=item.raw_content, description=item.description,
                client_game_id=item.client_game_id, created_at=item.created_at,
                date=item.date, result=item.result, ruleset=item.ruleset,
                board_size=item.board_size, metadata_extra=item.metadata_extra,
                display_ordinal=item.display_ordinal,
            ).returning(game_source.c.id)
        )
        game_ids[item.client_game_id] = int(result.scalar_one())

    if isinstance(card_mode, PreserveExistingCards):
        existing_root_plan = card_mode.library_root_plan
        for (
            card_id, card_public_id, client_game_id, is_primary_source
        ) in existing_links:
            disposition = existing_root_plan.dispositions[card_public_id]
            if isinstance(disposition, MatchedLibraryRoot):
                new_game_id: int | None = game_ids[disposition.client_game_id]
            elif isinstance(disposition, ExplicitlyDetachedLibraryRoot):
                new_game_id = None
            else:
                raise TypeError(
                    f"unhandled Library-root disposition: {type(disposition).__name__}"
                )
            await session.execute(
                update(card_source).where(card_source.c.card_id == card_id)
                .values(
                    card_source_id=None, game_source_id=new_game_id,
                    is_primary_source=is_primary_source,
                )
            )

    await restore_display_counters(
        session,
        user_id=user_id,
        values=DisplayCounterRestore(next_game_ordinal=metadata.next_game_ordinal),
    )
    return game_ids


