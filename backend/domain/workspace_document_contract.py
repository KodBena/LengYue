"""domain/workspace_document_contract.py
Pure domain contracts for the active Workspace document.

The path grammar and closed resource contract live in
`workspace_document_path_contract.py`; CardId-bearing structural models are
generated from that path table in `workspace_document_models.py`. Resource
loading belongs to the repository adapter, not to these domain modules.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from typing import NewType

from domain.workspace_document_models import (
    ActiveWorkspaceDocument as ActiveWorkspaceDocument,
    ArchivedCardId as ArchivedCardId,
    ArchivedWorkspaceDocument as ArchivedWorkspaceDocument,
    RuntimeCardId as RuntimeCardId,
    RuntimeWorkspaceDocument as RuntimeWorkspaceDocument,
    decode_archived_workspace_document as decode_archived_workspace_document,
    decode_runtime_workspace_document as decode_runtime_workspace_document,
    workspace_document_to_json_object as workspace_document_to_json_object,
)
from domain.workspace_document_path_contract import (
    WorkspaceCardIdArrayItems as WorkspaceCardIdArrayItems,
    WorkspaceCardIdField as WorkspaceCardIdField,
    WorkspaceCardIdMappingValues as WorkspaceCardIdMappingValues,
    WorkspaceCardIdPathMarker as WorkspaceCardIdPathMarker,
    WorkspaceCardIdPathStep as WorkspaceCardIdPathStep,
    WorkspaceCardIdReferencePath as WorkspaceCardIdReferencePath,
    WorkspaceCardIdPathTable as WorkspaceCardIdPathTable,
    WorkspaceStructuralField as WorkspaceStructuralField,
    WorkspaceStructuralFieldType as WorkspaceStructuralFieldType,
    WorkspaceDocumentContract as WorkspaceDocumentContract,
    decode_workspace_document_contract as decode_workspace_document_contract,
    parse_workspace_card_id_reference_path as parse_workspace_card_id_reference_path,
)


WorkspaceDocumentKey = NewType("WorkspaceDocumentKey", str)
