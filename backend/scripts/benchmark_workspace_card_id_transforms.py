"""Compare old Workspace JSON projection and the typed CardId traversal.

Run from backend/:
    python scripts/benchmark_workspace_card_id_transforms.py

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

from collections.abc import Callable
from copy import deepcopy
import json
from statistics import median
from time import process_time
from typing import TypeGuard
from uuid import NAMESPACE_URL, UUID, uuid5

from domain.workspace_card_ids import archive_workspace_card_ids, restore_workspace_card_ids
from domain.workspace_document_contract import (
    ArchivedWorkspaceDocument,
    RuntimeWorkspaceDocument,
    WorkspaceCardIdArrayItems,
    WorkspaceCardIdField,
    WorkspaceCardIdMappingValues,
    WorkspaceCardIdPathStep,
    decode_archived_workspace_document,
    decode_runtime_workspace_document,
    parse_workspace_card_id_reference_path,
    workspace_document_to_json_object,
)
from repositories.workspace_document_contract_repository import load_workspace_document_contract


BOARD_COUNT = 2_000
BOARD_EXTENSION_BYTES = 4_500
MEASURED_ROUNDS = 3


def is_json_object(value: object) -> TypeGuard[dict[str, object]]:
    return isinstance(value, dict) and all(isinstance(key, str) for key in value)


def is_json_array(value: object) -> TypeGuard[list[object]]:
    return isinstance(value, list)


def workspace_payload() -> dict[str, object]:
    opaque_value = "x" * BOARD_EXTENSION_BYTES
    boards: list[dict[str, object]] = []
    reviews: dict[str, object] = {}
    for card_id in range(1, BOARD_COUNT + 1):
        board_id = f"board-{card_id}"
        boards.append({
            "id": board_id,
            "sourceCardId": card_id,
            "opaqueExtension": {"payload": opaque_value, "ordinal": card_id},
        })
        reviews[board_id] = {
            "queue": [card_id],
            "grindReviewedCardIds": [card_id],
            "grindPendingCardIds": [card_id],
            "loadFailure": None,
        }
    return {
        "schemaVersion": 86,
        "boards": boards,
        "session": {"reviews": reviews},
        "opaqueDocumentExtension": {"preserved": True},
    }


def replace_path(
    value: object,
    steps: tuple[WorkspaceCardIdPathStep, ...],
    position: int,
    transform: Callable[[object], object],
    location: str,
) -> object:
    if position == len(steps):
        return transform(value)
    step = steps[position]
    if isinstance(step, WorkspaceCardIdField):
        if not is_json_object(value):
            raise ValueError(f"legacy Workspace path at {location or '<root>'} must be an object")
        if step.name not in value:
            if step.marker == "?":
                return value
            raise ValueError(f"legacy Workspace field {step.name!r} is missing")
        field_value = value[step.name]
        field_location = f"{location}.{step.name}" if location else step.name
        if field_value is None:
            if step.marker == "~":
                return value
            raise ValueError(f"legacy Workspace path {field_location} must not be null")
        value[step.name] = replace_path(
            field_value, steps, position + 1, transform, field_location,
        )
        return value
    if isinstance(step, WorkspaceCardIdMappingValues):
        if not is_json_object(value):
            raise ValueError(f"legacy Workspace mapping at {location} must be an object")
        for key, entry in tuple(value.items()):
            entry_location = f"{location}[{key!r}]"
            if entry is None:
                raise ValueError(f"legacy Workspace mapping value {entry_location} is null")
            value[key] = replace_path(
                entry, steps, position + 1, transform, entry_location,
            )
        return value
    if isinstance(step, WorkspaceCardIdArrayItems):
        if not is_json_array(value):
            raise ValueError(f"legacy Workspace path {location} must be an array")
        for index, entry in enumerate(value):
            entry_location = f"{location}[{index}]"
            if entry is None:
                if step.nullable:
                    continue
                raise ValueError(f"legacy Workspace CardId at {entry_location} is null")
            value[index] = replace_path(
                entry, steps, position + 1, transform, entry_location,
            )
        return value
    raise TypeError(f"unknown Workspace CardId path step: {step!r}")


def legacy_archive(
    runtime: RuntimeWorkspaceDocument,
    source_ids: dict[int, UUID],
    paths: tuple[tuple[WorkspaceCardIdPathStep, ...], ...],
) -> ArchivedWorkspaceDocument:
    working: object = deepcopy(workspace_document_to_json_object(runtime))

    def archive(value: object) -> object:
        if type(value) is not int or value <= 0:
            raise ValueError("legacy runtime CardId must be a positive integer")
        public_id = source_ids.get(value)
        if public_id is None:
            raise ValueError(f"legacy runtime CardId {value} has no public identity")
        return str(public_id)

    for path in paths:
        working = replace_path(working, path, 0, archive, "")
    return decode_archived_workspace_document(working)


def legacy_restore(
    archived: ArchivedWorkspaceDocument,
    target_ids: dict[UUID, int],
    paths: tuple[tuple[WorkspaceCardIdPathStep, ...], ...],
) -> RuntimeWorkspaceDocument:
    working: object = deepcopy(workspace_document_to_json_object(archived))

    def restore(value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("legacy archived CardId must be a UUID string")
        public_id = UUID(value)
        target_id = target_ids.get(public_id)
        if target_id is None:
            raise ValueError(f"legacy archived CardId {public_id} is absent from target")
        return target_id

    for path in paths:
        working = replace_path(working, path, 0, restore, "")
    return decode_runtime_workspace_document(working)


def legacy_round_trip(
    payload: dict[str, object],
    source_ids: dict[int, UUID],
    target_ids: dict[UUID, int],
    paths: tuple[tuple[WorkspaceCardIdPathStep, ...], ...],
) -> object:
    runtime = decode_runtime_workspace_document(payload)
    archived = legacy_archive(runtime, source_ids, paths)
    archived_wire = workspace_document_to_json_object(archived)
    archived_from_storage = decode_archived_workspace_document(archived_wire)
    restored = legacy_restore(archived_from_storage, target_ids, paths)
    return workspace_document_to_json_object(restored)


def typed_round_trip(
    payload: dict[str, object],
    source_ids: dict[int, UUID],
    target_ids: dict[UUID, int],
) -> object:
    contract = load_workspace_document_contract()
    runtime = decode_runtime_workspace_document(payload)
    archived, _ = archive_workspace_card_ids(runtime, source_ids, contract=contract)
    archived_wire = workspace_document_to_json_object(archived)
    archived_from_storage = decode_archived_workspace_document(archived_wire)
    restored = restore_workspace_card_ids(
        archived_from_storage, target_ids, contract=contract,
    )
    return workspace_document_to_json_object(restored)


def cpu_samples(operation: Callable[[], object]) -> tuple[float, ...]:
    samples: list[float] = []
    for _ in range(MEASURED_ROUNDS):
        started = process_time()
        operation()
        samples.append(process_time() - started)
    return tuple(samples)


def main() -> None:
    contract = load_workspace_document_contract()
    payload = workspace_payload()
    payload_bytes = len(
        json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    )
    source_ids = {
        card_id: uuid5(NAMESPACE_URL, f"workspace-card-benchmark-{card_id}")
        for card_id in range(1, BOARD_COUNT + 1)
    }
    target_ids = {
        public_id: card_id + 10_000 for card_id, public_id in source_ids.items()
    }
    paths = tuple(
        parse_workspace_card_id_reference_path(path)
        for path in contract.card_id_reference_paths
    )
    old_output = legacy_round_trip(payload, source_ids, target_ids, paths)
    new_output = typed_round_trip(payload, source_ids, target_ids)
    if old_output != new_output:
        raise AssertionError("typed traversal changed the persisted output")

    old_cpu = median(cpu_samples(
        lambda: legacy_round_trip(payload, source_ids, target_ids, paths)
    ))
    new_cpu = median(cpu_samples(
        lambda: typed_round_trip(payload, source_ids, target_ids)
    ))
    speedup = old_cpu / new_cpu if new_cpu > 0 else float("inf")

    print(f"Workspace CardId transformation benchmark: {BOARD_COUNT:,} boards")
    print(f"Serialized input: {payload_bytes:,} bytes")
    print(f"Legacy projection/deepcopy/path-walk/decode CPU median: {old_cpu:.6f}s")
    print(f"Typed model traversal/reconstruction CPU median: {new_cpu:.6f}s")
    print(f"Measured speedup: {speedup:.3f}x")
    print("Output equivalence: exact")


if __name__ == "__main__":
    main()
