"""backend/domain/workspace_document_models.py

GENERATED FILE — do not edit by hand.
Source: backend/resources_data/workspace-document-contract.json
Regenerate with: python -m scripts.generate_workspace_document_models

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from typing import Annotated, ClassVar, Generic, Self, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, model_validator

from domain.json_types import JsonObject, validate_json_object


RuntimeCardId = Annotated[int, Field(strict=True, gt=0)]
ArchivedCardId = UUID
CardIdT = TypeVar("CardIdT")


class _OpenWorkspaceModel(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)
    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="after")
    def optional_fields_are_not_null(self) -> Self:
        for name in self.optional_non_null_fields:
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} must not be null")
        return self


class WorkspaceDocumentEnvelope(_OpenWorkspaceModel):
    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset({
        'schemaVersion', 'activeBoardIndex', 'profile',
    })
    schemaVersion: Annotated[int, Field(strict=True)] | None = Field(default=None)
    activeBoardIndex: Annotated[int, Field(strict=True)] | None = Field(default=None)
    profile: JsonObject | None = Field(default=None)


class BoardsItem(_OpenWorkspaceModel, Generic[CardIdT]):
    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset({'sourceCardId'})
    sourceCardId: CardIdT | None = Field(default=None)


class LoadFailureFields(_OpenWorkspaceModel, Generic[CardIdT]):
    cardId: CardIdT


class ReviewsEntry(_OpenWorkspaceModel, Generic[CardIdT]):
    queue: list[CardIdT]
    grindReviewedCardIds: list[CardIdT]
    grindPendingCardIds: list[CardIdT]
    loadFailure: LoadFailureFields[CardIdT] | None


class SessionFields(_OpenWorkspaceModel, Generic[CardIdT]):
    reviews: dict[str, ReviewsEntry[CardIdT]]


class ActiveWorkspaceDocument(WorkspaceDocumentEnvelope, Generic[CardIdT]):
    boards: list[BoardsItem[CardIdT]]
    session: SessionFields[CardIdT]


RuntimeWorkspaceDocument = ActiveWorkspaceDocument[RuntimeCardId]
ArchivedWorkspaceDocument = ActiveWorkspaceDocument[ArchivedCardId]


_RUNTIME_WORKSPACE_DOCUMENT_ADAPTER = TypeAdapter(RuntimeWorkspaceDocument)
_ARCHIVED_WORKSPACE_DOCUMENT_ADAPTER = TypeAdapter(ArchivedWorkspaceDocument)


def decode_runtime_workspace_document(value: object) -> RuntimeWorkspaceDocument:
    return _RUNTIME_WORKSPACE_DOCUMENT_ADAPTER.validate_python(
        validate_json_object(value),
    )


def decode_archived_workspace_document(value: object) -> ArchivedWorkspaceDocument:
    return _ARCHIVED_WORKSPACE_DOCUMENT_ADAPTER.validate_python(
        validate_json_object(value),
    )


def workspace_document_to_json_object(document: BaseModel) -> JsonObject:
    return validate_json_object(
        document.model_dump(mode="json", exclude_unset=True),
    )
