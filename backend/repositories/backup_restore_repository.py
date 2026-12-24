"""repositories/backup_restore_repository.py

Compatibility facade for the established restore adapter API.
Implementations are owned by the transaction, root-policy, and unit-adapter
modules; this file contains no persistence or policy implementation.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from repositories.backup_restore_transaction import (
    RestoreTransactionSession,
    restore_transaction,
)
from repositories.backup_restore_roots import (
    ExplicitlyDetachedLibraryRoot,
    LibraryRestoreCardMode,
    LibraryRootDisposition,
    LibraryRootReference,
    LibraryRootRestorePlan,
    LibraryRootRestorePolicy,
    MatchedLibraryRoot,
    PreserveExistingCards,
    ReplaceCardsFromArchive,
    archive_library_root_references,
    build_library_root_restore_plan,
    preflight_archived_library_roots,
    preflight_existing_library_roots,
)
from repositories.backup_restore_cards import restore_cards
from repositories.backup_restore_library import restore_library
from repositories.backup_restore_workspace import restore_workspace
from repositories.backup_restore_analysis import restore_analysis


__all__ = [
    "ExplicitlyDetachedLibraryRoot",
    "LibraryRestoreCardMode",
    "LibraryRootDisposition",
    "LibraryRootReference",
    "LibraryRootRestorePlan",
    "LibraryRootRestorePolicy",
    "MatchedLibraryRoot",
    "PreserveExistingCards",
    "ReplaceCardsFromArchive",
    "RestoreTransactionSession",
    "archive_library_root_references",
    "build_library_root_restore_plan",
    "preflight_archived_library_roots",
    "preflight_existing_library_roots",
    "restore_analysis",
    "restore_cards",
    "restore_library",
    "restore_transaction",
    "restore_workspace",
]
