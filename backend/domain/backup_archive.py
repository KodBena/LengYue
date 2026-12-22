"""Typed, versioned archive contract for durable study state.

This module is deliberately independent of SQLAlchemy and filesystem I/O.
The discriminated unions are the archive's semantic authority; adapters
translate database-local identifiers into stable archive references.
"""
from __future__ import annotations

from collections.abc import Mapping
from copy import deepcopy
from datetime import datetime
import hashlib
from pathlib import PurePosixPath
from typing import Any, Annotated, Literal, Union
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from domain.workspace_document_contract import WorkspaceDocumentKey


UnitName = Literal["cards", "library", "workspace", "analysis"]

class ArchiveModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class BranchBuildIdentity(ArchiveModel):
    kind: Literal["branch"]
    branch: str = Field(min_length=1)
    commit: str = Field(pattern=r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
    dirty: bool

    @model_validator(mode="after")
    def valid_branch_name(self) -> "BranchBuildIdentity":
        if self.branch.strip() != self.branch or any(
            character in self.branch for character in "\r\n"
        ):
            raise ValueError("branch must be a non-empty, unpadded single line")
        return self


class DetachedBuildIdentity(ArchiveModel):
    kind: Literal["detached"]
    commit: str = Field(pattern=r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
    dirty: bool


class UnknownBuildIdentity(ArchiveModel):
    kind: Literal["unknown"]
    reason: str = Field(min_length=1)


BuildIdentity = Annotated[
    Union[BranchBuildIdentity, DetachedBuildIdentity, UnknownBuildIdentity],
    Field(discriminator="kind"),
]


class AlembicSchemaIdentity(ArchiveModel):
    kind: Literal["alembic"]
    revision: str = Field(min_length=1)


class UnversionedSchemaIdentity(ArchiveModel):
    kind: Literal["unversioned"]
    reason: str = Field(min_length=1)


BackendSchemaIdentity = Annotated[
    Union[AlembicSchemaIdentity, UnversionedSchemaIdentity],
    Field(discriminator="kind"),
]


class ArchiveEntry(ArchiveModel):
    unit: UnitName
    path: str
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    byte_size: int = Field(ge=0)
    record_count: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def safe_archive_path(self) -> "ArchiveEntry":
        path = PurePosixPath(self.path)
        if path.is_absolute() or not path.parts or any(
            part in {"", ".", ".."} for part in path.parts
        ):
            raise ValueError(f"unsafe archive entry path: {self.path!r}")
        return self


class IncludedUnit(ArchiveModel):
    state: Literal["included"]
    record_count: int = Field(ge=0)
    entries: tuple[ArchiveEntry, ...]


class ExcludedUnit(ArchiveModel):
    state: Literal["excluded"]
    reason: Literal["not-selected"]


UnitState = Annotated[
    Union[IncludedUnit, ExcludedUnit],
    Field(discriminator="state"),
]


class BackupManifest(ArchiveModel):
    archive_format: Literal["lengyue.study-backup"]
    archive_version: Literal[1]
    created_at: datetime
    source_code: BuildIdentity
    backend_schema: BackendSchemaIdentity
    workspace_code_schema_version: int | None = Field(default=None, ge=1)
    workspace_schema_versions: dict[str, int | None]
    units: dict[UnitName, UnitState]

    @model_validator(mode="after")
    def all_units_are_explicit(self) -> "BackupManifest":
        expected = {"cards", "library", "workspace", "analysis"}
        actual = set(self.units)
        if actual != expected:
            raise ValueError(
                "manifest must explicitly declare every persistence unit; "
                f"missing={sorted(expected - actual)}, "
                f"unknown={sorted(actual - expected)}"
            )
        seen_paths: set[str] = set()
        workspace_state = self.units["workspace"]
        if isinstance(workspace_state, IncludedUnit):
            if self.workspace_code_schema_version is None:
                raise ValueError(
                    "included Workspace requires workspace_code_schema_version"
                )
        else:
            if self.workspace_code_schema_version is not None:
                raise ValueError(
                    "excluded Workspace must not claim a workspace code schema version"
                )
            if self.workspace_schema_versions:
                raise ValueError(
                    "excluded Workspace must not declare document schema versions"
                )

        if any(
            version is not None and version < 1
            for version in self.workspace_schema_versions.values()
        ):
            raise ValueError("workspace document schema versions must be positive")

        for name, state in self.units.items():
            if isinstance(state, IncludedUnit):
                for entry in state.entries:
                    if entry.unit != name:
                        raise ValueError(
                            f"entry {entry.path!r} belongs to {entry.unit!r}, "
                            f"not its manifest unit {name!r}"
                        )
                    if entry.path in seen_paths:
                        raise ValueError(f"duplicate archive path: {entry.path}")
                    seen_paths.add(entry.path)
        return self


class PositionSnapshot(ArchiveModel):
    content_hash: str = Field(pattern=r"^[0-9a-f]{64}$")
    canonical_content: str

    @model_validator(mode="after")
    def content_matches_hash(self) -> "PositionSnapshot":
        actual = hashlib.sha256(self.canonical_content.encode("utf-8")).hexdigest()
        if actual != self.content_hash:
            raise ValueError("normalized position content_hash does not match content")
        return self


class BranchSource(ArchiveModel):
    kind: Literal["branch"]
    parent_public_id: UUID
    is_primary_source: bool
    created_at: datetime | None


class LibraryRootSource(ArchiveModel):
    kind: Literal["library_root"]
    client_game_id: UUID
    is_primary_source: bool
    created_at: datetime | None


class DetachedRootSource(ArchiveModel):
    kind: Literal["detached_root"]
    is_primary_source: bool
    created_at: datetime | None


CardSourceSnapshot = Annotated[
    Union[BranchSource, LibraryRootSource, DetachedRootSource],
    Field(discriminator="kind"),
]


class CardSnapshot(ArchiveModel):
    public_id: UUID
    num_moves: int
    alpha: float
    beta: float
    t: float
    last_reviewed_at: datetime | None
    num_reviews: int | None
    suspended: bool | None
    creation_date: datetime | None
    grading_parameter: dict[str, Any] | None
    position: PositionSnapshot | None
    display_ordinal: int
    source: CardSourceSnapshot
    tags: tuple[str, ...]

    @model_validator(mode="after")
    def unique_nonempty_tags(self) -> "CardSnapshot":
        if len(set(self.tags)) != len(self.tags):
            raise ValueError("card tags must be unique")
        if any(not name.strip() for name in self.tags):
            raise ValueError("card tags must be non-empty")
        return self


class LibrarySnapshot(ArchiveModel):
    client_game_id: UUID
    position: PositionSnapshot | None
    player_white: str | None
    player_black: str | None
    raw_content: str | None
    description: str | None
    created_at: datetime | None
    date: str | None
    result: str | None
    ruleset: str | None
    board_size: int | None
    metadata_extra: dict[str, Any] | None
    display_ordinal: int


class WorkspaceUnitMetadata(ArchiveModel):
    # The archived active workspace stores stable public UUIDs rather than
    # database-local CardIds. This list closes the reference set even when
    # Cards is excluded, allowing Workspace-only restore to validate its
    # targets against the existing tenant.
    card_public_ids: tuple[UUID, ...]

    @model_validator(mode="after")
    def unique_card_public_ids(self) -> "WorkspaceUnitMetadata":
        if len(set(self.card_public_ids)) != len(self.card_public_ids):
            raise ValueError("Workspace metadata contains duplicate card public IDs")
        return self


class WorkspaceDocumentSnapshot(ArchiveModel):
    key: str = Field(min_length=1)
    data: dict[str, Any]
    updated_at: datetime | None


class AnalysisBundleSnapshot(ArchiveModel):
    board_id: UUID
    scheme: str = Field(min_length=1)
    payload_path: str
    record_count: int = Field(ge=0)
    byte_size: int = Field(ge=0)
    format_descriptor: dict[str, Any] | None
    uncompressed_byte_size: int | None = Field(default=None, ge=0)
    updated_at: datetime

    @model_validator(mode="after")
    def payload_path_identifies_board(self) -> "AnalysisBundleSnapshot":
        expected = f"units/analysis/{self.board_id}.bin"
        if self.payload_path != expected:
            raise ValueError(
                f"analysis payload path must be {expected!r}, "
                f"not {self.payload_path!r}"
            )
        return self


class CardsUnitMetadata(ArchiveModel):
    next_card_ordinal: int = Field(ge=0)


class LibraryUnitMetadata(ArchiveModel):
    next_game_ordinal: int = Field(ge=0)



def workspace_card_id_references(data: Mapping[str, Any]) -> tuple[int, ...]:
    """Return every persisted numeric CardId owned by the active workspace.

    The current GlobalStore wire schema has two such owners:
    BoardState.sourceCardId, and ReviewSessionData.queue plus its two
    grind-tracking lists. Card-tree expansion keys use CardPublicId and
    therefore do not participate in this numeric-ID remapping.
    """
    references: list[int] = []

    def card_id(value: object, location: str) -> int:
        if type(value) is not int or value <= 0:
            raise ValueError(
                f"workspace CardId at {location} must be a positive integer"
            )
        return value

    boards = data.get("boards", [])
    if not isinstance(boards, list):
        raise ValueError("workspace boards must be an array")
    for index, board in enumerate(boards):
        if not isinstance(board, dict):
            raise ValueError(f"workspace boards[{index}] must be an object")
        source_card_id = board.get("sourceCardId")
        if source_card_id is not None:
            references.append(card_id(source_card_id, f"boards[{index}].sourceCardId"))

    session = data.get("session", {})
    if not isinstance(session, dict):
        raise ValueError("workspace session must be an object")
    reviews = session.get("reviews", {})
    if not isinstance(reviews, dict):
        raise ValueError("workspace session.reviews must be an object")
    for board_id, review in reviews.items():
        if not isinstance(review, dict):
            raise ValueError(f"workspace review {board_id!r} must be an object")
        for field in ("queue", "grindReviewedCardIds", "grindPendingCardIds"):
            values = review.get(field, [])
            if not isinstance(values, list):
                raise ValueError(
                    f"workspace review {board_id!r}.{field} must be an array"
                )
            references.extend(
                card_id(value, f"session.reviews[{board_id!r}].{field}[{index}]")
                for index, value in enumerate(values)
            )
    return tuple(references)


def remap_workspace_card_ids(
    data: dict[str, Any],
    source_database_id_to_public_id: Mapping[int, UUID],
    target_public_id_to_database_id: Mapping[UUID, int],
) -> dict[str, Any]:
    """Rebind persisted numeric CardIds through stable CardPublicId identity.

    Fail closed if any source ID is unknown or its stable card identity is
    absent from the target tenant. Retaining an old number could silently
    bind the workspace to an unrelated card after SQLite reuses that ID.
    """
    remapped = deepcopy(data)

    def target_id(value: object, location: str) -> int:
        if type(value) is not int or value <= 0:
            raise ValueError(
                f"workspace CardId at {location} must be a positive integer"
            )
        public_id = source_database_id_to_public_id.get(value)
        if public_id is None:
            raise ValueError(
                f"workspace CardId {value} at {location} has no archived identity"
            )
        target_id_value = target_public_id_to_database_id.get(public_id)
        if target_id_value is None:
            raise ValueError(
                f"workspace card {public_id} referenced at {location} "
                "is absent from the target tenant"
            )
        return target_id_value

    boards = remapped.get("boards", [])
    if not isinstance(boards, list):
        raise ValueError("workspace boards must be an array")
    for index, board in enumerate(boards):
        if not isinstance(board, dict):
            raise ValueError(f"workspace boards[{index}] must be an object")
        source_card_id = board.get("sourceCardId")
        if source_card_id is not None:
            board["sourceCardId"] = target_id(
                source_card_id, f"boards[{index}].sourceCardId",
            )

    session = remapped.get("session", {})
    if not isinstance(session, dict):
        raise ValueError("workspace session must be an object")
    reviews = session.get("reviews", {})
    if not isinstance(reviews, dict):
        raise ValueError("workspace session.reviews must be an object")
    for board_id, review in reviews.items():
        if not isinstance(review, dict):
            raise ValueError(f"workspace review {board_id!r} must be an object")
        for field in ("queue", "grindReviewedCardIds", "grindPendingCardIds"):
            values = review.get(field, [])
            if not isinstance(values, list):
                raise ValueError(
                    f"workspace review {board_id!r}.{field} must be an array"
                )
            review[field] = [
                target_id(
                    value,
                    f"session.reviews[{board_id!r}].{field}[{index}]",
                )
                for index, value in enumerate(values)
            ]
    return remapped



class StaleWorkspaceCardReferenceError(ValueError):
    """A persisted Workspace CardId does not identify a Card in this tenant.

    Keep the integrity refusal typed and carry the precise document path so
    the export boundary can explain the failure without guessing which
    Workspace reference needs repair.
    """

    card_id: int
    location: str
    workspace_document_key: WorkspaceDocumentKey

    def __init__(
        self,
        card_id: int,
        location: str,
        workspace_document_key: WorkspaceDocumentKey,
    ) -> None:
        self.card_id = card_id
        self.location = location
        self.workspace_document_key = workspace_document_key
        super().__init__(
            f"workspace CardId {card_id} at {location} has no card identity "
            "in this tenant; refusing to write an incomplete backup. "
            f"Repair the active Workspace document ({workspace_document_key}): "
            "remove this reference if "
            "the Card was deleted intentionally, or restore/create the intended "
            "Card in this tenant and update the reference to that Card's ID. "
            "The affected reference fields are boards[*].sourceCardId and "
            "session.reviews[*].queue / grindReviewedCardIds / "
            "grindPendingCardIds. Save the Workspace and retry the export. "
            "Do not substitute an unrelated numeric CardId. To back up the "
            "other units while repairing Workspace, run from backend/: "
            "python scripts/backup_restore.py export --unit cards --unit "
            "library --unit analysis (this deliberately excludes Workspace)."
        )


def archive_workspace_card_ids(
    data: dict[str, Any],
    source_database_id_to_public_id: Mapping[int, UUID],
    *,
    workspace_document_key: WorkspaceDocumentKey,
) -> tuple[dict[str, Any], tuple[UUID, ...]]:
    """Replace runtime numeric CardIds with stable UUID strings in an archive.

    Raises StaleWorkspaceCardReferenceError with the exact Workspace path and
    operator repair guidance when a referenced Card is absent from this tenant.
    """
    archived = deepcopy(data)
    referenced: list[UUID] = []

    def public_id(value: object, location: str) -> str:
        if type(value) is not int or value <= 0:
            raise ValueError(
                f"workspace CardId at {location} must be a positive integer"
            )
        stable_id = source_database_id_to_public_id.get(value)
        if stable_id is None:
            raise StaleWorkspaceCardReferenceError(
                value, location, workspace_document_key,
            )
        referenced.append(stable_id)
        return str(stable_id)

    boards = archived.get("boards", [])
    if not isinstance(boards, list):
        raise ValueError("workspace boards must be an array")
    for index, board in enumerate(boards):
        if not isinstance(board, dict):
            raise ValueError(f"workspace boards[{index}] must be an object")
        source_card_id = board.get("sourceCardId")
        if source_card_id is not None:
            board["sourceCardId"] = public_id(
                source_card_id, f"boards[{index}].sourceCardId",
            )

    session = archived.get("session", {})
    if not isinstance(session, dict):
        raise ValueError("workspace session must be an object")
    reviews = session.get("reviews", {})
    if not isinstance(reviews, dict):
        raise ValueError("workspace session.reviews must be an object")
    for board_id, review in reviews.items():
        if not isinstance(review, dict):
            raise ValueError(f"workspace review {board_id!r} must be an object")
        for field in ("queue", "grindReviewedCardIds", "grindPendingCardIds"):
            values = review.get(field, [])
            if not isinstance(values, list):
                raise ValueError(
                    f"workspace review {board_id!r}.{field} must be an array"
                )
            review[field] = [
                public_id(
                    value,
                    f"session.reviews[{board_id!r}].{field}[{index}]",
                )
                for index, value in enumerate(values)
            ]
    return archived, tuple(dict.fromkeys(referenced))


def workspace_card_public_id_references(
    data: Mapping[str, Any],
) -> tuple[UUID, ...]:
    """Read stable card UUID references from the archived workspace shape."""
    references: list[UUID] = []

    def public_id(value: object, location: str) -> UUID:
        if not isinstance(value, str):
            raise ValueError(
                f"archived Workspace card identity at {location} must be a UUID string"
            )
        try:
            return UUID(value)
        except ValueError as error:
            raise ValueError(
                f"archived Workspace card identity at {location} is invalid: {value!r}"
            ) from error

    boards = data.get("boards", [])
    if not isinstance(boards, list):
        raise ValueError("workspace boards must be an array")
    for index, board in enumerate(boards):
        if not isinstance(board, dict):
            raise ValueError(f"workspace boards[{index}] must be an object")
        source_card_id = board.get("sourceCardId")
        if source_card_id is not None:
            references.append(public_id(source_card_id, f"boards[{index}].sourceCardId"))

    session = data.get("session", {})
    if not isinstance(session, dict):
        raise ValueError("workspace session must be an object")
    reviews = session.get("reviews", {})
    if not isinstance(reviews, dict):
        raise ValueError("workspace session.reviews must be an object")
    for board_id, review in reviews.items():
        if not isinstance(review, dict):
            raise ValueError(f"workspace review {board_id!r} must be an object")
        for field in ("queue", "grindReviewedCardIds", "grindPendingCardIds"):
            values = review.get(field, [])
            if not isinstance(values, list):
                raise ValueError(
                    f"workspace review {board_id!r}.{field} must be an array"
                )
            references.extend(
                public_id(
                    value,
                    f"session.reviews[{board_id!r}].{field}[{index}]",
                )
                for index, value in enumerate(values)
            )
    return tuple(references)


def restore_workspace_card_ids(
    data: dict[str, Any],
    target_public_id_to_database_id: Mapping[UUID, int],
) -> dict[str, Any]:
    """Translate archived stable UUID strings into target tenant CardIds."""
    restored = deepcopy(data)

    def target_id(value: object, location: str) -> int:
        if not isinstance(value, str):
            raise ValueError(
                f"archived Workspace card identity at {location} must be a UUID string"
            )
        try:
            stable_id = UUID(value)
        except ValueError as error:
            raise ValueError(
                f"archived Workspace card identity at {location} is invalid: {value!r}"
            ) from error
        target_id_value = target_public_id_to_database_id.get(stable_id)
        if target_id_value is None:
            raise ValueError(
                f"workspace card {stable_id} referenced at {location} "
                "is absent from the target tenant"
            )
        return target_id_value

    boards = restored.get("boards", [])
    if not isinstance(boards, list):
        raise ValueError("workspace boards must be an array")
    for index, board in enumerate(boards):
        if not isinstance(board, dict):
            raise ValueError(f"workspace boards[{index}] must be an object")
        source_card_id = board.get("sourceCardId")
        if source_card_id is not None:
            board["sourceCardId"] = target_id(
                source_card_id, f"boards[{index}].sourceCardId",
            )

    session = restored.get("session", {})
    if not isinstance(session, dict):
        raise ValueError("workspace session must be an object")
    reviews = session.get("reviews", {})
    if not isinstance(reviews, dict):
        raise ValueError("workspace session.reviews must be an object")
    for board_id, review in reviews.items():
        if not isinstance(review, dict):
            raise ValueError(f"workspace review {board_id!r} must be an object")
        for field in ("queue", "grindReviewedCardIds", "grindPendingCardIds"):
            values = review.get(field, [])
            if not isinstance(values, list):
                raise ValueError(
                    f"workspace review {board_id!r}.{field} must be an array"
                )
            review[field] = [
                target_id(
                    value,
                    f"session.reviews[{board_id!r}].{field}[{index}]",
                )
                for index, value in enumerate(values)
            ]
    return restored
