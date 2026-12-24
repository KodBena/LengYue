"""tests/integration/repositories/test_backup_restore_repository.py

Restore adapter integration tests for stable Library-root lineage.

License: Public Domain (The Unlicense)
"""

from __future__ import annotations

from collections.abc import Callable
from math import ceil
import hashlib
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy import event, insert, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql.dml import Insert, Update
from sqlalchemy.sql.selectable import Select

import repositories.backup_restore_cards as backup_restore_cards
from core.database import Database
from db.schema import (
    card,
    card_source,
    card_tag,
    documents,
    game_source,
    metadata,
    normalized_position,
    tag,
    users,
)
from domain.backup_archive import (
    CardSnapshot,
    CardsUnitMetadata,
    DetachedRootSource,
    LibraryRootSource,
    LibrarySnapshot,
    LibraryUnitMetadata,
    PositionSnapshot,
    WorkspaceDocumentSnapshot,
    WorkspaceUnitMetadata,
)
from domain.backup_restore import (
    LoadedArchiveUnits,
    LoadedCardsUnit,
    LoadedLibraryUnit,
    LoadedWorkspaceUnit,
    ValidatedArchiveUnits,
    validate_archive_units,
)
from repositories.backup_restore_repository import (
    LibraryRootRestorePlan,
    LibraryRootRestorePolicy,
    PreserveExistingCards,
    ReplaceCardsFromArchive,
    RestoreTransactionSession,
    archive_library_root_references,
    build_library_root_restore_plan,
    preflight_archived_library_roots,
    preflight_existing_library_roots,
    restore_cards,
    restore_library,
    restore_transaction,
    restore_workspace,
)
from repositories.backup_restore_support import (
    IsolatedBatchIntegrityFailure,
    diagnose_batch_integrity_failure,
)
from repositories.sqlite_parameter_pages import SQLITE_IN_PARAMETER_PAGE_SIZE
from repositories.workspace_document_contract_repository import (
    active_workspace_document_key,
    load_workspace_document_contract,
)

pytestmark = pytest.mark.integration


async def _seed_user(session: AsyncSession) -> int:
    result = await session.execute(
        insert(users)
        .values(username=f"restore-{uuid4().hex}", has_password=False)
        .returning(users.c.id)
    )
    return int(result.scalar_one())


async def _seed_game(
    session: AsyncSession,
    *,
    user_id: int,
    client_game_id: UUID,
    display_ordinal: int,
) -> int:
    result = await session.execute(
        insert(game_source)
        .values(
            user_id=user_id,
            client_game_id=client_game_id,
            display_ordinal=display_ordinal,
        )
        .returning(game_source.c.id)
    )
    return int(result.scalar_one())


async def _seed_card_with_library_root(
    session: AsyncSession,
    *,
    user_id: int,
    public_id: UUID,
    game_source_id: int,
    display_ordinal: int,
) -> int:
    result = await session.execute(
        insert(card)
        .values(
            num_moves=5,
            alpha=3.0,
            beta=3.0,
            t=1.0,
            user_id=user_id,
            public_id=public_id,
            display_ordinal=display_ordinal,
        )
        .returning(card.c.id)
    )
    card_id = int(result.scalar_one())
    await session.execute(
        insert(card_source).values(
            card_id=card_id,
            game_source_id=game_source_id,
            is_primary_source=True,
        )
    )
    return card_id


def _card_snapshot(
    *,
    public_id: UUID,
    client_game_id: UUID,
    display_ordinal: int = 1,
    position: PositionSnapshot | None = None,
    tags: tuple[str, ...] = (),
) -> CardSnapshot:
    return CardSnapshot(
        public_id=public_id,
        num_moves=5,
        alpha=3.0,
        beta=3.0,
        t=1.0,
        last_reviewed_at=None,
        num_reviews=0,
        suspended=False,
        creation_date=None,
        grading_parameter=None,
        position=position,
        display_ordinal=display_ordinal,
        source=LibraryRootSource(
            kind="library_root",
            client_game_id=client_game_id,
            is_primary_source=True,
            created_at=None,
        ),
        tags=tags,
    )


