"""backend/domain/workspace_document_contract.py

Typed boundary for the canonical active Workspace document contract.

The JSON resource is the sole cross-language authority. Consumers obtain the
key through this validated accessor rather than defining their own literal.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import NewType

from pydantic import BaseModel, ConfigDict, Field, ValidationError


WorkspaceDocumentKey = NewType("WorkspaceDocumentKey", str)

_CONTRACT_PATH = (
    Path(__file__).resolve().parents[1]
    / "resources_data"
    / "workspace-document-contract.json"
)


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


@lru_cache(maxsize=1)
def load_workspace_document_contract() -> WorkspaceDocumentContract:
    """Load and validate the immutable resource once per backend process."""
    try:
        raw = json.loads(_CONTRACT_PATH.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise RuntimeError(
            f"Unable to read canonical Workspace document contract at {_CONTRACT_PATH}"
        ) from error

    try:
        return decode_workspace_document_contract(raw)
    except ValidationError as error:
        raise RuntimeError(
            f"Canonical Workspace document contract at {_CONTRACT_PATH} is invalid"
        ) from error


def active_workspace_document_key() -> WorkspaceDocumentKey:
    """Return the validated active Workspace document key."""
    return WorkspaceDocumentKey(
        load_workspace_document_contract().active_workspace_document_key
    )
