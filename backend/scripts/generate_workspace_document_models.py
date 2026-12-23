"""backend/scripts/generate_workspace_document_models.py

Generate the backend's CardId-bearing Workspace structural models from the
canonical cross-language path table.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import json
from pathlib import Path
from typing import Literal

from domain.workspace_document_path_contract import (
    WorkspaceCardIdArrayItems,
    WorkspaceCardIdField,
    WorkspaceCardIdMappingValues,
    WorkspaceCardIdPathMarker,
    WorkspaceCardIdPathStep,
    WorkspaceDocumentContract,
    WorkspaceStructuralFieldType,
    decode_workspace_document_contract,
    parse_workspace_card_id_reference_path,
)


_BACKEND_ROOT = Path(__file__).resolve().parents[1]
_RESOURCE_PATH = _BACKEND_ROOT / "resources_data" / "workspace-document-contract.json"
_OUTPUT_PATH = _BACKEND_ROOT / "domain" / "workspace_document_models.py"


@dataclass
class _CardIdNode:
    pass


@dataclass
class _ObjectNode:
    fields: dict[str, _FieldNode] = field(default_factory=dict)


@dataclass
class _MapNode:
    value: _ObjectNode


@dataclass
class _JsonNode:
    kind: WorkspaceStructuralFieldType


@dataclass
class _FieldNode:
    marker: WorkspaceCardIdPathMarker
    array_state: Literal["unset", "scalar", "array"] = "unset"
    array_items_nullable: bool = False
    allow_null: bool = False
    child: _Node | None = None


type _Node = _CardIdNode | _ObjectNode | _MapNode | _JsonNode


def _set_child(field_node: _FieldNode, child: _Node) -> None:
    if field_node.child is not None and type(field_node.child) is not type(child):
        raise ValueError("conflicting Workspace CardId path structures")
    field_node.child = child


def _insert_object(
    object_node: _ObjectNode,
    steps: tuple[WorkspaceCardIdPathStep, ...],
) -> None:
    if not steps or not isinstance(steps[0], WorkspaceCardIdField):
        raise ValueError("Workspace CardId paths must start with a field")

    field_step = steps[0]
    field_node = object_node.fields.get(field_step.name)
    if field_node is None:
        field_node = _FieldNode(marker=field_step.marker)
        object_node.fields[field_step.name] = field_node
    elif field_node.marker != field_step.marker:
        raise ValueError(f"conflicting markers for Workspace field {field_step.name!r}")

    remaining = steps[1:]
    array_state: Literal["scalar", "array"] = "scalar"
    array_items_nullable = False
    if remaining and isinstance(remaining[0], WorkspaceCardIdArrayItems):
        array_state = "array"
        array_items_nullable = remaining[0].nullable
        remaining = remaining[1:]
    if field_node.array_state not in {"unset", array_state}:
        raise ValueError(f"conflicting array markers for Workspace field {field_step.name!r}")
    if (
        array_state == "array"
        and field_node.array_state == "array"
        and field_node.array_items_nullable != array_items_nullable
    ):
        raise ValueError(f"conflicting array item markers for Workspace field {field_step.name!r}")
    field_node.array_state = array_state
    field_node.array_items_nullable = array_items_nullable

    if remaining and isinstance(remaining[0], WorkspaceCardIdMappingValues):
        if len(remaining) == 1:
            raise ValueError("Workspace CardId path must continue after a mapping wildcard")
        map_node = field_node.child
        if map_node is None:
            map_node = _MapNode(value=_ObjectNode())
            field_node.child = map_node
        if not isinstance(map_node, _MapNode):
            raise ValueError(f"conflicting mapping structure for {field_step.name!r}")
        _insert_object(map_node.value, remaining[1:])
        return

    if remaining and not isinstance(remaining[0], WorkspaceCardIdField):
        raise ValueError("invalid Workspace CardId path step sequence")
    if not remaining:
        _set_child(field_node, _CardIdNode())
        return

    child = field_node.child
    if child is None:
        child = _ObjectNode()
        field_node.child = child
    if not isinstance(child, _ObjectNode):
        raise ValueError(f"conflicting object structure for {field_step.name!r}")
    _insert_object(child, remaining)


def _build_tree(paths: tuple[str, ...]) -> _ObjectNode:
    root = _ObjectNode()
    for path in paths:
        _insert_object(root, parse_workspace_card_id_reference_path(path))
    return root


def _object_child(field_node: _FieldNode) -> _ObjectNode:
    if not isinstance(field_node.child, _ObjectNode):
        raise ValueError("structural model path does not identify an object")
    return field_node.child


def _structural_object(root: _ObjectNode, model_name: str) -> _ObjectNode:
    if model_name == "BoardState":
        return _object_child(root.fields["boards"])
    session = _object_child(root.fields["session"])
    if model_name == "SessionState":
        return session
    reviews = session.fields["reviews"]
    if not isinstance(reviews.child, _MapNode):
        raise ValueError("SessionState.reviews is not a mapping")
    if model_name == "ReviewSessionData":
        return reviews.child.value
    if model_name == "ReviewCardLoadFailure":
        return _object_child(reviews.child.value.fields["loadFailure"])
    raise ValueError(f"unknown Workspace structural model: {model_name!r}")


def _apply_structural_fields(
    root: _ObjectNode,
    contract: WorkspaceDocumentContract,
) -> None:
    required_models = {
        "BoardState", "SessionState", "ReviewSessionData", "ReviewCardLoadFailure",
    }
    missing = required_models - contract.structural_fields.keys()
    if missing:
        raise ValueError(
            "Workspace structural contract is missing models: " + ", ".join(sorted(missing))
        )

    for model_name, fields in contract.structural_fields.items():
        object_node = _structural_object(root, model_name)
        for field_name, field in fields.items():
            existing = object_node.fields.get(field_name)
            if existing is not None:
                if field.required and existing.marker not in {"!", "~"}:
                    raise ValueError(
                        f"structural field {model_name}.{field_name} weakens a CardId path marker"
                    )
                continue
            if field.type == "cardId":
                child: _Node = _CardIdNode()
            else:
                child = _JsonNode(kind=field.type)
            if field.required:
                marker: WorkspaceCardIdPathMarker = "~" if field.nullable else "!"
            else:
                marker = "?"
            object_node.fields[field_name] = _FieldNode(
                marker=marker,
                allow_null=field.nullable,
                child=child,
            )


def _camel_case(value: str) -> str:
    return "".join(part[:1].upper() + part[1:] for part in value.split("_"))


def _collect_classes(
    root: _ObjectNode,
) -> tuple[list[tuple[str, _ObjectNode]], dict[int, str]]:
    classes: list[tuple[str, _ObjectNode]] = []
    names: dict[int, str] = {}
    active: set[int] = set()
    used_names: dict[str, int] = {}

    def visit(node: _ObjectNode, preferred_name: str) -> str:
        node_id = id(node)
        if node_id in active:
            raise ValueError("recursive Workspace CardId paths require an explicit contract")
        if node_id in names:
            return names[node_id]

        name = preferred_name
        suffix_number = 2
        while name in used_names and used_names[name] != node_id:
            name = f"{preferred_name}{suffix_number}"
            suffix_number += 1
        names[node_id] = name
        used_names[name] = node_id
        active.add(node_id)

        for field_name, field_node in node.fields.items():
            child = field_node.child
            if child is None:
                raise ValueError(f"Workspace field {field_name!r} has no child node")
            if isinstance(child, _ObjectNode):
                suffix = "Item" if field_node.array_state == "array" else "Fields"
                visit(child, f"{_camel_case(field_name)}{suffix}")
            elif isinstance(child, _MapNode):
                visit(child.value, f"{_camel_case(field_name)}Entry")
            elif not isinstance(child, (_CardIdNode, _JsonNode)):
                raise TypeError(f"unknown Workspace node: {child!r}")

        active.remove(node_id)
        classes.append((name, node))
        return name

    visit(root, "ActiveWorkspaceDocument")
    return classes, names


def _render_node_type(node: _Node, names: dict[int, str]) -> str:
    if isinstance(node, _CardIdNode):
        return "CardIdT"
    if isinstance(node, _ObjectNode):
        return f"{names[id(node)]}[CardIdT]"
    if isinstance(node, _MapNode):
        return f"dict[str, {names[id(node.value)]}[CardIdT]]"
    if isinstance(node, _JsonNode):
        return {
            "string": "str",
            "number": "JsonNumber",
            "integer": "StrictInt",
            "boolean": "StrictBool",
            "object": "JsonObject",
            "array": "list[JsonValue]",
            "json": "NonNullJsonValue",
            "cardId": "CardIdT",
        }[node.kind]
    raise TypeError(f"unknown Workspace node: {node!r}")


def _render_field(
    field_node: _FieldNode,
    names: dict[int, str],
) -> str:
    if field_node.child is None:
        raise ValueError("cannot render a Workspace field without a child")
    rendered = _render_node_type(field_node.child, names)
    if field_node.array_state == "array":
        item_suffix = " | None" if field_node.array_items_nullable else ""
        rendered = f"list[{rendered}{item_suffix}]"
    if field_node.marker == "?":
        return f"{rendered} | None = Field(default=None)"
    if field_node.marker == "~":
        return f"{rendered} | None"
    return rendered


def _render_class(
    name: str,
    node: _ObjectNode,
    names: dict[int, str],
) -> list[str]:
    is_root = name == "ActiveWorkspaceDocument"
    model_bases = {
        "ActiveWorkspaceDocument": "_WorkspaceActiveDocumentModel",
        "BoardsItem": "_WorkspaceBoardModel",
        "LoadFailureFields": "_WorkspaceLoadFailureModel",
        "ReviewsEntry": "_WorkspaceReviewModel",
        "SessionFields": "_WorkspaceSessionModel",
    }
    base_class = model_bases.get(name, "_OpenWorkspaceModel")
    lines = [f"class {name}({base_class}, Generic[CardIdT]):"]

    optional_fields = [
        field_name
        for field_name, field_node in node.fields.items()
        if field_node.marker == "?" and not field_node.allow_null
    ]
    if is_root and optional_fields:
        optional_fields = [
            "schemaVersion", "activeBoardIndex", "profile", *optional_fields,
        ]
    if optional_fields:
        choices = ", ".join(repr(field_name) for field_name in optional_fields)
        lines.append(
            "    optional_non_null_fields: ClassVar[frozenset[str]] = "
            f"frozenset({{{choices}}})"
        )
    if not node.fields:
        lines.append("    pass")
    for field_name, field_node in node.fields.items():
        rendered = _render_field(field_node, names)
        lines.append(f"    {field_name}: {rendered}")
    return lines


def _render(classes: list[tuple[str, _ObjectNode]], names: dict[int, str]) -> str:
    lines = [
        '"""backend/domain/workspace_document_models.py',
        "",
        "GENERATED FILE — do not edit by hand.",
        "Source: backend/resources_data/workspace-document-contract.json",
        "Regenerate with: python -m scripts.generate_workspace_document_models",
        "",
        "License: Public Domain (The Unlicense).",
        '"""',
        "from __future__ import annotations",
        "",
        "from typing import Annotated, ClassVar, Generic, Self, TypeVar",
        "from uuid import UUID",
        "",
        "from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, model_validator",
        "",
        "from domain.json_types import JsonFloat, JsonObject, JsonValue, validate_json_object",
        "",
        "",
        "RuntimeCardId = Annotated[int, Field(strict=True, gt=0)]",
        "ArchivedCardId = UUID",
        "CardIdT = TypeVar(\"CardIdT\")",
        "StrictInt = Annotated[int, Field(strict=True)]",
        "StrictFloat = Annotated[float, Field(strict=True, allow_inf_nan=False)]",
        "JsonNumber = StrictInt | StrictFloat",
        "StrictBool = Annotated[bool, Field(strict=True)]",
        "type NonNullJsonValue = str | int | JsonFloat | bool | list[JsonValue] | dict[str, JsonValue]",
        "",
        "",
        "class _OpenWorkspaceModel(BaseModel):",
        "    model_config = ConfigDict(extra=\"allow\", frozen=True)",
        "    __pydantic_extra__: dict[str, JsonValue]",
        "    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset()",
        "",
        "    @model_validator(mode=\"after\")",
        "    def optional_fields_are_not_null(self) -> Self:",
        "        for name in self.optional_non_null_fields:",
        "            if name in self.model_fields_set and getattr(self, name) is None:",
        "                raise ValueError(f\"{name} must not be null\")",
        "        return self",
        "",
        "",
        "class WorkspaceDocumentEnvelope(_OpenWorkspaceModel):",
        "    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset({",
        "        'schemaVersion', 'activeBoardIndex', 'profile',",
        "    })",
        "    schemaVersion: Annotated[int, Field(strict=True)] | None = Field(default=None)",
        "    activeBoardIndex: Annotated[int, Field(strict=True)] | None = Field(default=None)",
        "    profile: JsonObject | None = Field(default=None)",
        "",
        "",
        "class _WorkspaceActiveDocumentModel(WorkspaceDocumentEnvelope):",
        "    pass",
        "",
        "",
        "class _WorkspaceBoardModel(_OpenWorkspaceModel):",
        "    pass",
        "",
        "",
        "class _WorkspaceLoadFailureModel(_OpenWorkspaceModel):",
        "    pass",
        "",
        "",
        "class _WorkspaceReviewModel(_OpenWorkspaceModel):",
        "    pass",
        "",
        "",
        "class _WorkspaceSessionModel(_OpenWorkspaceModel):",
        "    pass",
        "",
        "",
    ]
    for index, (name, node) in enumerate(classes):
        lines.extend(_render_class(name, node, names))
        lines.extend(["", ""])
        if index == len(classes) - 1:
            lines.extend([
                "RuntimeWorkspaceDocument = ActiveWorkspaceDocument[RuntimeCardId]",
                "ArchivedWorkspaceDocument = ActiveWorkspaceDocument[ArchivedCardId]",
                "",
                "",
                "_RUNTIME_WORKSPACE_DOCUMENT_ADAPTER = TypeAdapter(RuntimeWorkspaceDocument)",
                "_ARCHIVED_WORKSPACE_DOCUMENT_ADAPTER = TypeAdapter(ArchivedWorkspaceDocument)",
                "",
                "",
                "def decode_runtime_workspace_document(value: object) -> RuntimeWorkspaceDocument:",
                "    return _RUNTIME_WORKSPACE_DOCUMENT_ADAPTER.validate_python(",
                "        validate_json_object(value),",
                "    )",
                "",
                "",
                "def decode_archived_workspace_document(value: object) -> ArchivedWorkspaceDocument:",
                "    return _ARCHIVED_WORKSPACE_DOCUMENT_ADAPTER.validate_python(",
                "        validate_json_object(value),",
                "    )",
                "",
                "",
                "def workspace_document_to_json_object(document: BaseModel) -> JsonObject:",
                "    return validate_json_object(",
                "        document.model_dump(mode=\"json\", exclude_unset=True),",
                "    )",
                "",
            ])
    return "\n".join(lines)


def _generate() -> str:
    raw: object = json.loads(_RESOURCE_PATH.read_text(encoding="utf-8"))
    contract = decode_workspace_document_contract(raw)
    root = _build_tree(contract.card_id_reference_paths)
    _apply_structural_fields(root, contract)
    classes, names = _collect_classes(root)
    return _render(classes, names)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    arguments = parser.parse_args()
    generated = _generate()
    if arguments.check:
        if not _OUTPUT_PATH.exists() or _OUTPUT_PATH.read_text(encoding="utf-8") != generated:
            raise SystemExit(
                "Generated Workspace document models are stale. "
                "Run python -m scripts.generate_workspace_document_models."
            )
        return
    _OUTPUT_PATH.write_text(generated, encoding="utf-8")


if __name__ == "__main__":
    main()
