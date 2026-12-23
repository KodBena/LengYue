"""repositories/backup_restore_analysis.py

Restore opaque Analysis bundle payloads without changing their representation.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from collections.abc import Callable

from sqlalchemy import delete, insert

from db.schema import analysis_bundles
from domain.backup_restore import ValidatedArchiveUnits
from repositories.backup_restore_transaction import RestoreTransactionSession


async def restore_analysis(
    session: RestoreTransactionSession,
    user_id: int,
    archive_units: ValidatedArchiveUnits,
    read_payload: Callable[[str], bytes],
) -> None:
    archive_unit = archive_units.require_analysis()
    await session.execute(
        delete(analysis_bundles).where(analysis_bundles.c.user_id == user_id)
    )
    for item in archive_unit.snapshots:
        payload = read_payload(item.payload_path)
        if len(payload) != item.byte_size:
            raise ValueError(
                f"analysis bundle {item.board_id} payload size does not match byte_size"
            )
        await session.execute(insert(analysis_bundles).values(
            user_id=user_id, board_id=item.board_id, scheme=item.scheme,
            payload=payload, record_count=item.record_count,
            byte_size=item.byte_size, format_descriptor=item.format_descriptor,
            uncompressed_byte_size=item.uncompressed_byte_size,
            updated_at=item.updated_at,
        ))

