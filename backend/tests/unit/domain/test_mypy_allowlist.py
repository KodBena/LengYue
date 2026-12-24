"""tests/unit/domain/test_mypy_allowlist.py
Tests for legacy mypy allowlist integrity enforcement.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import pytest

from scripts import check_mypy_allowlist as allowlist_guard

pytestmark = pytest.mark.unit


def _config(*modules: str) -> str:
    return "".join(
        f"\n[mypy-{module}]\nignore_errors = True\n" for module in modules
    )


def _configure_guard(monkeypatch, tmp_path, current_modules, base_modules, base_paths):
    backend_root = tmp_path / "backend"
    for module in current_modules:
        module_path = backend_root.joinpath(*module.split(".")).with_suffix(".py")
        module_path.parent.mkdir(parents=True, exist_ok=True)
        module_path.write_text("", encoding="utf-8")
    (backend_root / "mypy.ini").write_text(
        _config(*current_modules), encoding="utf-8",
    )

    monkeypatch.setattr(allowlist_guard, "_BACKEND_ROOT", backend_root)
    monkeypatch.setattr(allowlist_guard, "_REPOSITORY_ROOT", tmp_path)
    monkeypatch.setattr(allowlist_guard, "_base_commit", lambda base: "base-commit")
    monkeypatch.setattr(
        allowlist_guard, "_base_config", lambda commit: _config(*base_modules),
    )
    monkeypatch.setattr(
        allowlist_guard, "_base_python_paths", lambda commit: base_paths,
    )


def test_allowlist_guard_rejects_new_module_entries(monkeypatch, tmp_path):
    _configure_guard(
        monkeypatch,
        tmp_path,
        current_modules=("domain.existing", "domain.added"),
        base_modules=("domain.existing",),
        base_paths={"backend/domain/existing.py"},
    )

    with pytest.raises(RuntimeError, match="allowlist grew"):
        allowlist_guard.check_allowlist("base")


def test_allowlist_guard_rejects_modules_absent_from_base(monkeypatch, tmp_path):
    _configure_guard(
        monkeypatch,
        tmp_path,
        current_modules=("domain.new_module",),
        base_modules=("domain.new_module",),
        base_paths=set(),
    )

    with pytest.raises(RuntimeError, match="did not exist in base revision"):
        allowlist_guard.check_allowlist("base")


def test_allowlist_guard_rejects_empty_allowlist(monkeypatch, tmp_path):
    backend_root = tmp_path / "backend"
    backend_root.mkdir()
    (backend_root / "mypy.ini").write_text("", encoding="utf-8")
    monkeypatch.setattr(allowlist_guard, "_BACKEND_ROOT", backend_root)

    with pytest.raises(RuntimeError, match="unexpectedly empty"):
        allowlist_guard.check_allowlist("base")


def test_allowlist_guard_rejects_allowlisted_module_that_no_longer_exists(
    monkeypatch, tmp_path,
):
    _configure_guard(
        monkeypatch,
        tmp_path,
        current_modules=("domain.removed",),
        base_modules=("domain.removed",),
        base_paths={"backend/domain/removed.py"},
    )
    (tmp_path / "backend/domain/removed.py").unlink()

    with pytest.raises(RuntimeError, match="no longer exists"):
        allowlist_guard.check_allowlist("base")
