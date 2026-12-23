"""backend/domain/workspace_card_ids.py

One typed traversal and transformation surface for persisted Workspace CardIds.

The canonical path table is compiled into a traversal plan. Scanning and
identity transformations operate directly on validated Pydantic models;
transformations rebuild the typed model graph once, preserve the runtime or
archived identity state, and deep-copy untouched JSON values without a
JSON projection or a second validation pass.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from collections.abc import Callable, Iterator, Mapping
from copy import deepcopy
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from domain.workspace_document_contract import (
    WorkspaceCardIdArrayItems,
    WorkspaceCardIdField,
    WorkspaceCardIdMappingValues,
    WorkspaceCardIdPathStep,
    ArchivedWorkspaceDocument,
    RuntimeWorkspaceDocument,
    WorkspaceDocumentContract,
    WorkspaceDocumentKey,
    parse_workspace_card_id_reference_path,
)
from domain.workspace_document_models import (
    ActiveWorkspaceDocument,
    ArchivedCardId,
    BoardsItem,
    LoadFailureFields,
    ReviewsEntry,
    RuntimeCardId,
    SessionFields,
    _WorkspaceActiveDocumentModel,
    _WorkspaceBoardModel,
    _WorkspaceLoadFailureModel,
    _WorkspaceReviewModel,
    _WorkspaceSessionModel,
)


_IdentityState = Literal["runtime", "archived"]
_CardIdTransform = Callable[[object, str], object]


@dataclass(slots=True)
class _FieldPlan:
    marker: str | None
    child: _PathPlan


@dataclass(slots=True)
class _PathPlan:
    terminal: bool = False
    fields: dict[str, _FieldPlan] = field(default_factory=dict)
    mapping_values: _PathPlan | None = None
    array_items: _PathPlan | None = None
    array_items_nullable: bool = False


def _insert_path(
    root: _PathPlan,
    steps: tuple[WorkspaceCardIdPathStep, ...],
) -> None:
    node = root
    for step in steps:
        if node.terminal:
            raise ValueError(
                "Workspace CardId path continues beyond a declared CardId leaf"
            )
        if isinstance(step, WorkspaceCardIdField):
            if node.mapping_values is not None or node.array_items is not None:
                raise ValueError(
                    "Workspace CardId path mixes incompatible model/container shapes"
                )
            field_plan = node.fields.get(step.name)
            if field_plan is None:
                field_plan = _FieldPlan(step.marker, _PathPlan())
                node.fields[step.name] = field_plan
            elif field_plan.marker != step.marker:
                raise ValueError(
                    f"conflicting markers for Workspace field {step.name!r}"
                )
            node = field_plan.child
        elif isinstance(step, WorkspaceCardIdMappingValues):
            if node.fields or node.array_items is not None:
                raise ValueError(
                    "Workspace CardId path mixes incompatible model/container shapes"
                )
            if node.mapping_values is None:
                node.mapping_values = _PathPlan()
            node = node.mapping_values
        elif isinstance(step, WorkspaceCardIdArrayItems):
            if node.fields or node.mapping_values is not None:
                raise ValueError(
                    "Workspace CardId path mixes incompatible model/container shapes"
                )
            if node.array_items is None:
                node.array_items = _PathPlan()
                node.array_items_nullable = step.nullable
            elif node.array_items_nullable != step.nullable:
                raise ValueError("conflicting Workspace array nullability markers")
            node = node.array_items
        else:
            raise TypeError(f"unknown Workspace CardId path step: {step!r}")
    if node.terminal:
        raise ValueError("duplicate Workspace CardId reference path")
    if node.fields or node.mapping_values is not None or node.array_items is not None:
        raise ValueError(
            "Workspace CardId path terminates before an existing path branch"
        )
    node.terminal = True


@lru_cache(maxsize=16)
def _compiled_path_plan(paths: tuple[str, ...]) -> _PathPlan:
    root = _PathPlan()
    for path in paths:
        _insert_path(root, parse_workspace_card_id_reference_path(path))
    return root


def _path_plan(contract: WorkspaceDocumentContract) -> _PathPlan:
    return _compiled_path_plan(contract.card_id_reference_paths)


def _child_location(parent: str, field_name: str) -> str:
    return f"{parent}.{field_name}" if parent else field_name


def _collect_card_id_values(
    value: object,
    plan: _PathPlan,
    location: str,
) -> Iterator[tuple[object, str]]:
    if plan.terminal:
        yield value, location
        return

    if plan.fields:
        if not isinstance(value, BaseModel):
            raise ValueError(
                f"workspace CardId path at {location or '<root>'} must be a typed object"
            )
        model_fields = type(value).model_fields
        for name, field_plan in plan.fields.items():
            if name not in model_fields:
                raise ValueError(
                    f"typed Workspace model {type(value).__name__} has no field {name!r}"
                )
            if field_plan.marker == "?" and name not in value.model_fields_set:
                continue
            field_value = getattr(value, name)
            field_location = _child_location(location, name)
            if field_value is None:
                if field_plan.marker == "~":
                    continue
                raise ValueError(
                    f"workspace CardId path {field_location} must not be null"
                )
            yield from _collect_card_id_values(
                field_value, field_plan.child, field_location,
            )
        return

    if plan.mapping_values is not None:
        if not isinstance(value, Mapping):
            raise ValueError(
                f"workspace CardId path {location} must be an object"
            )
        for key, item in value.items():
            item_location = f"{location}[{key!r}]"
            if item is None:
                raise ValueError(
                    f"workspace CardId path value {item_location} must not be null"
                )
            yield from _collect_card_id_values(
                item, plan.mapping_values, item_location,
            )
        return

    if plan.array_items is not None:
        if not isinstance(value, list):
            raise ValueError(
                f"workspace CardId path {location} must be an array"
            )
        for index, item in enumerate(value):
            item_location = f"{location}[{index}]"
            if item is None:
                if plan.array_items_nullable:
                    continue
                raise ValueError(
                    f"workspace CardId reference at {item_location} must not be null"
                )
            yield from _collect_card_id_values(
                item, plan.array_items, item_location,
            )
        return

    raise TypeError("empty Workspace CardId traversal plan")


def _target_model_type(
    source: BaseModel,
    target_state: _IdentityState,
) -> type[BaseModel]:
    if isinstance(source, _WorkspaceActiveDocumentModel):
        return (
            ActiveWorkspaceDocument[RuntimeCardId]
            if target_state == "runtime"
            else ActiveWorkspaceDocument[ArchivedCardId]
        )
    if isinstance(source, _WorkspaceBoardModel):
        return (
            BoardsItem[RuntimeCardId]
            if target_state == "runtime"
            else BoardsItem[ArchivedCardId]
        )
    if isinstance(source, _WorkspaceLoadFailureModel):
        return (
            LoadFailureFields[RuntimeCardId]
            if target_state == "runtime"
            else LoadFailureFields[ArchivedCardId]
        )
    if isinstance(source, _WorkspaceReviewModel):
        return (
            ReviewsEntry[RuntimeCardId]
            if target_state == "runtime"
            else ReviewsEntry[ArchivedCardId]
        )
    if isinstance(source, _WorkspaceSessionModel):
        return (
            SessionFields[RuntimeCardId]
            if target_state == "runtime"
            else SessionFields[ArchivedCardId]
        )
    raise TypeError(
        "Workspace CardId traversal reached an unowned model: "
        f"{type(source).__name__}"
    )

def _rebuild_model(
    source: BaseModel,
    replacements: Mapping[str, object],
    target_state: _IdentityState,
    memo: dict[int, object],
) -> BaseModel:
    model_type = _target_model_type(source, target_state)
    values: dict[str, object] = {}
    for name in type(source).model_fields:
        if name in replacements:
            values[name] = replacements[name]
        else:
            values[name] = deepcopy(getattr(source, name), memo)

    rebuilt = model_type.model_construct(
        _fields_set=set(source.model_fields_set),
        **values,
    )
    # Pydantic extras are deliberately copied as a separate channel. This
    # preserves even an extra whose key shadows a generated ClassVar without
    # allowing that extra to alter the model's validation metadata.
    if source.__pydantic_extra__ is not None:
        object.__setattr__(
            rebuilt,
            "__pydantic_extra__",
            deepcopy(source.__pydantic_extra__, memo),
        )
    return rebuilt


def _transform_card_id_tree(
    value: object,
    plan: _PathPlan,
    location: str,
    transform: _CardIdTransform,
    target_state: _IdentityState,
    memo: dict[int, object],
) -> object:
    if plan.terminal:
        return transform(value, location)

    if plan.fields:
        if not isinstance(value, BaseModel):
            raise ValueError(
                f"workspace CardId path at {location or '<root>'} must be a typed object"
            )
        model_fields = type(value).model_fields
        replacements: dict[str, object] = {}
        for name, field_plan in plan.fields.items():
            if name not in model_fields:
                raise ValueError(
                    f"typed Workspace model {type(value).__name__} has no field {name!r}"
                )
            if field_plan.marker == "?" and name not in value.model_fields_set:
                continue
            field_value = getattr(value, name)
            field_location = _child_location(location, name)
            if field_value is None:
                if field_plan.marker == "~":
                    continue
                raise ValueError(
                    f"workspace CardId path {field_location} must not be null"
                )
            replacements[name] = _transform_card_id_tree(
                field_value,
                field_plan.child,
                field_location,
                transform,
                target_state,
                memo,
            )
        # Even when an optional CardId field is absent, this model node must
        # move to the target generic identity state (RuntimeCardId or UUID).
        return _rebuild_model(value, replacements, target_state, memo)

    if plan.mapping_values is not None:
        if not isinstance(value, Mapping):
            raise ValueError(
                f"workspace CardId path {location} must be an object"
            )
        transformed: dict[str, object] = {}
        for key, item in value.items():
            item_location = f"{location}[{key!r}]"
            if item is None:
                raise ValueError(
                    f"workspace CardId path value {item_location} must not be null"
                )
            transformed[key] = _transform_card_id_tree(
                item,
                plan.mapping_values,
                item_location,
                transform,
                target_state,
                memo,
            )
        return transformed

    if plan.array_items is not None:
        if not isinstance(value, list):
            raise ValueError(
                f"workspace CardId path {location} must be an array"
            )
        transformed_items: list[object] = []
        for index, item in enumerate(value):
            item_location = f"{location}[{index}]"
            if item is None:
                if plan.array_items_nullable:
                    transformed_items.append(None)
                    continue
                raise ValueError(
                    f"workspace CardId reference at {item_location} must not be null"
                )
            transformed_items.append(
                _transform_card_id_tree(
                    item,
                    plan.array_items,
                    item_location,
                    transform,
                    target_state,
                    memo,
                )
            )
        return transformed_items

    raise TypeError("empty Workspace CardId traversal plan")


def _numeric_card_id(value: object, location: str) -> int:
    if type(value) is not int or value <= 0:
        raise ValueError(
            f"workspace CardId at {location} must be a positive integer"
        )
    return value


def _archived_public_id(value: object, location: str) -> UUID:
    if not isinstance(value, UUID):
        raise ValueError(
            f"archived Workspace card identity at {location} must be a UUID"
        )
    return value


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


def _runtime_workspace_document(value: object) -> RuntimeWorkspaceDocument:
    if not isinstance(value, _WorkspaceActiveDocumentModel):
        raise TypeError("runtime Workspace transformation returned the wrong model")
    fields = {
        name: getattr(value, name)
        for name in RuntimeWorkspaceDocument.model_fields
    }
    document = RuntimeWorkspaceDocument.model_construct(
        _fields_set=set(value.model_fields_set),
        **fields,
    )
    if value.__pydantic_extra__ is not None:
        object.__setattr__(
            document, "__pydantic_extra__", value.__pydantic_extra__,
        )
    return document


def _archived_workspace_document(value: object) -> ArchivedWorkspaceDocument:
    if not isinstance(value, _WorkspaceActiveDocumentModel):
        raise TypeError("archived Workspace transformation returned the wrong model")
    fields = {
        name: getattr(value, name)
        for name in ArchivedWorkspaceDocument.model_fields
    }
    document = ArchivedWorkspaceDocument.model_construct(
        _fields_set=set(value.model_fields_set),
        **fields,
    )
    if value.__pydantic_extra__ is not None:
        object.__setattr__(
            document, "__pydantic_extra__", value.__pydantic_extra__,
        )
    return document


def workspace_card_id_references(
    data: RuntimeWorkspaceDocument,
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[int, ...]:
    """Return all numeric CardIds from a validated runtime Workspace model."""
    return tuple(
        _numeric_card_id(value, location)
        for value, location in _collect_card_id_values(
            data, _path_plan(contract), "",
        )
    )


def remap_workspace_card_ids(
    data: RuntimeWorkspaceDocument,
    source_database_id_to_public_id: Mapping[int, UUID],
    target_public_id_to_database_id: Mapping[UUID, int],
    *,
    contract: WorkspaceDocumentContract,
) -> RuntimeWorkspaceDocument:
    """Rebind numeric CardIds while preserving typed runtime identity state."""
    def remap(value: object, location: str) -> object:
        source_id = _numeric_card_id(value, location)
        public_id = source_database_id_to_public_id.get(source_id)
        if public_id is None:
            raise ValueError(
                f"workspace CardId {source_id} at {location} "
                "has no archived identity"
            )
        target_id = target_public_id_to_database_id.get(public_id)
        return _numeric_card_id(target_id, location)

    transformed = _transform_card_id_tree(
        data, _path_plan(contract), "", remap, "runtime", {},
    )
    return _runtime_workspace_document(transformed)


def archive_workspace_card_ids(
    data: RuntimeWorkspaceDocument,
    source_database_id_to_public_id: Mapping[int, UUID],
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[ArchivedWorkspaceDocument, tuple[UUID, ...]]:
    """Translate a runtime document into the archived UUID identity state."""
    referenced: list[UUID] = []

    def archive(value: object, location: str) -> object:
        source_id = _numeric_card_id(value, location)
        public_id = source_database_id_to_public_id.get(source_id)
        if public_id is None:
            raise StaleWorkspaceCardReferenceError(
                source_id, location, contract,
            )
        if not isinstance(public_id, UUID):
            raise TypeError(
                f"archived identity for Workspace CardId {source_id} must be a UUID"
            )
        referenced.append(public_id)
        return public_id

    transformed = _transform_card_id_tree(
        data, _path_plan(contract), "", archive, "archived", {},
    )
    return _archived_workspace_document(transformed), tuple(dict.fromkeys(referenced))


def workspace_card_public_id_references(
    data: ArchivedWorkspaceDocument,
    *,
    contract: WorkspaceDocumentContract,
) -> tuple[UUID, ...]:
    """Read stable UUIDs from a validated archived Workspace model."""
    return tuple(
        _archived_public_id(value, location)
        for value, location in _collect_card_id_values(
            data, _path_plan(contract), "",
        )
    )


def restore_workspace_card_ids(
    data: ArchivedWorkspaceDocument,
    target_public_id_to_database_id: Mapping[UUID, int],
    *,
    contract: WorkspaceDocumentContract,
) -> RuntimeWorkspaceDocument:
    """Translate an archived UUID document into runtime numeric identities."""
    def restore(value: object, location: str) -> object:
        public_id = _archived_public_id(value, location)
        target_id = target_public_id_to_database_id.get(public_id)
        if target_id is None:
            raise ValueError(
                f"workspace card {public_id} referenced at {location} "
                "is absent from the target tenant"
            )
        return _numeric_card_id(target_id, location)

    transformed = _transform_card_id_tree(
        data, _path_plan(contract), "", restore, "runtime", {},
    )
    return _runtime_workspace_document(transformed)
