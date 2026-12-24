"""domain/backup_restore.py
Pure cross-record validation for loaded backup archive units.

Record decoding and target-database preflight live at their respective
boundaries. This module owns only invariants over the archive's typed,
already-decoded records and returns per-unit capabilities that restore
adapters require.

License: Public Domain (The Unlicense)"""
from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from uuid import UUID

from domain.backup_archive import (
    AnalysisBundleSnapshot,
    BranchSource,
    CardSnapshot,
    CardsUnitMetadata,
    LibrarySnapshot,
    LibraryUnitMetadata,
    WorkspaceDocumentSnapshot,
    WorkspaceUnitMetadata,
)
from domain.backup_archive_layout import UnitName
from domain.workspace_card_ids import workspace_card_public_id_references
from domain.workspace_document_contract import (
    WorkspaceDocumentContract,
    decode_archived_workspace_document,
)


@dataclass(frozen=True, slots=True)
class LoadedCardsUnit:
    """Decoded Cards records and their required counter metadata."""

    snapshots: tuple[CardSnapshot, ...]
    metadata: CardsUnitMetadata


@dataclass(frozen=True, slots=True)
class LoadedLibraryUnit:
    """Decoded Library records and their required counter metadata."""

    snapshots: tuple[LibrarySnapshot, ...]
    metadata: LibraryUnitMetadata


@dataclass(frozen=True, slots=True)
class LoadedWorkspaceUnit:
    """Decoded Workspace documents and their required identity metadata."""

    snapshots: tuple[WorkspaceDocumentSnapshot, ...]
    metadata: WorkspaceUnitMetadata


@dataclass(frozen=True, slots=True)
class LoadedAnalysisUnit:
    """Decoded Analysis index records; binary bytes stay in the archive reader."""

    snapshots: tuple[AnalysisBundleSnapshot, ...]


@dataclass(frozen=True, slots=True)
class LoadedArchiveUnits:
    """The selected, individually decoded archive units before cross-record validation.

    A missing unit is represented only by None. Required metadata is a
    non-optional field of each included unit, so a selected unit cannot
    carry an absent metadata record into the validator.
    """

    cards: LoadedCardsUnit | None = None
    library: LoadedLibraryUnit | None = None
    workspace: LoadedWorkspaceUnit | None = None
    analysis: LoadedAnalysisUnit | None = None

    def __post_init__(self) -> None:
        if not any((self.cards, self.library, self.workspace, self.analysis)):
            raise ValueError("loaded archive must contain at least one unit")

    @property
    def included_units(self) -> frozenset[UnitName]:
        included: set[UnitName] = set()
        if self.cards is not None:
            included.add("cards")
        if self.library is not None:
            included.add("library")
        if self.workspace is not None:
            included.add("workspace")
        if self.analysis is not None:
            included.add("analysis")
        return frozenset(included)


@dataclass(frozen=True, slots=True, init=False)
class ValidatedCardsUnit:
    """Cards records whose identities, counters, ordinals and source graph are valid."""

    _snapshots: tuple[CardSnapshot, ...]
    metadata: CardsUnitMetadata
    public_ids: frozenset[UUID]

    @property
    def snapshots(self) -> tuple[CardSnapshot, ...]:
        return tuple(deepcopy(snapshot) for snapshot in self._snapshots)

    @classmethod
    def _from_validated(
        cls,
        snapshots: tuple[CardSnapshot, ...],
        metadata: CardsUnitMetadata,
        public_ids: frozenset[UUID],
    ) -> ValidatedCardsUnit:
        value = object.__new__(cls)
        object.__setattr__(value, "_snapshots", deepcopy(snapshots))
        object.__setattr__(value, "metadata", metadata)
        object.__setattr__(value, "public_ids", public_ids)
        return value


@dataclass(frozen=True, slots=True, init=False)
class ValidatedLibraryUnit:
    """Library records whose identities, counters and ordinals are valid."""

    _snapshots: tuple[LibrarySnapshot, ...]
    metadata: LibraryUnitMetadata
    client_game_ids: frozenset[UUID]

    @property
    def snapshots(self) -> tuple[LibrarySnapshot, ...]:
        return tuple(deepcopy(snapshot) for snapshot in self._snapshots)

    @classmethod
    def _from_validated(
        cls,
        snapshots: tuple[LibrarySnapshot, ...],
        metadata: LibraryUnitMetadata,
        client_game_ids: frozenset[UUID],
    ) -> ValidatedLibraryUnit:
        value = object.__new__(cls)
        object.__setattr__(value, "_snapshots", deepcopy(snapshots))
        object.__setattr__(value, "metadata", metadata)
        object.__setattr__(value, "client_game_ids", client_game_ids)
        return value


