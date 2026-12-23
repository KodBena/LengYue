"""repositories/backup_restore_cards.py

Replace one tenant's Cards persistence unit under a validated archive and
precomputed Library-root relationship plan.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from typing import assert_never
from uuid import UUID

from sqlalchemy import delete, insert, select, update

from db.schema import card, card_source, card_tag, documents, tag
from domain.backup_archive import (
    BranchSource,
    DetachedRootSource,
    LibraryRootSource,
)
from domain.backup_restore import ValidatedArchiveUnits
from domain.workspace_document_contract import (
    RuntimeWorkspaceDocument,
    decode_runtime_workspace_document,
    workspace_document_to_json_object,
)
from domain.workspace_card_ids import (
    remap_workspace_card_ids,
    workspace_card_id_references,
)
from repositories.backup_restore_roots import (
    ExplicitlyDetachedLibraryRoot,
    LibraryRootRestorePlan,
    MatchedLibraryRoot,
    _assert_library_root_plan_matches,
    _assert_library_root_plan_targets,
    archive_library_root_references,
)
from repositories.backup_restore_support import (
    _library_id_map,
    _position_id_for_snapshot,
    _reject_cross_tenant_card_dependants,
)
from repositories.backup_restore_transaction import RestoreTransactionSession
from repositories.display_counters import (
    DisplayCounterRestore,
    restore_display_counters,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)


async def restore_cards(
    session: RestoreTransactionSession,
    user_id: int,
    archive_units: ValidatedArchiveUnits,
    *,
    library_root_plan: LibraryRootRestorePlan,
) -> dict[UUID, int]:
    archive_unit = archive_units.require_cards()
    workspace_is_being_restored = archive_units.workspace is not None
    workspace_contract = load_workspace_document_contract()
    snapshots = archive_unit.snapshots
    metadata = archive_unit.metadata
    public_ids = archive_unit.public_ids

    # When Workspace is not selected, its live numeric CardIds still need
    # rebinding before replacement of Cards. Preflight every reference before
    # deleting anything, so missing cards cannot silently point elsewhere.
    current_id_to_public_id: dict[int, UUID] = {}
    active_workspace_data: RuntimeWorkspaceDocument | None = None
    if not workspace_is_being_restored:
        current_cards = (await session.execute(
            select(card.c.id, card.c.public_id).where(card.c.user_id == user_id)
        )).all()
        current_id_to_public_id = {
            int(row.id): row.public_id for row in current_cards
        }
        raw_workspace_data = await session.scalar(
            select(documents.c.data).where(
                documents.c.user_id == user_id,
                documents.c.key == workspace_contract.active_workspace_document_key,
            )
        )
        if raw_workspace_data is not None:
            active_workspace_data = decode_runtime_workspace_document(raw_workspace_data)
            references = workspace_card_id_references(
                active_workspace_data, contract=workspace_contract,
            )
            unknown_current_ids = set(references) - current_id_to_public_id.keys()
            if unknown_current_ids:
                raise ValueError(
                    "current Workspace references cards absent from the target "
                    f"Cards table: {sorted(unknown_current_ids)[:10]}"
                )
            missing_archive_cards = {
                current_id_to_public_id[source_id] for source_id in references
            } - public_ids
            if missing_archive_cards:
                raise ValueError(
                    "Cards-only restore would remove cards still referenced by "
                    "the active Workspace; include Workspace in the restore or "
                    "use an archive containing those cards. Missing public IDs: "
                    f"{sorted(str(item) for item in missing_archive_cards)[:10]}"
                )

    await _reject_cross_tenant_card_dependants(
        session, user_id, cards=True, library=False,
    )
    foreign_public_ids = (
        await session.scalars(
            select(card.c.public_id).where(
                card.c.public_id.in_(public_ids),
                card.c.user_id != user_id,
            )
        )
    ).all()
    if foreign_public_ids:
        raise ValueError(
            "Cards unit contains public_id values already owned by another tenant; "
            f"sample IDs: {foreign_public_ids[:5]}"
        )
    library_ids = await _library_id_map(session, user_id)
    _assert_library_root_plan_matches(
        library_root_plan, archive_library_root_references(archive_units),
    )
    _assert_library_root_plan_targets(library_root_plan, library_ids.keys())

    await session.execute(delete(card).where(card.c.user_id == user_id))

    card_ids: dict[UUID, int] = {}
    for item in snapshots:
        position_id = await _position_id_for_snapshot(session, item.position)
        result = await session.execute(
            insert(card).values(
                num_moves=item.num_moves, alpha=item.alpha, beta=item.beta,
                t=item.t, last_reviewed_at=item.last_reviewed_at,
                num_reviews=item.num_reviews, suspended=item.suspended,
                user_id=user_id, creation_date=item.creation_date,
                grading_parameter=item.grading_parameter,
                normalized_position_id=position_id,
                public_id=item.public_id, display_ordinal=item.display_ordinal,
            ).returning(card.c.id)
        )
        card_ids[item.public_id] = int(result.scalar_one())

    if active_workspace_data is not None:
        remapped_workspace = remap_workspace_card_ids(
            active_workspace_data,
            current_id_to_public_id,
            {public_id: card_id for public_id, card_id in card_ids.items()},
            contract=workspace_contract,
        )
        await session.execute(
            update(documents)
            .where(
                documents.c.user_id == user_id,
                documents.c.key == workspace_contract.active_workspace_document_key,
            )
            .values(data=workspace_document_to_json_object(remapped_workspace))
        )

    for item in snapshots:
        source = item.source
        parent_id = None
        game_id = None
        if isinstance(source, BranchSource):
            parent_id = card_ids[source.parent_public_id]
        elif isinstance(source, LibraryRootSource):
            disposition = library_root_plan.dispositions[item.public_id]
            if isinstance(disposition, MatchedLibraryRoot):
                game_id = library_ids[disposition.client_game_id]
            elif isinstance(disposition, ExplicitlyDetachedLibraryRoot):
                game_id = None
            else:
                raise TypeError(
                    f"unhandled Library-root disposition: {type(disposition).__name__}"
                )
        elif not isinstance(source, DetachedRootSource):
            assert_never(source)
        await session.execute(insert(card_source).values(
            card_id=card_ids[item.public_id],
            card_source_id=parent_id,
            game_source_id=game_id,
            is_primary_source=source.is_primary_source,
            created_at=source.created_at,
        ))

    for item in snapshots:
        card_id = card_ids[item.public_id]
        for name in item.tags:
            tag_id = await session.scalar(
                select(tag.c.id).where(tag.c.name == name)
            )
            if tag_id is None:
                tag_id = (
                    await session.execute(
                        insert(tag).values(name=name).returning(tag.c.id)
                    )
                ).scalar_one()
            await session.execute(insert(card_tag).values(
                card_id=card_id, tag_id=int(tag_id),
            ))

    await restore_display_counters(
        session,
        user_id=user_id,
        values=DisplayCounterRestore(next_card_ordinal=metadata.next_card_ordinal),
    )
    return card_ids


