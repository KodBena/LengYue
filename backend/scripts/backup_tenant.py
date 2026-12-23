"""scripts/backup_tenant.py

Resolve the tenant identity required by the backup/restore workflows.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.schema import users


async def user_id_for_username(session: AsyncSession, username: str) -> int:
    result = await session.scalar(
        select(users.c.id).where(users.c.username == username)
    )
    if result is None:
        raise ValueError(
            f"user {username!r} does not exist in this database; "
            "authenticate once or pass the correct --username"
        )
    return int(result)



