"""ZIP entry codec and provenance discovery for study backups."""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import zipfile
from pathlib import Path
from typing import Iterable, TypeVar
from uuid import UUID

from pydantic import BaseModel

from domain.backup_archive import (
    ArchiveEntry,
    BackupManifest,
    BuildIdentity,
    BranchBuildIdentity,
    DetachedBuildIdentity,
    ExcludedUnit,
    IncludedUnit,
    UnknownBuildIdentity,
    UnitName,
)

T = TypeVar("T", bound=BaseModel)
MAX_ARCHIVE_BYTES = 6 * 1024 * 1024 * 1024


def source_build_identity(repository_root: Path) -> BuildIdentity:
    try:
        commit = subprocess.run(
            ["git", "-C", str(repository_root), "rev-parse", "--verify", "HEAD"],
            check=True, capture_output=True, text=True,
        ).stdout.strip()
        status = subprocess.run(
            ["git", "-C", str(repository_root), "status", "--porcelain"],
            check=True, capture_output=True, text=True,
        ).stdout
    except (OSError, subprocess.CalledProcessError) as error:
        return UnknownBuildIdentity(
            kind="unknown", reason=f"git identity unavailable: {error}",
        )

    dirty = bool(status.strip())
    branch = subprocess.run(
        ["git", "-C", str(repository_root), "symbolic-ref", "--quiet", "--short", "HEAD"],
        capture_output=True, text=True,
    )
    if branch.returncode == 0 and branch.stdout.strip():
        return BranchBuildIdentity(
            kind="branch", branch=branch.stdout.strip(),
            commit=commit, dirty=dirty,
        )
    return DetachedBuildIdentity(kind="detached", commit=commit, dirty=dirty)


def current_workspace_schema_version(repository_root: Path) -> int:
    path = repository_root / "frontend" / "src" / "store" / "migrations.ts"
    content = path.read_text(encoding="utf-8")
    match = re.search(
        r"CURRENT_SCHEMA_VERSION\s*(?::\s*[A-Za-z0-9_<>, ]+)?\s*=\s*(\d+)",
        content,
    )
    if match is None:
        raise RuntimeError(f"cannot identify CURRENT_SCHEMA_VERSION in {path}")
    return int(match.group(1))


def write_jsonl(
    archive: zipfile.ZipFile,
    unit: UnitName,
    path: str,
    records: Iterable[BaseModel],
) -> ArchiveEntry:
    info = zipfile.ZipInfo(path)
    info.compress_type = zipfile.ZIP_DEFLATED
    digest = hashlib.sha256()
    size = 0
    count = 0
    with archive.open(info, "w", force_zip64=True) as output:
        for record in records:
            line = (
                json.dumps(
                    record.model_dump(mode="json"),
                    separators=(",", ":"), ensure_ascii=False,
                ).encode("utf-8") + b"\n"
            )
            output.write(line)
            digest.update(line)
            size += len(line)
            count += 1
    return ArchiveEntry(
        unit=unit, path=path, sha256=digest.hexdigest(),
        byte_size=size, record_count=count,
    )


def write_json_record(
    archive: zipfile.ZipFile, unit: UnitName, path: str, record: BaseModel,
) -> ArchiveEntry:
    return write_bytes(
        archive, unit, path,
        json.dumps(
            record.model_dump(mode="json"),
            separators=(",", ":"), ensure_ascii=False,
        ).encode("utf-8"),
        record_count=1, compress=True,
    )


def write_bytes(
    archive: zipfile.ZipFile,
    unit: UnitName,
    path: str,
    payload: bytes,
    *,
    record_count: int | None = None,
    compress: bool = False,
) -> ArchiveEntry:
    info = zipfile.ZipInfo(path)
    info.compress_type = zipfile.ZIP_DEFLATED if compress else zipfile.ZIP_STORED
    with archive.open(info, "w", force_zip64=True) as output:
        output.write(payload)
    return ArchiveEntry(
        unit=unit, path=path, sha256=hashlib.sha256(payload).hexdigest(),
        byte_size=len(payload), record_count=record_count,
    )


def verify_archive(archive: zipfile.ZipFile) -> BackupManifest:
    infos = archive.infolist()
    names = [item.filename for item in infos]
    if len(names) != len(set(names)):
        raise ValueError("archive contains duplicate ZIP entry names")
    if "manifest.json" not in names:
        raise ValueError("archive has no manifest.json")
    manifest = BackupManifest.model_validate_json(archive.read("manifest.json"))

    expected = {"manifest.json"}
    entries: list[ArchiveEntry] = []
    for unit_name, state in manifest.units.items():
        if isinstance(state, ExcludedUnit):
            continue
        if not isinstance(state, IncludedUnit):
            raise TypeError(f"unknown unit state: {type(state).__name__}")
        for entry in state.entries:
            _validate_unit_path(unit_name, entry.path)
            expected.add(entry.path)
            entries.append(entry)

    if set(names) != expected:
        raise ValueError(
            "ZIP entries do not match the manifest; "
            f"unlisted={sorted(set(names) - expected)}, "
            f"missing={sorted(expected - set(names))}"
        )

    total_size = sum(entry.byte_size for entry in entries)
    if total_size > MAX_ARCHIVE_BYTES:
        raise ValueError(
            f"archive expands to {total_size} bytes, above the "
            f"{MAX_ARCHIVE_BYTES}-byte safety limit"
        )

    for entry in entries:
        info = archive.getinfo(entry.path)
        if info.file_size != entry.byte_size:
            raise ValueError(f"{entry.path}: ZIP size differs from manifest")
        digest = hashlib.sha256()
        actual_size = 0
        with archive.open(entry.path, "r") as source:
            while chunk := source.read(1024 * 1024):
                digest.update(chunk)
                actual_size += len(chunk)
        if actual_size != entry.byte_size or digest.hexdigest() != entry.sha256:
            raise ValueError(f"{entry.path}: checksum or byte-size verification failed")
    return manifest


def _validate_unit_path(unit: UnitName, path: str) -> None:
    fixed = {
        "cards": {"units/cards.jsonl", "units/cards-metadata.json"},
        "library": {"units/library.jsonl", "units/library-metadata.json"},
        "workspace": {"units/workspace.jsonl"},
    }
    if unit in fixed:
        if path not in fixed[unit]:
            raise ValueError(f"unexpected {unit} archive path: {path}")
        return
    if path == "units/analysis/index.jsonl":
        return
    prefix = "units/analysis/"
    if path.startswith(prefix) and path.endswith(".bin"):
        candidate = path[len(prefix):-4]
        try:
            UUID(candidate)
        except ValueError as error:
            raise ValueError(f"invalid analysis payload path: {path}") from error
        return
    raise ValueError(f"unexpected analysis archive path: {path}")


def read_jsonl(
    archive: zipfile.ZipFile, path: str, model: type[T],
) -> list[T]:
    records: list[T] = []
    with archive.open(path, "r") as source:
        for line_number, line in enumerate(source, start=1):
            if not line.strip():
                continue
            try:
                records.append(model.model_validate_json(line))
            except Exception as error:
                raise ValueError(
                    f"{path}:{line_number}: record validation failed: {error}"
                ) from error
    return records


def included_units(manifest: BackupManifest) -> set[UnitName]:
    return {
        name for name, state in manifest.units.items()
        if isinstance(state, IncludedUnit)
    }