@dataclass(frozen=True, slots=True, init=False)
class ValidatedWorkspaceUnit:
    """Workspace records whose keys and archived Card identity set agree."""

    _snapshots: tuple[WorkspaceDocumentSnapshot, ...]
    metadata: WorkspaceUnitMetadata
    card_public_ids: frozenset[UUID]

    @property
    def snapshots(self) -> tuple[WorkspaceDocumentSnapshot, ...]:
        return tuple(deepcopy(snapshot) for snapshot in self._snapshots)

    @classmethod
    def _from_validated(
        cls,
        snapshots: tuple[WorkspaceDocumentSnapshot, ...],
        metadata: WorkspaceUnitMetadata,
        card_public_ids: frozenset[UUID],
    ) -> ValidatedWorkspaceUnit:
        value = object.__new__(cls)
        object.__setattr__(value, "_snapshots", deepcopy(snapshots))
        object.__setattr__(value, "metadata", metadata)
        object.__setattr__(value, "card_public_ids", card_public_ids)
        return value


@dataclass(frozen=True, slots=True, init=False)
class ValidatedAnalysisUnit:
    """Analysis records whose board identities and payload paths are unique."""

    _snapshots: tuple[AnalysisBundleSnapshot, ...]
    board_ids: frozenset[UUID]
    payload_paths: frozenset[str]

    @property
    def snapshots(self) -> tuple[AnalysisBundleSnapshot, ...]:
        return tuple(deepcopy(snapshot) for snapshot in self._snapshots)

    @classmethod
    def _from_validated(
        cls,
        snapshots: tuple[AnalysisBundleSnapshot, ...],
        board_ids: frozenset[UUID],
        payload_paths: frozenset[str],
    ) -> ValidatedAnalysisUnit:
        value = object.__new__(cls)
        object.__setattr__(value, "_snapshots", deepcopy(snapshots))
        object.__setattr__(value, "board_ids", board_ids)
        object.__setattr__(value, "payload_paths", payload_paths)
        return value


@dataclass(frozen=True, slots=True, init=False)
class ValidatedArchiveUnits:
    """One validation result; each included unit carries its validated type."""

    cards: ValidatedCardsUnit | None
    library: ValidatedLibraryUnit | None
    workspace: ValidatedWorkspaceUnit | None
    analysis: ValidatedAnalysisUnit | None

    @classmethod
    def _from_validated(
        cls,
        *,
        cards: ValidatedCardsUnit | None,
        library: ValidatedLibraryUnit | None,
        workspace: ValidatedWorkspaceUnit | None,
        analysis: ValidatedAnalysisUnit | None,
    ) -> ValidatedArchiveUnits:
        value = object.__new__(cls)
        object.__setattr__(value, "cards", cards)
        object.__setattr__(value, "library", library)
        object.__setattr__(value, "workspace", workspace)
        object.__setattr__(value, "analysis", analysis)
        return value

    @property
    def included_units(self) -> frozenset[UnitName]:
        included: set[UnitName] = set()
        if self.cards is not None:
            included.add("cards")
        if self.library is not None:
            included.add("library")
        if self.workspace is not None:
            included.add("workspace")
        if self.analysis is not None:
            included.add("analysis")
        return frozenset(included)

    def require_cards(self) -> ValidatedCardsUnit:
        if self.cards is None:
            raise ValueError("validated archive does not include Cards")
        return self.cards

    def require_library(self) -> ValidatedLibraryUnit:
        if self.library is None:
            raise ValueError("validated archive does not include Library")
        return self.library

    def require_workspace(self) -> ValidatedWorkspaceUnit:
        if self.workspace is None:
            raise ValueError("validated archive does not include Workspace")
        return self.workspace

    def require_analysis(self) -> ValidatedAnalysisUnit:
        if self.analysis is None:
            raise ValueError("validated archive does not include Analysis")
        return self.analysis


def _validate_cards_unit(loaded: LoadedCardsUnit | None) -> ValidatedCardsUnit | None:
    if loaded is None:
        return None

    snapshots = loaded.snapshots
    metadata = loaded.metadata
    public_ids = frozenset(item.public_id for item in snapshots)
    ordinals = frozenset(item.display_ordinal for item in snapshots)
    if len(public_ids) != len(snapshots):
        raise ValueError("Cards unit contains duplicate public_id values")
    if len(ordinals) != len(snapshots):
        raise ValueError("Cards unit contains duplicate display ordinals")
    if metadata.next_card_ordinal < max(ordinals, default=0):
        raise ValueError("Cards counter is lower than a card display_ordinal")

    parents: dict[UUID, UUID] = {}
    for item in snapshots:
        if isinstance(item.source, BranchSource):
            parent_id = item.source.parent_public_id
            if parent_id not in public_ids:
                raise ValueError(
                    f"branch parent {parent_id} is absent from Cards unit"
                )
            parents[item.public_id] = parent_id

    resolved: set[UUID] = set()
    for start_id in parents:
        path: set[UUID] = set()
        current_id = start_id
        while current_id in parents and current_id not in resolved:
            if current_id in path:
                raise ValueError("Cards unit contains a source cycle")
            path.add(current_id)
            current_id = parents[current_id]
        resolved.update(path)

    return ValidatedCardsUnit._from_validated(
        snapshots, metadata, public_ids,
    )


