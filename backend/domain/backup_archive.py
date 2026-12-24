"""domain/backup_archive.py

Typed, versioned archive contract for durable study state.

This module is deliberately independent of SQLAlchemy and filesystem I/O.
The discriminated unions are the archive's semantic authority; adapters
translate database-local identifiers into stable archive references.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from datetime import datetime
from pathlib import PurePosixPath
from typing import Annotated, Literal, Union
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from domain.backup_resource_budget import MAX_ARCHIVE_ENTRY_PATH_BYTES
from domain.json_types import JsonObject
from domain.normalizer import CanonicalPosition
from domain.workspace_schema_version import WorkspaceSchemaVersion

from domain.backup_archive_layout import (
    ARCHIVE_LAYOUT,
    ArchiveLayoutContract as ArchiveLayoutContract,
    IndexedPayloadArchiveUnitLayout as IndexedPayloadArchiveUnitLayout,
    RecordAndMetadataArchiveUnitLayout as RecordAndMetadataArchiveUnitLayout,
    UnitName,
)


PositiveWorkspaceSchemaVersion = Annotated[
    WorkspaceSchemaVersion, Field(strict=True, ge=1),
]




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
    path: str = Field(min_length=1, max_length=MAX_ARCHIVE_ENTRY_PATH_BYTES)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    byte_size: int = Field(ge=0)
    record_count: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def safe_archive_path(self) -> "ArchiveEntry":
        if len(self.path.encode("utf-8")) > MAX_ARCHIVE_ENTRY_PATH_BYTES:
            raise ValueError(
                f"archive entry path exceeds {MAX_ARCHIVE_ENTRY_PATH_BYTES} UTF-8 bytes"
            )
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
    workspace_code_schema_version: PositiveWorkspaceSchemaVersion | None = None
    workspace_schema_versions: dict[str, PositiveWorkspaceSchemaVersion | None]
    units: dict[UnitName, UnitState]

    @model_validator(mode="after")
    def all_units_are_explicit(self) -> "BackupManifest":
        expected: set[UnitName] = {"cards", "library", "workspace", "analysis"}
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
        try:
            CanonicalPosition(
                canonical_content=self.canonical_content,
                content_hash=bytes.fromhex(self.content_hash),
            )
        except ValueError as error:
            raise ValueError(
                "normalized position content_hash does not match content"
            ) from error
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
    grading_parameter: JsonObject | None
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
    metadata_extra: JsonObject | None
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
    data: JsonObject
    updated_at: datetime | None


class AnalysisBundleSnapshot(ArchiveModel):
    board_id: UUID
    scheme: str = Field(min_length=1)
    payload_path: str
    record_count: int = Field(ge=0)
    byte_size: int = Field(ge=0)
    format_descriptor: JsonObject | None
    uncompressed_byte_size: int | None = Field(default=None, ge=0)
    updated_at: datetime

    @model_validator(mode="after")
    def payload_path_identifies_board(self) -> "AnalysisBundleSnapshot":
        expected = ARCHIVE_LAYOUT.analysis_payload_path(self.board_id)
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


