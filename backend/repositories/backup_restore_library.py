"""repositories/backup_restore_library.py

Replace the tenant's Library persistence unit and apply the validated
preserve-or-replace Cards relationship mode.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from datetime import datetime
from typing import TypedDict
from uuid import UUID

from sqlalchemy import bindparam, delete, insert, update
from sqlalchemy.exc import IntegrityError

from db.schema import card_source, game_source
from domain.backup_restore import ValidatedArchiveUnits
from domain.json_types import JsonObject
from repositories.backup_restore_roots import (
    ExplicitlyDetachedLibraryRoot,
    LibraryRestoreCardMode,
    LibraryRootReference,
    MatchedLibraryRoot,
    PreserveExistingCards,
    ReplaceCardsFromArchive,
    assert_library_root_plan_matches,
    assert_library_root_plan_targets,
    existing_library_root_rows,
)
from repositories.backup_restore_support import (
    IsolatedBatchIntegrityFailure,
    diagnose_batch_integrity_failure,
    position_id_for_snapshot,
    position_ids_for_snapshots,
    reject_cross_tenant_card_dependants,
)
from repositories.backup_restore_transaction import RestoreTransactionSession
from repositories.display_counters import (
    DisplayCounterRestore,
    restore_display_counters,
)


class _LibraryGameSourceInsertRow(TypedDict):
    position_id: int | None
    user_id: int
    player_white: str | None
    player_black: str | None
    raw_content: str | None
    description: str | None
    client_game_id: UUID
    created_at: datetime | None
    date: str | None
    result: str | None
    ruleset: str | None
    board_size: int | None
    metadata_extra: JsonObject | None
    display_ordinal: int


class _ExistingLibraryRootUpdateRow(TypedDict):
    _restore_card_id: int
    _restore_game_source_id: int | None
    _restore_is_primary_source: bool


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
    await reject_cross_tenant_card_dependants(
        session, user_id, cards=False, library=True,
    )

    existing_links: list[tuple[int, UUID, UUID, bool]] = []
    if isinstance(card_mode, PreserveExistingCards):
        existing_root_plan = card_mode.library_root_plan
        existing_links = await existing_library_root_rows(session, user_id)
        assert_library_root_plan_matches(
            existing_root_plan,
            (
                LibraryRootReference(card_public_id, client_game_id)
                for _, card_public_id, client_game_id, _ in existing_links
            ),
        )
        assert_library_root_plan_targets(
            existing_root_plan,
            archive_unit.client_game_ids,
        )
    elif not isinstance(card_mode, ReplaceCardsFromArchive):
        raise TypeError(
            f"unhandled Library restore card mode: {type(card_mode).__name__}"
        )

    # FK enforcement applies ON DELETE SET NULL to current root links.
    await session.execute(delete(game_source).where(game_source.c.user_id == user_id))

    position_ids = await position_ids_for_snapshots(
        session, (item.position for item in snapshots),
    )
    game_rows: list[_LibraryGameSourceInsertRow] = [
        {
            "position_id": position_id_for_snapshot(item.position, position_ids),
            "user_id": user_id,
            "player_white": item.player_white,
            "player_black": item.player_black,
            "raw_content": item.raw_content,
            "description": item.description,
            "client_game_id": item.client_game_id,
            "created_at": item.created_at,
            "date": item.date,
            "result": item.result,
            "ruleset": item.ruleset,
            "board_size": item.board_size,
            "metadata_extra": item.metadata_extra,
            "display_ordinal": item.display_ordinal,
        }
        for item in snapshots
    ]
    game_ids: dict[UUID, int] = {}
    if game_rows:
        try:
            async with session.begin_nested():
                game_result = await session.execute(
                    insert(game_source).returning(
                        game_source.c.id, game_source.c.client_game_id,
                    ),
                    game_rows,
                )
        except IntegrityError as error:
            diagnosis = await diagnose_batch_integrity_failure(
                session,
                insert(game_source),
                game_rows,
                identity_of=lambda row: row["client_game_id"],
            )
            if isinstance(diagnosis, IsolatedBatchIntegrityFailure):
                raise RuntimeError(
                    "Library batch insert rejected archived client_game_id "
                    f"{diagnosis.identity} at batch row {diagnosis.row_index}"
                ) from error
            sample_ids = sorted(str(item) for item in diagnosis.sample_identities)
            raise RuntimeError(
                "Library batch insert violated a database constraint; "
                "row-level diagnosis could not isolate one archived client_game_id "
                f"(sample: {sample_ids!r})"
            ) from error
        game_ids = {
            row.client_game_id: int(row.id) for row in game_result
        }
    if game_ids.keys() != archive_unit.client_game_ids:
        missing_client_game_ids = (
            archive_unit.client_game_ids - game_ids.keys()
        )
        raise RuntimeError(
            "Library batch insert did not return every archived client_game_id; "
            f"missing {len(missing_client_game_ids)} "
            f"(sample: {sorted(str(item) for item in missing_client_game_ids)[:5]!r})"
        )

    if isinstance(card_mode, PreserveExistingCards):
        existing_root_plan = card_mode.library_root_plan
        root_updates: list[_ExistingLibraryRootUpdateRow] = []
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
            root_updates.append({
                "_restore_card_id": card_id,
                "_restore_game_source_id": new_game_id,
                "_restore_is_primary_source": is_primary_source,
            })

        if root_updates:
            await session.execute(
                update(card_source)
                .where(
                    card_source.c.card_id == bindparam("_restore_card_id")
                )
                .values(
                    card_source_id=None,
                    game_source_id=bindparam("_restore_game_source_id"),
                    is_primary_source=bindparam("_restore_is_primary_source"),
                ),
                root_updates,
            )

    await restore_display_counters(
        session,
        user_id=user_id,
        values=DisplayCounterRestore(next_game_ordinal=metadata.next_game_ordinal),
    )
    return game_ids


