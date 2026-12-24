"""repositories/workspace_document_contract_repository.py
Repository adapter for the shipped Workspace document contract.

This module owns resource-file I/O and delegates all shape validation to the
pure domain contract.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from pydantic import ValidationError

from domain.workspace_document_contract import (
    WorkspaceDocumentContract,
    WorkspaceDocumentKey,
    decode_workspace_document_contract,
)


_RESOURCE_PATH = (
    Path(__file__).resolve().parents[1]
    / "resources_data"
    / "workspace-document-contract.json"
)


@lru_cache(maxsize=1)
def load_workspace_document_contract() -> WorkspaceDocumentContract:
    """Load and validate the immutable resource once per backend process."""
    try:
        raw = json.loads(_RESOURCE_PATH.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise RuntimeError(
            f"Unable to read canonical Workspace document contract at {_RESOURCE_PATH}"
        ) from error

    try:
        return decode_workspace_document_contract(raw)
    except ValidationError as error:
        raise RuntimeError(
            f"Canonical Workspace document contract at {_RESOURCE_PATH} is invalid"
        ) from error


def active_workspace_document_key() -> WorkspaceDocumentKey:
    """Return the validated active Workspace document key."""
    return WorkspaceDocumentKey(
        load_workspace_document_contract().active_workspace_document_key
    )
