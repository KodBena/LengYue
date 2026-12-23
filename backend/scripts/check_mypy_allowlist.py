"""backend/scripts/check_mypy_allowlist.py

Check that the legacy mypy allowlist cannot grow silently during a PR.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import argparse
import configparser
from pathlib import Path
import subprocess


_BACKEND_ROOT = Path(__file__).resolve().parents[1]
_REPOSITORY_ROOT = _BACKEND_ROOT.parent
_GATE_ROOTS = ("domain", "scripts", "repositories")
_ALLOWLIST_ROOTS = (*_GATE_ROOTS, "core")


def _read_allowlist(config_text: str) -> set[str]:
    parser = configparser.ConfigParser()
    parser.read_string(config_text)
    modules: set[str] = set()
    for section in parser.sections():
        if not section.startswith("mypy-"):
            continue
        if parser.get(section, "ignore_errors", fallback="false").lower() == "true":
            modules.add(section.removeprefix("mypy-"))
    return modules


def _git(arguments: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(_REPOSITORY_ROOT), *arguments],
        capture_output=True,
        text=True,
        check=False,
    )


def _require_git(result: subprocess.CompletedProcess[str], description: str) -> str:
    if result.returncode != 0:
        raise RuntimeError(f"Unable to {description}: {result.stderr.strip()}")
    return result.stdout


def _base_commit(base: str) -> str:
    return _require_git(
        _git(["rev-parse", "--verify", f"{base}^{{commit}}"]),
        f"resolve base revision {base!r}",
    ).strip()


def _base_config(commit: str) -> str | None:
    listing = _require_git(
        _git(["ls-tree", commit, "--", "backend/mypy.ini"]),
        "inspect the base mypy config",
    )
    if not listing.strip():
        return None
    return _require_git(
        _git(["show", f"{commit}:backend/mypy.ini"]),
        "read the base mypy config",
    )


def _base_python_paths(commit: str) -> set[str]:
    roots = [f"backend/{root}" for root in _ALLOWLIST_ROOTS]
    output = _require_git(
        _git(["ls-tree", "-r", "--name-only", commit, "--", *roots]),
        "list base Python sources",
    )
    return set(output.splitlines())


def _module_paths(module: str) -> tuple[str, str]:
    module_path = f"backend/{module.replace('.', '/')}"
    return f"{module_path}.py", f"{module_path}/__init__.py"


def check_allowlist(base: str) -> None:
    current_text = (_BACKEND_ROOT / "mypy.ini").read_text(encoding="utf-8")
    current_modules = _read_allowlist(current_text)
    if not current_modules:
        raise RuntimeError("The legacy mypy allowlist is unexpectedly empty")

    commit = _base_commit(base)
    base_config = _base_config(commit)
    if base_config is not None:
        base_modules = _read_allowlist(base_config)
        added_modules = current_modules - base_modules
        if added_modules:
            raise RuntimeError(
                "The legacy mypy allowlist grew in this PR: "
                + ", ".join(sorted(added_modules))
                + ". Remediate or remove entries instead; any exception requires "
                "an explicit reviewed gate change."
            )

    base_paths = _base_python_paths(commit)
    for module in sorted(current_modules):
        paths = _module_paths(module)
        if not any(path in base_paths for path in paths):
            raise RuntimeError(
                f"Allowlisted module {module!r} did not exist in base revision "
                f"{commit}; new modules must remain strict by default."
            )
        if not any((_REPOSITORY_ROOT / path).is_file() for path in paths):
            raise RuntimeError(f"Allowlisted module {module!r} no longer exists")

    print(
        f"Legacy mypy allowlist integrity passed for {len(current_modules)} "
        f"pre-existing modules (base {commit})."
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True)
    arguments = parser.parse_args()
    try:
        check_allowlist(arguments.base)
    except (OSError, RuntimeError, configparser.Error) as error:
        raise SystemExit(str(error)) from error


if __name__ == "__main__":
    main()
