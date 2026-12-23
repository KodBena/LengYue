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

from domain.json_types import JsonFloat, JsonObject, JsonValue, validate_json_object


RuntimeCardId = Annotated[int, Field(strict=True, gt=0)]
ArchivedCardId = UUID
CardIdT = TypeVar("CardIdT")
StrictInt = Annotated[int, Field(strict=True)]
StrictFloat = Annotated[float, Field(strict=True, allow_inf_nan=False)]
JsonNumber = StrictInt | StrictFloat
StrictBool = Annotated[bool, Field(strict=True)]
type NonNullJsonValue = str | int | JsonFloat | bool | list[JsonValue] | dict[str, JsonValue]


class _OpenWorkspaceModel(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)
    __pydantic_extra__: dict[str, JsonValue]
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


class _WorkspaceActiveDocumentModel(WorkspaceDocumentEnvelope):
    pass


class _WorkspaceBoardModel(_OpenWorkspaceModel):
    pass


class _WorkspaceLoadFailureModel(_OpenWorkspaceModel):
    pass


class _WorkspaceReviewModel(_OpenWorkspaceModel):
    pass


class _WorkspaceSessionModel(_OpenWorkspaceModel):
    pass


class BoardsItem(_WorkspaceBoardModel, Generic[CardIdT]):
    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset({'sourceCardId', 'analysisRanges', 'captures', 'clientGameId', 'currentNodeId', 'games', 'id', 'maxVisitsTarget', 'nodes', 'rootNodeId', 'sourceFileName', 'stones', 'turn'})
    sourceCardId: CardIdT | None = Field(default=None)
    analysisRanges: JsonObject | None = Field(default=None)
    captures: JsonObject | None = Field(default=None)
    clientGameId: str | None = Field(default=None)
    currentNodeId: str | None = Field(default=None)
    games: JsonObject | None = Field(default=None)
    id: str | None = Field(default=None)
    koPoint: JsonObject | None = Field(default=None)
    maxVisitsTarget: JsonNumber | None = Field(default=None)
    nodes: JsonObject | None = Field(default=None)
    rootNodeId: str | None = Field(default=None)
    sourceFileName: str | None = Field(default=None)
    stones: JsonObject | None = Field(default=None)
    turn: str | None = Field(default=None)


class LoadFailureFields(_WorkspaceLoadFailureModel, Generic[CardIdT]):
    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset({'detail', 'index', 'kind'})
    cardId: CardIdT
    detail: str | None = Field(default=None)
    index: JsonNumber | None = Field(default=None)
    kind: str | None = Field(default=None)


class ReviewsEntry(_WorkspaceReviewModel, Generic[CardIdT]):
    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset({'currentIndex', 'grindRound', 'persistence', 'reviewAttemptId', 'reviewMode', 'status', 'userMoveScores', 'userMovesCount', 'visitedQueueIndices'})
    queue: list[CardIdT]
    grindReviewedCardIds: list[CardIdT]
    grindPendingCardIds: list[CardIdT]
    loadFailure: LoadFailureFields[CardIdT] | None
    currentIndex: JsonNumber | None = Field(default=None)
    feedback: JsonObject | None = Field(default=None)
    grindRound: JsonNumber | None = Field(default=None)
    persistence: NonNullJsonValue | None = Field(default=None)
    reviewAttemptId: JsonNumber | None = Field(default=None)
    reviewMode: NonNullJsonValue | None = Field(default=None)
    startingNodeId: str | None = Field(default=None)
    status: str | None = Field(default=None)
    userMoveScores: list[JsonValue] | None = Field(default=None)
    userMovesCount: JsonNumber | None = Field(default=None)
    visitedQueueIndices: list[JsonValue] | None = Field(default=None)
    visitsOverride: JsonNumber | None = Field(default=None)


class SessionFields(_WorkspaceSessionModel, Generic[CardIdT]):
    optional_non_null_fields: ClassVar[frozenset[str]] = frozenset({'id', 'profileId', 'ui'})
    reviews: dict[str, ReviewsEntry[CardIdT]]
    id: str | None = Field(default=None)
    profileId: str | None = Field(default=None)
    ui: JsonObject | None = Field(default=None)


class ActiveWorkspaceDocument(_WorkspaceActiveDocumentModel, Generic[CardIdT]):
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
