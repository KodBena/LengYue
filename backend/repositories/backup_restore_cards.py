"""repositories/backup_restore_cards.py

Replace one tenant's Cards persistence unit under a validated archive and
precomputed Library-root relationship plan.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Collection
from datetime import datetime
from typing import TypedDict, assert_never
from uuid import UUID

from sqlalchemy import delete, insert, select, update
from sqlalchemy.exc import IntegrityError

from db.schema import card, card_source, card_tag, documents
from domain.backup_archive import (
    BranchSource,
    DetachedRootSource,
    LibraryRootSource,
)
from domain.backup_restore import ValidatedArchiveUnits
from domain.json_types import JsonObject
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
    assert_library_root_plan_matches,
    assert_library_root_plan_targets,
    archive_library_root_references,
)
from repositories.backup_restore_support import (
    IsolatedBatchIntegrityFailure,
    diagnose_batch_integrity_failure,
    library_id_map,
    position_id_for_snapshot,
    position_ids_for_snapshots,
    reject_cross_tenant_card_dependants,
)
from repositories.backup_restore_transaction import RestoreTransactionSession
from repositories.display_counters import (
    DisplayCounterRestore,
    restore_display_counters,
)
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)
from repositories.sqlite_parameter_pages import sqlite_in_parameter_pages
from repositories.tag_repository import get_or_create_tag_ids_for_restore


class _CardInsertRow(TypedDict):
    num_moves: int
    alpha: float
    beta: float
    t: float
    last_reviewed_at: datetime | None
    num_reviews: int | None
    suspended: bool | None
    user_id: int
    creation_date: datetime | None
    grading_parameter: JsonObject | None
    normalized_position_id: int | None
    public_id: UUID
    display_ordinal: int


class _CardSourceInsertRow(TypedDict):
    card_id: int
    card_source_id: int | None
    game_source_id: int | None
    is_primary_source: bool
    created_at: datetime | None


class _CardTagInsertRow(TypedDict):
    card_id: int
    tag_id: int


async def _foreign_card_public_ids(
    session: RestoreTransactionSession,
    user_id: int,
    public_ids: Collection[UUID],
) -> set[UUID]:
    """Find foreign owners for archive IDs without exceeding SQLite bind limits."""
    foreign_public_ids: set[UUID] = set()
    for page in sqlite_in_parameter_pages(tuple(sorted(public_ids))):
        foreign_public_ids.update(
            (await session.scalars(
                select(card.c.public_id).where(
                    card.c.public_id.in_(page.values),
                    card.c.user_id != user_id,
                )
            )).all()
        )
    return foreign_public_ids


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

    await reject_cross_tenant_card_dependants(
        session, user_id, cards=True, library=False,
    )
    foreign_public_ids = await _foreign_card_public_ids(
        session, user_id, public_ids,
    )
    if foreign_public_ids:
        raise ValueError(
            "Cards unit contains public_id values already owned by another tenant; "
            f"sample IDs: {sorted(str(item) for item in foreign_public_ids)[:5]}"
        )
    library_ids = await library_id_map(session, user_id)
    assert_library_root_plan_matches(
        library_root_plan, archive_library_root_references(archive_units),
    )
    assert_library_root_plan_targets(library_root_plan, library_ids.keys())

    await session.execute(delete(card).where(card.c.user_id == user_id))

    position_ids = await position_ids_for_snapshots(
        session, (item.position for item in snapshots),
    )
    card_rows: list[_CardInsertRow] = [
        {
            "num_moves": item.num_moves,
            "alpha": item.alpha,
            "beta": item.beta,
            "t": item.t,
            "last_reviewed_at": item.last_reviewed_at,
            "num_reviews": item.num_reviews,
            "suspended": item.suspended,
            "user_id": user_id,
            "creation_date": item.creation_date,
            "grading_parameter": item.grading_parameter,
            "normalized_position_id": position_id_for_snapshot(
                item.position, position_ids,
            ),
            "public_id": item.public_id,
            "display_ordinal": item.display_ordinal,
        }
        for item in snapshots
    ]
    card_ids: dict[UUID, int] = {}
    if card_rows:
        try:
            async with session.begin_nested():
                card_result = await session.execute(
                    insert(card).returning(card.c.id, card.c.public_id),
                    card_rows,
                )
        except IntegrityError as error:
            diagnosis = await diagnose_batch_integrity_failure(
                session,
                insert(card),
                card_rows,
                identity_of=lambda row: row["public_id"],
            )
            if isinstance(diagnosis, IsolatedBatchIntegrityFailure):
                raise RuntimeError(
                    "Cards batch insert rejected archived public_id "
                    f"{diagnosis.identity} at batch row {diagnosis.row_index}"
                ) from error
            sample_ids = sorted(str(item) for item in diagnosis.sample_identities)
            raise RuntimeError(
                "Cards batch insert violated a database constraint; "
                "row-level diagnosis could not isolate one archived public_id "
                f"(sample: {sample_ids!r})"
            ) from error
        card_ids = {
            row.public_id: int(row.id) for row in card_result
        }
    if card_ids.keys() != public_ids:
        missing_public_ids = public_ids - card_ids.keys()
        raise RuntimeError(
            "Cards batch insert did not return every archived public ID; "
            f"missing {len(missing_public_ids)} "
            f"(sample: {sorted(str(item) for item in missing_public_ids)[:5]!r})"
        )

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

    source_rows: list[_CardSourceInsertRow] = []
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
        source_rows.append({
            "card_id": card_ids[item.public_id],
            "card_source_id": parent_id,
            "game_source_id": game_id,
            "is_primary_source": source.is_primary_source,
            "created_at": source.created_at,
        })
    if source_rows:
        await session.execute(insert(card_source), source_rows)

    tag_names = {name for item in snapshots for name in item.tags}
    tag_ids = await get_or_create_tag_ids_for_restore(session, tag_names)
    card_tag_rows: list[_CardTagInsertRow] = [
        {
            "card_id": card_ids[item.public_id],
            "tag_id": tag_ids[name],
        }
        for item in snapshots
        for name in item.tags
    ]
    if card_tag_rows:
        await session.execute(insert(card_tag), card_tag_rows)

    await restore_display_counters(
        session,
        user_id=user_id,
        values=DisplayCounterRestore(next_card_ordinal=metadata.next_card_ordinal),
    )
    return card_ids