def _detached_card_snapshot(*, public_id: UUID) -> CardSnapshot:
    return CardSnapshot(
        public_id=public_id,
        num_moves=5,
        alpha=3.0,
        beta=3.0,
        t=1.0,
        last_reviewed_at=None,
        num_reviews=0,
        suspended=False,
        creation_date=None,
        grading_parameter=None,
        position=None,
        display_ordinal=1,
        source=DetachedRootSource(
            kind="detached_root",
            is_primary_source=True,
            created_at=None,
        ),
        tags=(),
    )


def _library_snapshot(
    *,
    client_game_id: UUID,
    display_ordinal: int = 1,
    position: PositionSnapshot | None = None,
) -> LibrarySnapshot:
    return LibrarySnapshot(
        client_game_id=client_game_id,
        position=position,
        player_white=None,
        player_black=None,
        raw_content=None,
        description=None,
        created_at=None,
        date=None,
        result=None,
        ruleset=None,
        board_size=None,
        metadata_extra=None,
        display_ordinal=display_ordinal,
    )



def _validated_cards(
    snapshots: list[CardSnapshot], *, next_ordinal: int,
) -> ValidatedArchiveUnits:
    result = validate_archive_units(
        LoadedArchiveUnits(cards=LoadedCardsUnit(
            tuple(snapshots), CardsUnitMetadata(next_card_ordinal=next_ordinal),
        )),
        workspace_contract=load_workspace_document_contract(),
    )
    return result


def _validated_cards_and_library(
    cards: list[CardSnapshot],
    library: list[LibrarySnapshot],
) -> ValidatedArchiveUnits:
    next_card_ordinal = max(
        (item.display_ordinal for item in cards),
        default=0,
    ) + 1
    next_game_ordinal = max(
        (item.display_ordinal for item in library),
        default=0,
    ) + 1
    return validate_archive_units(
        LoadedArchiveUnits(
            cards=LoadedCardsUnit(
                tuple(cards),
                CardsUnitMetadata(next_card_ordinal=next_card_ordinal),
            ),
            library=LoadedLibraryUnit(
                tuple(library),
                LibraryUnitMetadata(next_game_ordinal=next_game_ordinal),
            ),
        ),
        workspace_contract=load_workspace_document_contract(),
    )


def _validated_library(
    snapshots: list[LibrarySnapshot], *, next_ordinal: int,
) -> ValidatedArchiveUnits:
    result = validate_archive_units(
        LoadedArchiveUnits(library=LoadedLibraryUnit(
            tuple(snapshots), LibraryUnitMetadata(next_game_ordinal=next_ordinal),
        )),
        workspace_contract=load_workspace_document_contract(),
    )
    return result


def _validated_workspace(
    snapshots: list[WorkspaceDocumentSnapshot], *, card_public_ids: tuple[UUID, ...],
) -> ValidatedArchiveUnits:
    result = validate_archive_units(
        LoadedArchiveUnits(workspace=LoadedWorkspaceUnit(
            tuple(snapshots),
            WorkspaceUnitMetadata(card_public_ids=card_public_ids),
        )),
        workspace_contract=load_workspace_document_contract(),
    )
    return result


async def _source_state(
    session: AsyncSession, public_id: UUID,
) -> tuple[int | None, int | None]:
    row = (await session.execute(
        select(card_source.c.card_source_id, card_source.c.game_source_id)
        .select_from(card_source.join(card, card_source.c.card_id == card.c.id))
        .where(card.c.public_id == public_id)
    )).one()
    return row.card_source_id, row.game_source_id


def test_library_root_restore_plan_has_no_unvalidated_public_constructor() -> None:
    constructor: Callable[..., object] = LibraryRootRestorePlan
    with pytest.raises(TypeError):
        constructor(dispositions={})


