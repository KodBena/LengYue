"""backend/tests/integration/test_workspace_schema_version_wrapper.py

Exercise the Docker wrapper's hand-off through the shared schema parser.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

pytestmark = pytest.mark.integration

BACKEND_ROOT = Path(__file__).resolve().parents[2]
REPOSITORY_ROOT = BACKEND_ROOT.parent


def _write_executable(path: Path, content: str) -> None:
    path.write_text(content, encoding="utf-8")
    path.chmod(0o755)


def _run_wrapper(
    tmp_path: Path,
    declaration: str,
) -> tuple[subprocess.CompletedProcess[str], Path, Path]:
    repository_root = tmp_path / "repository"
    backend_root = repository_root / "backend"
    (backend_root / "domain").mkdir(parents=True)
    (backend_root / "scripts").mkdir()
    (repository_root / "scripts").mkdir()
    schema_path = (
        repository_root
        / "frontend"
        / "src"
        / "store"
        / "migrations.ts"
    )
    schema_path.parent.mkdir(parents=True)
    schema_path.write_text(declaration, encoding="utf-8")

    shutil.copyfile(
        BACKEND_ROOT / "domain" / "workspace_schema_version.py",
        backend_root / "domain" / "workspace_schema_version.py",
    )
    shutil.copyfile(
        BACKEND_ROOT / "scripts" / "read_workspace_schema_version.py",
        backend_root / "scripts" / "read_workspace_schema_version.py",
    )
    shutil.copyfile(
        REPOSITORY_ROOT / "scripts" / "docker-compose-with-build-identity.sh",
        repository_root / "scripts" / "docker-compose-with-build-identity.sh",
    )

    fake_bin = tmp_path / "bin"
    fake_bin.mkdir()
    (fake_bin / "python3").symlink_to(sys.executable)
    _write_executable(
        fake_bin / "git",
        """#!/bin/sh
case "$*" in
  *"rev-parse --verify HEAD")
    printf '%s\\n' '0123456789abcdef0123456789abcdef01234567'
    ;;
  *"symbolic-ref --quiet --short HEAD")
    printf '%s\\n' 'fixture-branch'
    ;;
  *"status --porcelain --untracked-files=normal")
    ;;
  *)
    printf 'unexpected git invocation: %s\\n' "$*" >&2
    exit 97
    ;;
esac
""",
    )
    _write_executable(
        fake_bin / "docker",
        """#!/bin/sh
printf '%s' "$LENGYUE_WORKSPACE_SCHEMA_VERSION" > "$WORKSPACE_SCHEMA_CAPTURE"
printf '%s\\n' "$*" > "$DOCKER_ARGUMENTS_CAPTURE"
""",
    )

    schema_capture = tmp_path / "workspace-schema-version.txt"
    arguments_capture = tmp_path / "docker-arguments.txt"
    environment = os.environ.copy()
    environment["PATH"] = f"{fake_bin}{os.pathsep}{os.defpath}"
    environment["WORKSPACE_SCHEMA_CAPTURE"] = str(schema_capture)
    environment["DOCKER_ARGUMENTS_CAPTURE"] = str(arguments_capture)
    environment.pop("LENGYUE_WORKSPACE_SCHEMA_VERSION", None)

    wrapper = repository_root / "scripts" / "docker-compose-with-build-identity.sh"
    result = subprocess.run(
        ["/bin/bash", str(wrapper), "config"],
        cwd=repository_root,
        env=environment,
        capture_output=True,
        text=True,
        check=False,
    )
    return result, schema_capture, arguments_capture


def test_docker_wrapper_passes_the_shared_parser_value_to_compose(tmp_path):
    result, schema_capture, arguments_capture = _run_wrapper(
        tmp_path,
        "export const CURRENT_SCHEMA_VERSION = 86;\n",
    )

    assert result.returncode == 0, result.stderr
    assert schema_capture.read_text(encoding="utf-8") == "86"
    assert arguments_capture.read_text(encoding="utf-8").strip().endswith("config")


def test_docker_wrapper_refuses_an_ambiguous_schema_declaration(tmp_path):
    result, schema_capture, _ = _run_wrapper(
        tmp_path,
        (
            "export const CURRENT_SCHEMA_VERSION = 86;\n"
            "export const CURRENT_SCHEMA_VERSION = 87;\n"
        ),
    )

    assert result.returncode != 0
    assert "multiple exported CURRENT_SCHEMA_VERSION declarations" in result.stderr
    assert not schema_capture.exists()