def _validate_library_unit(
    loaded: LoadedLibraryUnit | None,
) -> ValidatedLibraryUnit | None:
    if loaded is None:
        return None

    snapshots = loaded.snapshots
    metadata = loaded.metadata
    client_game_ids = frozenset(item.client_game_id for item in snapshots)
    ordinals = frozenset(item.display_ordinal for item in snapshots)
    if len(client_game_ids) != len(snapshots):
        raise ValueError("Library unit contains duplicate client_game_id values")
    if len(ordinals) != len(snapshots):
        raise ValueError("Library unit contains duplicate display ordinals")
    if metadata.next_game_ordinal < max(ordinals, default=0):
        raise ValueError("Library counter is lower than a game display_ordinal")

    return ValidatedLibraryUnit._from_validated(
        snapshots, metadata, client_game_ids,
    )


def _validate_workspace_unit(
    loaded: LoadedWorkspaceUnit | None,
    *,
    workspace_contract: WorkspaceDocumentContract,
) -> ValidatedWorkspaceUnit | None:
    if loaded is None:
        return None

    snapshots = loaded.snapshots
    keys = frozenset(item.key for item in snapshots)
    if len(keys) != len(snapshots):
        raise ValueError("Workspace unit contains duplicate document keys")

    active_document = next(
        (
            document for document in snapshots
            if document.key == workspace_contract.active_workspace_document_key
        ),
        None,
    )
    referenced_public_ids = frozenset(
        workspace_card_public_id_references(
            decode_archived_workspace_document(active_document.data),
            contract=workspace_contract,
        )
        if active_document is not None
        else ()
    )
    metadata_public_ids = frozenset(loaded.metadata.card_public_ids)
    if referenced_public_ids != metadata_public_ids:
        metadata_only = sorted(
            map(str, metadata_public_ids - referenced_public_ids)
        )[:10]
        document_only = sorted(
            map(str, referenced_public_ids - metadata_public_ids)
        )[:10]
        raise ValueError(
            "Workspace metadata and active document card identities differ; "
            f"metadata-only={metadata_only}, document-only={document_only}"
        )

    return ValidatedWorkspaceUnit._from_validated(
        snapshots, loaded.metadata, referenced_public_ids,
    )


def _validate_workspace_card_relationship(
    workspace: ValidatedWorkspaceUnit,
    cards: ValidatedCardsUnit,
) -> None:
    missing_cards = workspace.card_public_ids - cards.public_ids
    if missing_cards:
        raise ValueError(
            "Workspace references cards absent from the included Cards unit: "
            f"{sorted(map(str, missing_cards))[:10]}"
        )


def _validate_analysis_unit(
    loaded: LoadedAnalysisUnit | None,
) -> ValidatedAnalysisUnit | None:
    if loaded is None:
        return None

    snapshots = loaded.snapshots
    board_ids = frozenset(item.board_id for item in snapshots)
    payload_paths = frozenset(item.payload_path for item in snapshots)
    if len(board_ids) != len(snapshots) or len(payload_paths) != len(snapshots):
        raise ValueError("Analysis unit contains duplicate board IDs or payload paths")

    return ValidatedAnalysisUnit._from_validated(
        snapshots, board_ids, payload_paths,
    )


def validate_archive_units(
    loaded: LoadedArchiveUnits,
    *,
    workspace_contract: WorkspaceDocumentContract,
) -> ValidatedArchiveUnits:
    """Validate all archive-intrinsic facts once, before any restore write.

    Per-unit facts remain in change-unit-sized validators. This thin
    composition function additionally validates the only cross-unit
    relationship currently represented in the archive: Workspace Card
    references against the included Cards unit.
    """
    cards = _validate_cards_unit(loaded.cards)
    library = _validate_library_unit(loaded.library)
    workspace = _validate_workspace_unit(
        loaded.workspace, workspace_contract=workspace_contract,
    )
    analysis = _validate_analysis_unit(loaded.analysis)

    if workspace is not None and cards is not None:
        _validate_workspace_card_relationship(workspace, cards)

    return ValidatedArchiveUnits._from_validated(
        cards=cards,
        library=library,
        workspace=workspace,
        analysis=analysis,
    )