def test_library_root_restore_rejects_unknown_runtime_policy() -> None:
    builder: Callable[..., object] = build_library_root_restore_plan
    with pytest.raises(TypeError, match="unhandled Library-root restore policy"):
        builder((), (), policy="allow-detachment")


async def test_cards_only_restore_refuses_missing_library_root_before_delete(
    async_session: AsyncSession,
) -> None:
    user_id = await _seed_user(async_session)
    existing_game_id = uuid4()
    existing_game_pk = await _seed_game(
        async_session,
        user_id=user_id,
        client_game_id=existing_game_id,
        display_ordinal=1,
    )
    existing_card_public_id = uuid4()
    await _seed_card_with_library_root(
        async_session,
        user_id=user_id,
        public_id=existing_card_public_id,
        game_source_id=existing_game_pk,
        display_ordinal=1,
    )

    missing_game_id = uuid4()
    incoming = [_card_snapshot(
        public_id=uuid4(), client_game_id=missing_game_id,
    )]
    validated_incoming = _validated_cards(incoming, next_ordinal=1)
    await async_session.commit()

    async with restore_transaction(async_session) as restore_session:
        with pytest.raises(ValueError, match="allow-detached-library-roots"):
            await preflight_archived_library_roots(
                restore_session,
                user_id,
                validated_incoming,
                policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
            )

        # The refusing preflight is read-only: the current card and game survive.
        assert await restore_session.scalar(
            select(card.c.id).where(
                card.c.user_id == user_id,
                card.c.public_id == existing_card_public_id,
            )
        ) is not None
        assert await restore_session.scalar(
            select(game_source.c.id).where(
                game_source.c.user_id == user_id,
                game_source.c.client_game_id == existing_game_id,
            )
        ) is not None

        plan = await preflight_archived_library_roots(
            restore_session,
            user_id,
            validated_incoming,
            policy=LibraryRootRestorePolicy.ALLOW_DETACHMENT,
        )
        await restore_cards(
            restore_session,
            user_id,
            validated_incoming,
            library_root_plan=plan,
        )

        _, restored_game_source_id = await _source_state(
            restore_session, incoming[0].public_id,
        )
        assert restored_game_source_id is None


async def test_library_only_restore_requires_override_and_detaches_only_missing_roots(
    async_session: AsyncSession,
) -> None:
    user_id = await _seed_user(async_session)
    retained_game_id = uuid4()
    removed_game_id = uuid4()
    retained_game_pk = await _seed_game(
        async_session,
        user_id=user_id,
        client_game_id=retained_game_id,
        display_ordinal=1,
    )
    removed_game_pk = await _seed_game(
        async_session,
        user_id=user_id,
        client_game_id=removed_game_id,
        display_ordinal=2,
    )
    retained_card_public_id = uuid4()
    removed_card_public_id = uuid4()
    await _seed_card_with_library_root(
        async_session,
        user_id=user_id,
        public_id=retained_card_public_id,
        game_source_id=retained_game_pk,
        display_ordinal=1,
    )
    await _seed_card_with_library_root(
        async_session,
        user_id=user_id,
        public_id=removed_card_public_id,
        game_source_id=removed_game_pk,
        display_ordinal=2,
    )
    incoming_library = [_library_snapshot(client_game_id=retained_game_id)]
    validated_incoming_library = _validated_library(
        incoming_library, next_ordinal=1,
    )
    await async_session.commit()

    async with restore_transaction(async_session) as restore_session:
        with pytest.raises(ValueError, match="allow-detached-library-roots"):
            await preflight_existing_library_roots(
                restore_session,
                user_id,
                validated_incoming_library,
                policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
            )

        # A rejected preflight must not replace the target Library.
        assert await restore_session.scalar(
            select(game_source.c.id).where(
                game_source.c.user_id == user_id,
                game_source.c.client_game_id == removed_game_id,
            )
        ) is not None
        removed_state = await _source_state(restore_session, removed_card_public_id)
        assert removed_state[1] == removed_game_pk

        plan = await preflight_existing_library_roots(
            restore_session,
            user_id,
            validated_incoming_library,
            policy=LibraryRootRestorePolicy.ALLOW_DETACHMENT,
        )
        await restore_library(
            restore_session,
            user_id,
            validated_incoming_library,
            card_mode=PreserveExistingCards(plan),
        )

        retained_game_pk_after = await restore_session.scalar(
            select(game_source.c.id).where(
                game_source.c.user_id == user_id,
                game_source.c.client_game_id == retained_game_id,
            )
        )
        assert retained_game_pk_after is not None
        retained_state = await _source_state(restore_session, retained_card_public_id)
        assert retained_state[1] == retained_game_pk_after
        removed_state_after_restore = await _source_state(
            restore_session, removed_card_public_id,
        )
        assert removed_state_after_restore == (None, None)


