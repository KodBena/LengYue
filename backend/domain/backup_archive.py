"""domain/backup_archive.py

Typed, versioned archive contract for durable study state.

This module is deliberately independent of SQLAlchemy and filesystem I/O.
The discriminated unions are the archive's semantic authority; adapters
translate database-local identifiers into stable archive references.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from pathlib import PurePosixPath
from typing import Annotated, Final, Literal, Union, overload
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from domain.backup_resource_budget import MAX_ARCHIVE_ENTRY_PATH_BYTES
from domain.json_types import JsonObject
from domain.normalizer import CanonicalPosition
from domain.workspace_schema_version import WorkspaceSchemaVersion


UnitName = Literal["cards", "library", "workspace", "analysis"]
PositiveWorkspaceSchemaVersion = Annotated[
    WorkspaceSchemaVersion, Field(strict=True, ge=1),
]


@dataclass(frozen=True, slots=True)
class RecordAndMetadataArchiveUnitLayout:
    """A unit stored as one record index and one metadata record."""

    index_path: str
    metadata_path: str

    def required_paths(self) -> frozenset[str]:
        return frozenset((self.index_path, self.metadata_path))

    def validate_entry_path(self, unit: str, path: str) -> None:
        if path not in self.required_paths():
            raise ValueError(f"unexpected {unit} archive path: {path}")


@dataclass(frozen=True, slots=True)
class IndexedPayloadArchiveUnitLayout:
    """A unit stored as a record index plus UUID-addressed binary payloads."""

    index_path: str
    payload_directory: str
    payload_suffix: str

    def __post_init__(self) -> None:
        directory = PurePosixPath(self.payload_directory)
        if directory.is_absolute() or not directory.parts or any(
            part in {"", ".", ".."} for part in directory.parts
        ):
            raise ValueError(
                f"analysis payload directory is unsafe: {self.payload_directory!r}"
            )
        if (
            not self.payload_suffix
            or "/" in self.payload_suffix
            or "\\" in self.payload_suffix
        ):
            raise ValueError(
                "analysis payload suffix must be a non-empty filename suffix"
            )

    def payload_path(self, board_id: UUID) -> str:
        return f"{self.payload_directory}/{board_id}{self.payload_suffix}"

    def payload_candidate(self, path: str) -> str | None:
        prefix = f"{self.payload_directory}/"
        if not path.startswith(prefix) or not path.endswith(self.payload_suffix):
            return None
        return path[len(prefix):-len(self.payload_suffix)]

    def required_paths(self) -> frozenset[str]:
        return frozenset((self.index_path,))

    def validate_entry_path(self, path: str) -> None:
        if path == self.index_path:
            return
        candidate = self.payload_candidate(path)
        if candidate is None:
            raise ValueError(f"unexpected analysis archive path: {path}")
        try:
            UUID(candidate)
        except ValueError as error:
            raise ValueError(f"invalid analysis payload path: {path}") from error


@dataclass(frozen=True, slots=True)
class ArchiveLayoutContract:
    """The sole authority for the version-1 ZIP entry layout.

    Each unit has a dedicated field, so fixed-entry units cannot be paired
    with the indexed-payload layout or vice versa.
    """

    manifest_path: str
    cards: RecordAndMetadataArchiveUnitLayout
    library: RecordAndMetadataArchiveUnitLayout
    workspace: RecordAndMetadataArchiveUnitLayout
    analysis: IndexedPayloadArchiveUnitLayout

    def __post_init__(self) -> None:
        typed_layouts = (
            ("cards", self.cards, RecordAndMetadataArchiveUnitLayout),
            ("library", self.library, RecordAndMetadataArchiveUnitLayout),
            ("workspace", self.workspace, RecordAndMetadataArchiveUnitLayout),
            ("analysis", self.analysis, IndexedPayloadArchiveUnitLayout),
        )
        for unit, layout, expected_type in typed_layouts:
            if not isinstance(layout, expected_type):
                raise TypeError(
                    f"{unit} archive layout must be {expected_type.__name__}, "
                    f"not {type(layout).__name__}"
                )

        fixed_paths = [
            self.manifest_path,
            self.cards.index_path,
            self.cards.metadata_path,
            self.library.index_path,
            self.library.metadata_path,
            self.workspace.index_path,
            self.workspace.metadata_path,
            self.analysis.index_path,
        ]
        if len(fixed_paths) != len(set(fixed_paths)):
            raise ValueError("archive layout contains duplicate fixed entry paths")

        payload_prefix = f"{self.analysis.payload_directory}/"
        for path in fixed_paths:
            if (
                path.startswith(payload_prefix)
                and path != self.analysis.index_path
            ):
                raise ValueError(
                    "fixed archive entry collides with the analysis payload namespace: "
                    f"{path!r}"
                )
            pure_path = PurePosixPath(path)
            if pure_path.is_absolute() or not pure_path.parts or any(
                part in {"", ".", ".."} for part in pure_path.parts
            ):
                raise ValueError(f"archive layout contains unsafe path: {path!r}")

    def index_path(self, unit: UnitName) -> str:
        if unit == "cards":
            return self.cards.index_path
        if unit == "library":
            return self.library.index_path
        if unit == "workspace":
            return self.workspace.index_path
        return self.analysis.index_path

    @overload
    def metadata_path(
        self, unit: Literal["cards", "library", "workspace"],
    ) -> str: ...

    @overload
    def metadata_path(self, unit: Literal["analysis"]) -> None: ...

    @overload
    def metadata_path(self, unit: UnitName) -> str | None: ...

    def metadata_path(self, unit: UnitName) -> str | None:
        if unit == "cards":
            return self.cards.metadata_path
        if unit == "library":
            return self.library.metadata_path
        if unit == "workspace":
            return self.workspace.metadata_path
        return None

    def required_paths(self, unit: UnitName) -> frozenset[str]:
        if unit == "cards":
            return self.cards.required_paths()
        if unit == "library":
            return self.library.required_paths()
        if unit == "workspace":
            return self.workspace.required_paths()
        return self.analysis.required_paths()

    def validate_entry_path(self, unit: UnitName, path: str) -> None:
        if unit == "cards":
            self.cards.validate_entry_path(unit, path)
        elif unit == "library":
            self.library.validate_entry_path(unit, path)
        elif unit == "workspace":
            self.workspace.validate_entry_path(unit, path)
        else:
            self.analysis.validate_entry_path(path)

    def analysis_payload_path(self, board_id: UUID) -> str:
        return self.analysis.payload_path(board_id)


ARCHIVE_LAYOUT: Final[ArchiveLayoutContract] = ArchiveLayoutContract(
    manifest_path="manifest.json",
    cards=RecordAndMetadataArchiveUnitLayout(
        index_path="units/cards.jsonl",
        metadata_path="units/cards-metadata.json",
    ),
    library=RecordAndMetadataArchiveUnitLayout(
        index_path="units/library.jsonl",
        metadata_path="units/library-metadata.json",
    ),
    workspace=RecordAndMetadataArchiveUnitLayout(
        index_path="units/workspace.jsonl",
        metadata_path="units/workspace-metadata.json",
    ),
    analysis=IndexedPayloadArchiveUnitLayout(
        index_path="units/analysis/index.jsonl",
        payload_directory="units/analysis",
        payload_suffix=".bin",
    ),
)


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


