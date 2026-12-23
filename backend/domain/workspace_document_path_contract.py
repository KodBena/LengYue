"""backend/domain/workspace_document_path_contract.py

Pure path grammar and closed contract for Workspace CardId references.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


WorkspaceCardIdPathMarker = Literal["?", "~", "!"] | None


@dataclass(frozen=True, slots=True)
class WorkspaceCardIdField:
    name: str
    marker: WorkspaceCardIdPathMarker


@dataclass(frozen=True, slots=True)
class WorkspaceCardIdArrayItems:
    nullable: bool


@dataclass(frozen=True, slots=True)
class WorkspaceCardIdMappingValues:
    pass


WorkspaceCardIdPathStep = (
    WorkspaceCardIdField
    | WorkspaceCardIdArrayItems
    | WorkspaceCardIdMappingValues
)

WorkspaceCardIdReferencePath = Annotated[str, Field(strict=True, min_length=1)]
WorkspaceCardIdPathTable = tuple[WorkspaceCardIdReferencePath, ...]
WorkspaceStructuralFieldType = Literal[
    "string", "number", "integer", "boolean", "object", "array", "json", "cardId",
]


class WorkspaceStructuralField(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    type: WorkspaceStructuralFieldType
    nullable: bool = Field(default=False, strict=True)
    required: bool = Field(default=False, strict=True)


_PATH_SEGMENT = re.compile(
    r"^(?P<name>[A-Za-z][A-Za-z0-9_]*)(?P<field_marker>[?!~])?"
    r"(?P<array>\[\])?(?P<item_marker>[?!~])?$"
)


def _path_marker(value: str | None) -> WorkspaceCardIdPathMarker:
    if value is None:
        return None
    if value == "?":
        return "?"
    if value == "~":
        return "~"
    if value == "!":
        return "!"
    raise ValueError(f"unknown Workspace CardId path marker: {value!r}")


def parse_workspace_card_id_reference_path(
    path: str,
) -> tuple[WorkspaceCardIdPathStep, ...]:
    """Parse one declared path into the shared typed traversal steps."""
    steps: list[WorkspaceCardIdPathStep] = []
    for segment in path.split("."):
        if segment.startswith("*"):
            if segment[1:] not in {"", "?"}:
                raise ValueError(
                    f"invalid Workspace CardId path wildcard: {path!r}"
                )
            steps.append(WorkspaceCardIdMappingValues())
            continue

        match = _PATH_SEGMENT.fullmatch(segment)
        if match is None:
            raise ValueError(f"invalid Workspace CardId reference path: {path!r}")
        name = match.group("name")
        if name is None:
            raise ValueError(f"invalid Workspace CardId reference path: {path!r}")
        array = match.group("array") is not None
        field_marker = _path_marker(match.group("field_marker"))
        item_marker = match.group("item_marker")
        if not array and item_marker is not None:
            raise ValueError(
                f"array-item marker without array in Workspace CardId path: {path!r}"
            )
        if array and item_marker not in {"!", "~"}:
            raise ValueError(
                f"array items require an explicit non-null or nullable marker: {path!r}"
            )
        steps.append(WorkspaceCardIdField(
            name=name,
            marker=field_marker,
        ))
        if array:
            steps.append(WorkspaceCardIdArrayItems(nullable=item_marker == "~"))
    return tuple(steps)


class WorkspaceDocumentContract(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    active_workspace_document_key: str = Field(
        strict=True,
        min_length=1,
        pattern=r"^[a-z0-9][a-z0-9_-]*$",
    )
    card_id_reference_paths: WorkspaceCardIdPathTable = Field(min_length=1)
    structural_fields: dict[str, dict[str, WorkspaceStructuralField]] = Field(
        default_factory=dict,
    )

    @model_validator(mode="after")
    def unique_valid_card_id_reference_paths(self) -> "WorkspaceDocumentContract":
        if len(set(self.card_id_reference_paths)) != len(self.card_id_reference_paths):
            raise ValueError("Workspace CardId reference paths must be unique")
        for path in self.card_id_reference_paths:
            parse_workspace_card_id_reference_path(path)
        return self

    @model_validator(mode="after")
    def valid_structural_field_names(self) -> "WorkspaceDocumentContract":
        for model_name, fields in self.structural_fields.items():
            if not model_name.isidentifier() or not fields:
                raise ValueError("Workspace structural models need a name and fields")
            for field_name in fields:
                if not field_name.isidentifier():
                    raise ValueError(f"invalid Workspace structural field: {field_name!r}")
        return self


def decode_workspace_document_contract(value: object) -> WorkspaceDocumentContract:
    """Translate untrusted resource data into the closed contract type."""
    return WorkspaceDocumentContract.model_validate(value)
