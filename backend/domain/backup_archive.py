"""Typed, versioned archive contract for durable study state.

This module is deliberately independent of SQLAlchemy and filesystem I/O.
The discriminated unions are the archive's semantic authority; adapters
translate database-local identifiers into stable archive references.
"""
from __future__ import annotations

from datetime import datetime
import hashlib
from pathlib import PurePosixPath
from typing import Any, Annotated, Literal, Union
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


UnitName = Literal["cards", "library", "workspace", "analysis"]

# This is the only document hydrated as the active GlobalStore by SyncService.
# Other per-tenant documents are preserved verbatim but do not participate in
# the frontend workspace schema gate.
ACTIVE_WORKSPACE_DOCUMENT_KEY = "user_workspace_01"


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
    # Source database identity is retained only to rebind numeric CardId
    # references in the archived Workspace document. Restore never inserts
    # this value as a target primary key.
    source_database_id: int = Field(gt=0, strict=True)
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


class CardIdentityReference(ArchiveModel):
    source_database_id: int = Field(gt=0, strict=True)
    public_id: UUID


class WorkspaceUnitMetadata(ArchiveModel):
    # Workspace persists numeric CardIds in BoardState.sourceCardId and
    # ReviewSessionData. The archive carries their stable public identity
    # even when Cards is not included, so Workspace-only restore can rebind
    # those references against cards already present in the target tenant.
    card_identities: tuple[CardIdentityReference, ...]

    @model_validator(mode="after")
    def unique_card_identities(self) -> "WorkspaceUnitMetadata":
        database_ids = [item.source_database_id for item in self.card_identities]
        public_ids = [item.public_id for item in self.card_identities]
        if len(set(database_ids)) != len(database_ids):
            raise ValueError("Workspace metadata contains duplicate source card IDs")
        if len(set(public_ids)) != len(public_ids):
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