async def test_cards_and_library_restore_uses_replacement_library_identity_map(
    async_session: AsyncSession,
) -> None:
    user_id = await _seed_user(async_session)
    old_game_id = uuid4()
    old_game_pk = await _seed_game(
        async_session,
        user_id=user_id,
        client_game_id=old_game_id,
        display_ordinal=1,
    )
    await _seed_card_with_library_root(
        async_session,
        user_id=user_id,
        public_id=uuid4(),
        game_source_id=old_game_pk,
        display_ordinal=1,
    )

    replacement_game_id = uuid4()
    incoming_cards = [_card_snapshot(
        public_id=uuid4(), client_game_id=replacement_game_id,
    )]
    incoming_library = [_library_snapshot(client_game_id=replacement_game_id)]
    validated_archive = _validated_cards_and_library(
        incoming_cards, incoming_library,
    )

    with pytest.raises(ValueError, match="allow-detached-library-roots"):
        build_library_root_restore_plan(
            archive_library_root_references(validated_archive),
            (),
            policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
        )

    plan = build_library_root_restore_plan(
        archive_library_root_references(validated_archive),
        (item.client_game_id for item in incoming_library),
        policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
    )
    await async_session.commit()

    # Combined replacement is deliberately Library-first. The subsequent
    # Cards insert binds directly to the new stable identity map.
    async with restore_transaction(async_session) as restore_session:
        await restore_library(
            restore_session,
            user_id,
            validated_archive,
            card_mode=ReplaceCardsFromArchive(),
        )
        await restore_cards(
            restore_session,
            user_id,
            validated_archive,
            library_root_plan=plan,
        )

        restored_game_pk = await restore_session.scalar(
            select(game_source.c.id).where(
                game_source.c.user_id == user_id,
                game_source.c.client_game_id == replacement_game_id,
            )
        )
        assert restored_game_pk is not None
        assert (await _source_state(restore_session, incoming_cards[0].public_id)) == (
            None,
            restored_game_pk,
        )


async def test_explicit_archive_detached_root_is_not_a_missing_library_reference(
    async_session: AsyncSession,
) -> None:
    user_id = await _seed_user(async_session)
    incoming = [_detached_card_snapshot(public_id=uuid4())]
    validated_incoming = _validated_cards(incoming, next_ordinal=1)
    assert archive_library_root_references(validated_incoming) == ()

    plan = build_library_root_restore_plan(
        archive_library_root_references(validated_incoming),
        (),
        policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
    )
    await async_session.commit()

    async with restore_transaction(async_session) as restore_session:
        await restore_cards(
            restore_session,
            user_id,
            validated_incoming,
            library_root_plan=plan,
        )
        restored_source_state = await _source_state(
            restore_session, incoming[0].public_id,
        )
        assert restored_source_state == (None, None)


