"""domain/backup_archive_layout.py

The authoritative versioned ZIP entry-path contract for study backups.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import Final, Literal, overload
from uuid import UUID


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
