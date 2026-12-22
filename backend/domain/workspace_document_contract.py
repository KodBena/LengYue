"""Pure domain contract for the active Workspace document identity.

This module defines and validates the cross-language value. Resource loading
belongs to the repository adapter, not this domain module.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from typing import NewType

from pydantic import BaseModel, ConfigDict, Field


WorkspaceDocumentKey = NewType("WorkspaceDocumentKey", str)


class WorkspaceDocumentContract(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    active_workspace_document_key: str = Field(
        strict=True,
        min_length=1,
        pattern=r"^[a-z0-9][a-z0-9_-]*$",
    )


def decode_workspace_document_contract(value: object) -> WorkspaceDocumentContract:
    """Translate untrusted resource data into the closed contract type."""
    return WorkspaceDocumentContract.model_validate(value)