async def test_workspace_only_restore_refuses_missing_target_card_before_deleting_documents(
    async_session: AsyncSession,
) -> None:
    user_id = await _seed_user(async_session)
    existing_documents = (
        (
            active_workspace_document_key(),
            {"boards": [], "session": {"reviews": {}}, "marker": "existing-active"},
        ),
        ("user_workspace_settings", {"marker": "existing-settings"}),
    )
    await async_session.execute(
        insert(documents),
        [
            {"key": key, "user_id": user_id, "data": data}
            for key, data in existing_documents
        ],
    )
    await async_session.commit()
    before = (
        await async_session.execute(
            select(documents.c.key, documents.c.data, documents.c.updated_at)
            .where(documents.c.user_id == user_id)
            .order_by(documents.c.key)
        )
    ).all()
    await async_session.commit()

    missing_public_id = uuid4()
    incoming_documents = [
        WorkspaceDocumentSnapshot(
            key=active_workspace_document_key(),
            data={
                "boards": [{"sourceCardId": str(missing_public_id)}],
                "session": {"reviews": {}},
            },
            updated_at=None,
        ),
        WorkspaceDocumentSnapshot(
            key="user_workspace_new",
            data={"marker": "incoming-only"},
            updated_at=None,
        ),
    ]
    validated_documents = _validated_workspace(
        incoming_documents, card_public_ids=(missing_public_id,),
    )

    # Workspace-only restore resolves stable UUIDs against the target tenant
    # before deleting any current document. The target has no matching Card.
    with pytest.raises(ValueError, match="is absent from the target tenant"):
        async with restore_transaction(async_session) as restore_session:
            await restore_workspace(
                restore_session,
                user_id,
                validated_documents,
            )

    after = (
        await async_session.execute(
            select(documents.c.key, documents.c.data, documents.c.updated_at)
            .where(documents.c.user_id == user_id)
            .order_by(documents.c.key)
        )
    ).all()
    assert after == before


