"""backend/tests/integration/repositories/test_backup_export_repository.py

Adapter integration tests for schema identity extraction from the live database.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from domain.backup_archive import AlembicSchemaIdentity, UnversionedSchemaIdentity
from repositories.backup_export_repository import schema_identity

pytestmark = pytest.mark.integration


async def test_schema_identity_is_unversioned_when_version_table_is_absent(
    async_session: AsyncSession,
) -> None:
    identity = await schema_identity(async_session)

    assert identity == UnversionedSchemaIdentity(
        kind="unversioned",
        reason="alembic_version table is absent",
    )


async def test_schema_identity_is_unversioned_when_version_table_is_empty(
    async_session: AsyncSession,
) -> None:
    await async_session.execute(
        text(
            "CREATE TABLE alembic_version "
            "(version_num VARCHAR(32) NOT NULL)"
        )
    )

    identity = await schema_identity(async_session)

    assert identity == UnversionedSchemaIdentity(
        kind="unversioned",
        reason="alembic_version has no current revision",
    )


async def test_schema_identity_returns_the_single_alembic_revision(
    async_session: AsyncSession,
) -> None:
    revision = "0006_detached_card_roots"
    await async_session.execute(
        text(
            "CREATE TABLE alembic_version "
            "(version_num VARCHAR(32) NOT NULL)"
        )
    )
    await async_session.execute(
        text(
            "INSERT INTO alembic_version (version_num) "
            "VALUES (:revision)"
        ),
        {"revision": revision},
    )

    identity = await schema_identity(async_session)

    assert identity == AlembicSchemaIdentity(
        kind="alembic",
        revision=revision,
    )
