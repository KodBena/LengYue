"""repositories/backup_restore_workspace.py

Restore tenant Workspace documents after resolving stable archive Card UUIDs
to target-tenant database CardIds.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from sqlalchemy import delete, insert, select

from db.schema import card, documents
from domain.backup_archive import WorkspaceDocumentSnapshot
from domain.backup_restore import ValidatedArchiveUnits
from domain.json_types import JsonObject
from domain.workspace_document_contract import (
    decode_archived_workspace_document,
    workspace_document_to_json_object,
)
from domain.workspace_card_ids import restore_workspace_card_ids
from repositories.backup_restore_transaction import RestoreTransactionSession
from repositories.workspace_document_contract_repository import (
    load_workspace_document_contract,
)


async def restore_workspace(
    session: RestoreTransactionSession,
    user_id: int,
    archive_units: ValidatedArchiveUnits,
) -> None:
    archive_unit = archive_units.require_workspace()
    workspace_contract = load_workspace_document_contract()
    snapshots = archive_unit.snapshots

    target_rows = (await session.execute(
        select(card.c.id, card.c.public_id).where(card.c.user_id == user_id)
    )).all()
    target_public_id_to_id = {row.public_id: int(row.id) for row in target_rows}
    if len(target_public_id_to_id) != len(target_rows):
        raise ValueError("target tenant contains duplicate stable card public IDs")

    # The archive's active GlobalStore uses stable UUID strings; only this
    # restore boundary turns them back into the target tenant's CardIds.
    # Archive-intrinsic key/reference agreement was proved by the domain
    # validator before entering the database transaction.
    remapped: list[tuple[WorkspaceDocumentSnapshot, JsonObject]] = []
    for item in snapshots:
        data = item.data
        if item.key == workspace_contract.active_workspace_document_key:
            remapped_data = workspace_document_to_json_object(
                restore_workspace_card_ids(
                    decode_archived_workspace_document(data),
                    target_public_id_to_id,
                    contract=workspace_contract,
                )
            )
        else:
            remapped_data = data
        remapped.append((item, remapped_data))

    await session.execute(delete(documents).where(documents.c.user_id == user_id))
    for item, data in remapped:
        await session.execute(insert(documents).values(
            key=item.key, user_id=user_id, data=data, updated_at=item.updated_at,
        ))