async def test_restore_snapshot_rejects_cross_tenant_dependant_created_after_preflight(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    database_path = tmp_path / "restore-snapshot.db"
    uri = f"sqlite+aiosqlite:///{database_path}"
    reader_database = Database.from_uri(uri)
    writer_database = Database.from_uri(uri)
    target_public_id = uuid4()
    child_public_id = uuid4()
    replacement_public_id = uuid4()

    try:
        async with reader_database.engine.begin() as connection:
            await connection.run_sync(metadata.create_all)

        async with reader_database.session() as seed_session:
            target_user_id = await _seed_user(seed_session)
            other_user_id = await _seed_user(seed_session)
            target_result = await seed_session.execute(
                insert(card).values(
                    num_moves=5, alpha=3.0, beta=3.0, t=1.0,
                    user_id=target_user_id, public_id=target_public_id,
                    display_ordinal=1,
                ).returning(card.c.id)
            )
            target_card_id = int(target_result.scalar_one())
            child_result = await seed_session.execute(
                insert(card).values(
                    num_moves=5, alpha=3.0, beta=3.0, t=1.0,
                    user_id=other_user_id, public_id=child_public_id,
                    display_ordinal=1,
                ).returning(card.c.id)
            )
            child_card_id = int(child_result.scalar_one())
            await seed_session.commit()

        original_preflight = (
            backup_restore_cards.reject_cross_tenant_card_dependants
        )

        async def create_cross_tenant_dependant_after_preflight(
            session: RestoreTransactionSession,
            user_id: int,
            *,
            cards: bool,
            library: bool,
        ) -> None:
            await original_preflight(
                session, user_id, cards=cards, library=library,
            )
            assert cards
            async with writer_database.session() as writer_session:
                await writer_session.execute(
                    insert(card_source).values(
                        card_id=child_card_id,
                        card_source_id=target_card_id,
                        is_primary_source=True,
                    )
                )
                await writer_session.commit()

        monkeypatch.setattr(
            backup_restore_cards,
            "reject_cross_tenant_card_dependants",
            create_cross_tenant_dependant_after_preflight,
        )
        incoming = [_detached_card_snapshot(public_id=replacement_public_id)]
        validated_incoming = _validated_cards(incoming, next_ordinal=1)
        empty_library_plan = build_library_root_restore_plan(
            (),
            (),
            policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
        )

        async with reader_database.session() as restore_session:
            # The independent writer commits after the restore's tenant-bound
            # preflight. A stale SQLite read snapshot must not be promoted into
            # a write transaction that detaches another tenant's child Card.
            with pytest.raises(OperationalError):
                async with restore_transaction(restore_session) as snapshot_session:
                    await restore_cards(
                        snapshot_session,
                        target_user_id,
                        validated_incoming,
                        library_root_plan=empty_library_plan,
                    )

        async with reader_database.session() as observer:
            assert await observer.scalar(
                select(card.c.id).where(
                    card.c.user_id == target_user_id,
                    card.c.public_id == target_public_id,
                )
            ) == target_card_id
            assert await observer.scalar(
                select(card.c.id).where(
                    card.c.user_id == target_user_id,
                    card.c.public_id == replacement_public_id,
                )
            ) is None
            dependant = (
                await observer.execute(
                    select(card_source.c.card_source_id).where(
                        card_source.c.card_id == child_card_id,
                    )
                )
            ).one()
            assert dependant.card_source_id == target_card_id
    finally:
        await writer_database.dispose()
        await reader_database.dispose()





def _position_snapshot(suffix: str) -> PositionSnapshot:
    canonical_content = f"(;GM[1]FF[4]SZ[19]C[{suffix}])"
    return PositionSnapshot(
        content_hash=hashlib.sha256(canonical_content.encode("utf-8")).hexdigest(),
        canonical_content=canonical_content,
    )



async def test_restore_cards_foreign_public_id_preflight_pages_large_archives(
    async_session: AsyncSession,
) -> None:
    owner_user_id = await _seed_user(async_session)
    foreign_user_id = await _seed_user(async_session)
    client_game_id = uuid4()
    game_id = await _seed_game(
        async_session,
        user_id=foreign_user_id,
        client_game_id=client_game_id,
        display_ordinal=1,
    )
    foreign_public_id = uuid4()
    await _seed_card_with_library_root(
        async_session,
        user_id=foreign_user_id,
        public_id=foreign_public_id,
        game_source_id=game_id,
        display_ordinal=1,
    )
    await async_session.commit()

    archive_public_ids = {uuid4() for _ in range(1000)}
    archive_public_ids.add(foreign_public_id)
    async with restore_transaction(async_session) as restore_session:
        foreign_ids = await backup_restore_cards._foreign_card_public_ids(
            restore_session,
            owner_user_id,
            archive_public_ids,
        )

    assert foreign_ids == {foreign_public_id}


async def test_batch_integrity_probe_identifies_rejected_row_and_rolls_back(
    async_session: AsyncSession,
) -> None:
    await async_session.execute(insert(tag).values(name="already-taken"))
    await async_session.commit()

    diagnosis = await diagnose_batch_integrity_failure(
        async_session,
        insert(tag),
        [
            {"name": "valid-probe-before-conflict"},
            {"name": "already-taken"},
            {"name": "valid-probe-after-conflict"},
        ],
        identity_of=lambda row: row["name"],
    )

    assert isinstance(diagnosis, IsolatedBatchIntegrityFailure)
    assert diagnosis.row_index == 1
    assert diagnosis.identity == "already-taken"
    persisted_probe = await async_session.scalar(
        select(tag.c.id).where(tag.c.name == "valid-probe-before-conflict")
    )
    assert persisted_probe is None


async def test_restore_batches_all_card_library_tag_and_position_persistence(
    tmp_path: Path,
) -> None:
    database = Database.from_uri(
        f"sqlite+aiosqlite:///{tmp_path / 'restore-batch.db'}"
    )
    try:
        async with database.engine.begin() as connection:
            await connection.run_sync(metadata.create_all)

        async with database.session() as async_session:
                user_id = await _seed_user(async_session)
                client_game_ids = tuple(uuid4() for _ in range(12))
                existing_card_public_ids = tuple(uuid4() for _ in client_game_ids)
                old_game_ids: dict[UUID, int] = {}
                for ordinal, (client_game_id, public_id) in enumerate(
                    zip(client_game_ids, existing_card_public_ids, strict=True),
                    start=1,
                ):
                    old_game_ids[client_game_id] = await _seed_game(
                        async_session,
                        user_id=user_id,
                        client_game_id=client_game_id,
                        display_ordinal=ordinal,
                    )
                    await _seed_card_with_library_root(
                        async_session,
                        user_id=user_id,
                        public_id=public_id,
                        game_source_id=old_game_ids[client_game_id],
                        display_ordinal=ordinal,
                    )

                positions = tuple(_position_snapshot(f"batch-position-{index}") for index in range(5))
                incoming_library = [
                    _library_snapshot(
                        client_game_id=client_game_id,
                        display_ordinal=ordinal,
                        position=positions[ordinal % len(positions)],
                    )
                    for ordinal, client_game_id in enumerate(client_game_ids, start=1)
                ]
                card_client_ids: dict[UUID, UUID] = {}
                incoming_cards: list[CardSnapshot] = []
                for index in range(24):
                    public_id = uuid4()
                    client_game_id = client_game_ids[index % len(client_game_ids)]
                    card_client_ids[public_id] = client_game_id
                    incoming_cards.append(_card_snapshot(
                        public_id=public_id,
                        client_game_id=client_game_id,
                        display_ordinal=index + 1,
                        position=positions[index % len(positions)],
                        tags=(
                            "already-present",
                            "shared-tag",
                            f"card-tag-{index % 4}",
                        ),
                    ))
                validated_archive = _validated_cards_and_library(
                    incoming_cards, incoming_library,
                )
                await async_session.execute(insert(tag).values(name="already-present"))
                await async_session.commit()

                statements: list[tuple[str, str]] = []

                def capture_statement(
                    _connection: object,
                    _cursor: object,
                    _sql_text: str,
                    _parameters: object,
                    context: Any,
                    _executemany: bool,
                ) -> None:
                    compiled = getattr(context, "compiled", None)
                    clause = getattr(compiled, "statement", None)
                    if isinstance(clause, Insert):
                        statements.append(("insert", clause.table.name))
                    elif isinstance(clause, Update):
                        statements.append(("update", clause.table.name))
                    elif isinstance(clause, Select):
                        if any(
                            getattr(from_clause, "name", None) == "tag"
                            for from_clause in clause.get_final_froms()
                        ):
                            statements.append(("select", "tag"))

                engine = async_session.get_bind()
                event.listen(engine, "before_cursor_execute", capture_statement)
                try:
                    # Library-only replacement preserves existing Card rows and rebases
                    # their source links onto the new game_source identity map in one batch.
                    async with restore_transaction(async_session) as restore_session:
                        library_plan = await preflight_existing_library_roots(
                            restore_session,
                            user_id,
                            validated_archive,
                            policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
                        )
                        await restore_library(
                            restore_session,
                            user_id,
                            validated_archive,
                            card_mode=PreserveExistingCards(library_plan),
                        )

                    library_statements = tuple(statements)
                    statements.clear()

                    # Cards replacement inserts Card, source and association rows as
                    # batches and resolves tag/position IDs by stable keys.
                    async with restore_transaction(async_session) as restore_session:
                        card_plan = await preflight_archived_library_roots(
                            restore_session,
                            user_id,
                            validated_archive,
                            policy=LibraryRootRestorePolicy.REQUIRE_MATCHING_LIBRARY,
                        )
                        await restore_cards(
                            restore_session,
                            user_id,
                            validated_archive,
                            library_root_plan=card_plan,
                        )
                    card_statements = tuple(statements)
                finally:
                    event.remove(engine, "before_cursor_execute", capture_statement)

                def count_operation(
                    rows: tuple[tuple[str, str], ...],
                    operation: str,
                    table_name: str,
                ) -> int:
                    return rows.count((operation, table_name))

                def expected_insert_pages(row_count: int, table_name: str) -> int:
                    if row_count == 0:
                        return 0
                    dialect = engine.dialect
                    page_size = getattr(dialect, "insertmanyvalues_page_size", 1000) or 1000
                    max_parameters = getattr(dialect, "insertmanyvalues_max_parameters", None)
                    if max_parameters is not None:
                        table_width = len(metadata.tables[table_name].columns)
                        page_size = min(page_size, max(1, max_parameters // table_width))
                    return ceil(row_count / page_size)

                def assert_bounded_insert(
                    rows: tuple[tuple[str, str], ...],
                    table_name: str,
                    row_count: int,
                ) -> None:
                    count = count_operation(rows, "insert", table_name)
                    assert 1 <= count <= expected_insert_pages(row_count, table_name)

                # Count actual DBAPI executions by compiled SQLAlchemy operation
                # and table identity. The upper bound follows dialect pagination,
                # not rendered SQL or an assumption that this fixture is one page.
                unique_position_count = len({
                    item.position.content_hash
                    for item in incoming_library
                    if item.position is not None
                })
                tag_names = {name for item in incoming_cards for name in item.tags}
                new_tag_names = tag_names - {"already-present"}

                assert_bounded_insert(
                    library_statements, "normalized_position", unique_position_count,
                )
                assert_bounded_insert(
                    library_statements, "game_source", len(incoming_library),
                )
                update_count = count_operation(library_statements, "update", "card_source")
                assert 1 <= update_count <= expected_insert_pages(
                    len(existing_card_public_ids), "card_source",
                )

                assert_bounded_insert(
                    card_statements, "normalized_position", unique_position_count,
                )
                assert_bounded_insert(card_statements, "card", len(incoming_cards))
                assert_bounded_insert(
                    card_statements, "card_source", len(incoming_cards),
                )
                assert_bounded_insert(
                    card_statements, "tag", len(new_tag_names),
                )
                assert_bounded_insert(
                    card_statements,
                    "card_tag",
                    sum(len(item.tags) for item in incoming_cards),
                )
                tag_selects = count_operation(card_statements, "select", "tag")
                expected_tag_select_pages = ceil(
                    len(tag_names) / SQLITE_IN_PARAMETER_PAGE_SIZE
                )
                assert 1 <= tag_selects <= expected_tag_select_pages

                # Verify RETURNING rows were correlated by stable identities, not order.
                restored_games = {
                    row.client_game_id: int(row.id)
                    for row in (
                        await async_session.execute(
                            select(game_source.c.client_game_id, game_source.c.id)
                            .where(game_source.c.user_id == user_id)
                        )
                    )
                }
                assert set(restored_games) == set(client_game_ids)
                for item in incoming_cards:
                    assert await _source_state(async_session, item.public_id) == (
                        None,
                        restored_games[card_client_ids[item.public_id]],
                    )

                restored_tag_pairs = (
                    await async_session.execute(
                        select(card.c.public_id, tag.c.name)
                        .select_from(
                            card.join(card_tag, card_tag.c.card_id == card.c.id)
                            .join(tag, tag.c.id == card_tag.c.tag_id)
                        )
                        .where(card.c.user_id == user_id)
                    )
                ).all()
                tags_by_public_id: dict[UUID, set[str]] = {}
                for row in restored_tag_pairs:
                    tags_by_public_id.setdefault(row.public_id, set()).add(row.name)
                for item in incoming_cards:
                    assert tags_by_public_id[item.public_id] == set(item.tags)

                restored_position_rows = (
                    await async_session.execute(
                        select(card.c.public_id, normalized_position.c.canonical_content)
                        .select_from(
                            card.join(
                                normalized_position,
                                card.c.normalized_position_id == normalized_position.c.id,
                            )
                        )
                        .where(card.c.user_id == user_id)
                    )
                ).all()
                contents_by_public_id = {
                    row.public_id: row.canonical_content for row in restored_position_rows
                }
                for item in incoming_cards:
                    assert item.position is not None
                    assert contents_by_public_id[item.public_id] == item.position.canonical_content

    finally:
        await database.dispose()
