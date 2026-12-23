"""backend/domain/workspace_card_ids.py

One traversal and transformation surface for persisted Workspace CardIds.

The typed path table is part of WorkspaceDocumentContract and is shared with
the frontend's recursive TypeScript parity assertion. Every archive operation
uses this walker with a different value action; none re-authors the tree walk.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from collections.abc import Callable, Iterator, Mapping, MutableMapping
from copy import deepcopy
from dataclasses import dataclass
from functools import lru_cache
from typing import TypeVar
from uuid import UUID

from domain.workspace_document_contract import (
    WorkspaceCardIdArrayItems,
    WorkspaceCardIdField,
    WorkspaceCardIdMappingValues,
    WorkspaceCardIdPathStep,
    ArchivedWorkspaceDocument,
    RuntimeWorkspaceDocument,
    WorkspaceDocumentContract,
    WorkspaceDocumentKey,
    decode_archived_workspace_document,
    decode_runtime_workspace_document,
    parse_workspace_card_id_reference_path,
    workspace_document_to_json_object,
)


_ReplaceValue = Callable[[object], None]
_DocumentT = TypeVar("_DocumentT", bound=Mapping[str, object])


@dataclass(slots=True)
class _CardIdReferenceSite:
    value: object
    location: str
    _replace_value: _ReplaceValue | None

    def replace(self, value: object) -> None:
        if self._replace_value is None:
            raise TypeError(
                f"Workspace CardId reference at {self.location} is read-only"
            )
        self._replace_value(value)


@lru_cache(maxsize=16)
def _parsed_path_table(
    paths: tuple[str, ...],
) -> tuple[tuple[WorkspaceCardIdPathStep, ...], ...]:
    return tuple(parse_workspace_card_id_reference_path(path) for path in paths)


def _site_replacer(
    parent: Mapping[str, object] | list[object],
    key: str | int,
) -> _ReplaceValue | None:
    if isinstance(parent, list):
        if not isinstance(key, int):
            raise TypeError("array CardId site requires an integer index")
        return lambda value: parent.__setitem__(key, value)
    if isinstance(parent, MutableMapping):
        if not isinstance(key, str):
            raise TypeError("object CardId site requires a string key")
        return lambda value: parent.__setitem__(key, value)
    return None


def _walk_path(
    node: object,
    steps: tuple[WorkspaceCardIdPathStep, ...],
    position: int,
    location: str,
    replacer: _ReplaceValue | None,
) -> Iterator[_CardIdReferenceSite]:
    if position == len(steps):
        yield _CardIdReferenceSite(node, location, replacer)
        return

    step = steps[position]
    if isinstance(step, WorkspaceCardIdField):
        if not isinstance(node, Mapping):
            raise ValueError(
                f"workspace CardId path at {location or '<root>'} must be an object"
            )
        if step.name not in node:
            if step.marker == "?":
                return
            raise ValueError(
                f"workspace CardId field {step.name!r} is required at "
                f"{location or '<root>'}"
            )

        value = node[step.name]
        field_location = f"{location}.{step.name}" if location else step.name
        if value is None:
            if step.marker == "~":
                return
            raise ValueError(
                f"workspace CardId path {field_location} must not be null"
            )
        yield from _walk_path(
            value,
            steps,
            position + 1,
            field_location,
            _site_replacer(node, step.name),
        )
        return

    if isinstance(step, WorkspaceCardIdMappingValues):
        if not isinstance(node, Mapping):
            raise ValueError(
                f"workspace CardId path {location} must be an object"
            )
        for key, value in node.items():
            item_location = f"{location}[{key!r}]"
            if value is None:
                raise ValueError(
                    f"workspace CardId path value {item_location} must not be null"
                )
            yield from _walk_path(
                value,
                steps,
                position + 1,
                item_location,
                _site_replacer(node, key),
            )
        return

    if not isinstance(step, WorkspaceCardIdArrayItems):
        raise TypeError(f"unknown Workspace CardId path step: {step!r}")
    if not isinstance(node, list):
        raise ValueError(f"workspace CardId path {location} must be an array")
    for index, value in enumerate(node):
        item_location = f"{location}[{index}]"
        if value is None:
            if step.nullable:
                continue
            raise ValueError(
                f"workspace CardId reference at {item_location} must not be null"
            )
        yield from _walk_path(
            value,
            steps,
            position + 1,
            item_location,
            _site_replacer(node, index),
        )


def _workspace_card_id_sites(
    data: Mapping[str, object],
    contract: WorkspaceDocumentContract,
) -> Iterator[_CardIdReferenceSite]:
    for steps in _parsed_path_table(contract.card_id_reference_paths):
        yield from _walk_path(data, steps, 0, "", None)


def _numeric_card_id(value: object, location: str) -> int:
    if type(value) is not int or value <= 0:
        raise ValueError(
            f"workspace CardId at {location} must be a positive integer"
        )
    return value


def _archived_public_id(value: object, location: str) -> UUID:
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


def _workspace_card_id_references_mapping(
    data: Mapping[str, object],
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[int, ...]:
    """Return every numeric CardId represented by the persisted path table."""
    return tuple(
        _numeric_card_id(site.value, site.location)
        for site in _workspace_card_id_sites(data, contract)
    )


def _remap_workspace_card_ids_mapping(
    data: _DocumentT,
    source_database_id_to_public_id: Mapping[int, UUID],
    target_public_id_to_database_id: Mapping[UUID, int],
    *,
    contract: WorkspaceDocumentContract,
) -> _DocumentT:
    """Rebind all persisted numeric CardIds through stable public identity."""
    remapped = deepcopy(data)
    for site in _workspace_card_id_sites(remapped, contract):
        source_id = _numeric_card_id(site.value, site.location)
        public_id = source_database_id_to_public_id.get(source_id)
        if public_id is None:
            raise ValueError(
                f"workspace CardId {source_id} at {site.location} "
                "has no archived identity"
            )
        target_id = target_public_id_to_database_id.get(public_id)
        if target_id is None:
            raise ValueError(
                f"workspace card {public_id} referenced at {site.location} "
                "is absent from the target tenant"
            )
        site.replace(target_id)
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
        contract: WorkspaceDocumentContract,
    ) -> None:
        workspace_document_key = WorkspaceDocumentKey(
            contract.active_workspace_document_key
        )
        self.card_id = card_id
        self.location = location
        self.workspace_document_key = workspace_document_key
        paths = ", ".join(contract.card_id_reference_paths)
        super().__init__(
            f"workspace CardId {card_id} at {location} has no card identity "
            "in this tenant; refusing to write an incomplete backup. "
            f"Repair the active Workspace document ({workspace_document_key}): "
            "remove this reference if "
            "the Card was deleted intentionally, or restore/create the intended "
            "Card in this tenant and update the reference to that Card's ID. "
            f"The persisted CardId reference paths are: {paths}. "
            "Save the Workspace and retry the export. "
            "Do not substitute an unrelated numeric CardId. To back up the "
            "other units while repairing Workspace, run from backend/: "
            "python scripts/backup_restore.py export --unit cards --unit "
            "library --unit analysis (this deliberately excludes Workspace)."
        )


def _archive_workspace_card_ids_mapping(
    data: _DocumentT,
    source_database_id_to_public_id: Mapping[int, UUID],
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[_DocumentT, tuple[UUID, ...]]:
    """Replace runtime numeric CardIds with stable UUID strings in an archive."""
    archived = deepcopy(data)
    referenced: list[UUID] = []

    for site in _workspace_card_id_sites(archived, contract):
        source_id = _numeric_card_id(site.value, site.location)
        stable_id = source_database_id_to_public_id.get(source_id)
        if stable_id is None:
            raise StaleWorkspaceCardReferenceError(
                source_id, site.location, contract,
            )
        referenced.append(stable_id)
        site.replace(str(stable_id))

    return archived, tuple(dict.fromkeys(referenced))


def _workspace_card_public_id_references_mapping(
    data: Mapping[str, object],
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[UUID, ...]:
    """Read stable card UUID references from every declared archive path."""
    return tuple(
        _archived_public_id(site.value, site.location)
        for site in _workspace_card_id_sites(data, contract)
    )


def _restore_workspace_card_ids_mapping(
    data: _DocumentT,
    target_public_id_to_database_id: Mapping[UUID, int],
    *,
    contract: WorkspaceDocumentContract,
) -> _DocumentT:
    """Translate archived stable UUID strings into target tenant CardIds."""
    restored = deepcopy(data)
    for site in _workspace_card_id_sites(restored, contract):
        stable_id = _archived_public_id(site.value, site.location)
        target_id = target_public_id_to_database_id.get(stable_id)
        if target_id is None:
            raise ValueError(
                f"workspace card {stable_id} referenced at {site.location} "
                "is absent from the target tenant"
            )
        site.replace(target_id)
    return restored


def workspace_card_id_references(
    data: RuntimeWorkspaceDocument,
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[int, ...]:
    """Read numeric CardIds from a validated runtime Workspace document."""
    return _workspace_card_id_references_mapping(
        workspace_document_to_json_object(data), contract=contract,
    )


def remap_workspace_card_ids(
    data: RuntimeWorkspaceDocument,
    source_database_id_to_public_id: Mapping[int, UUID],
    target_public_id_to_database_id: Mapping[UUID, int],
    *,
    contract: WorkspaceDocumentContract,
) -> RuntimeWorkspaceDocument:
    """Rebind numeric CardIds while preserving the runtime document state."""
    remapped = _remap_workspace_card_ids_mapping(
        workspace_document_to_json_object(data),
        source_database_id_to_public_id,
        target_public_id_to_database_id,
        contract=contract,
    )
    return decode_runtime_workspace_document(remapped)


def archive_workspace_card_ids(
    data: RuntimeWorkspaceDocument,
    source_database_id_to_public_id: Mapping[int, UUID],
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[ArchivedWorkspaceDocument, tuple[UUID, ...]]:
    """Translate a runtime document into the archived UUID identity state."""
    archived, referenced = _archive_workspace_card_ids_mapping(
        workspace_document_to_json_object(data),
        source_database_id_to_public_id,
        contract=contract,
    )
    return decode_archived_workspace_document(archived), referenced


def workspace_card_public_id_references(
    data: ArchivedWorkspaceDocument,
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[UUID, ...]:
    """Read stable UUIDs from a validated archived Workspace document."""
    return _workspace_card_public_id_references_mapping(
        workspace_document_to_json_object(data), contract=contract,
    )


def restore_workspace_card_ids(
    data: ArchivedWorkspaceDocument,
    target_public_id_to_database_id: Mapping[UUID, int],
    *,
    contract: WorkspaceDocumentContract,
) -> RuntimeWorkspaceDocument:
    """Translate an archived document back into runtime numeric identities."""
    restored = _restore_workspace_card_ids_mapping(
        workspace_document_to_json_object(data),
        target_public_id_to_database_id,
        contract=contract,
    )
    return decode_runtime_workspace_document(restored)
