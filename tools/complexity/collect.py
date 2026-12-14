#!/usr/bin/env python3
"""tools/complexity/collect.py — tracked-source complexity census.

Uses Lizard's language readers and cognitive extension. This is a report,
not a gate: thresholds are descriptive and no code is changed.
License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import importlib.metadata
import io
import json
import platform
import statistics
import subprocess
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SUPPORTED = {
    ".py": "python", ".js": "javascript", ".cjs": "javascript",
    ".mjs": "javascript", ".jsx": "javascript", ".ts": "typescript",
    ".tsx": "typescript", ".vue": "vue", ".rs": "rust",
}
INVENTORY_ONLY = {".sql", ".sh", ".lyt"}
NON_FUNCTIONAL = {".css", ".html"}
GENERATED = {"frontend/src/types/backend.ts"}
VENDOR_PREFIXES = ("backend/qeubo/vendor/",)
SOURCE_SUFFIXES = set(SUPPORTED) | INVENTORY_ONLY | NON_FUNCTIONAL


def git(root: Path, *args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=root, check=True, capture_output=True, text=True
    ).stdout


def tracked_paths(root: Path) -> list[str]:
    raw = subprocess.run(
        ["git", "ls-files", "-z"], cwd=root, check=True, capture_output=True
    ).stdout
    return sorted(item.decode("utf-8", "surrogateescape") for item in raw.split(b"\0") if item)


def role_of(path: str) -> str:
    parts = Path(path).parts
    name = Path(path).name.lower()
    if any(part.lower() in {"test", "tests", "__tests__"} for part in parts) or name.startswith("test_") or name.endswith(("_test.py", ".test.ts", ".spec.ts")):
        return "test"
    return "production"


def category_of(path: str) -> str:
    first = Path(path).parts[0] if Path(path).parts else "root"
    return first if first in {"frontend", "backend", "research", "tools", "docs"} else "repository_tools"


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def stats(values: list[int]) -> dict[str, int | float | None]:
    ordered = sorted(values)
    if not ordered:
        return {"count": 0, "mean": None, "median": None, "p90": None, "max": None}
    index = min(len(ordered) - 1, int(0.9 * (len(ordered) - 1) + 0.5))
    return {
        "count": len(ordered),
        "mean": round(statistics.fmean(ordered), 2),
        "median": statistics.median(ordered),
        "p90": ordered[index],
        "max": ordered[-1],
    }


def discover(root: Path, include_generated: bool, include_vendor: bool):
    candidates: list[tuple[str, str]] = []
    inventory: list[dict[str, str]] = []
    for path in tracked_paths(root):
        suffix = Path(path).suffix.lower()
        if suffix not in SOURCE_SUFFIXES:
            continue
        if path in GENERATED and not include_generated:
            inventory.append({"path": path, "status": "excluded_generated", "reason": "generated OpenAPI wire declarations"})
        elif any(path.startswith(prefix) for prefix in VENDOR_PREFIXES) and not include_vendor:
            inventory.append({"path": path, "status": "excluded_vendor", "reason": "third-party vendored code"})
        elif suffix in SUPPORTED:
            candidates.append((path, SUPPORTED[suffix]))
        elif suffix in INVENTORY_ONLY:
            inventory.append({"path": path, "status": "not_measured", "reason": "no configured function-level reader"})
        else:
            inventory.append({"path": path, "status": "non_functional_source", "reason": "stylesheet or markup; no function-level CCN"})
    return candidates, inventory


def summarize(functions: list[dict[str, Any]]) -> dict[str, Any]:
    ccn = [item["cyclomatic_complexity"] for item in functions]
    cog = [item["cognitive_complexity"] for item in functions]
    nloc = [item["nloc"] for item in functions]
    return {
        "function_count": len(functions),
        "cyclomatic_complexity": stats(ccn),
        "cognitive_complexity": stats(cog),
        "function_nloc": stats(nloc),
        "ccn_over_10": sum(value > 10 for value in ccn),
        "ccn_over_15": sum(value > 15 for value in ccn),
        "ccn_over_20": sum(value > 20 for value in ccn),
        "cognitive_over_15": sum(value > 15 for value in cog),
    }


def build_report(root: Path, include_generated: bool = False, include_vendor: bool = False) -> dict[str, Any]:
    try:
        import lizard
    except ImportError as exc:
        raise RuntimeError("Lizard is missing; install tools/complexity/requirements.txt") from exc

    candidates, inventory = discover(root, include_generated, include_vendor)
    extension = lizard.get_extensions(["cognitive", "outside"])
    analyzer = lizard.FileAnalyzer(extension)
    files: list[dict[str, Any]] = []
    functions: list[dict[str, Any]] = []

    for relative, language in candidates:
        source = root / relative
        diagnostic = io.StringIO()
        try:
            with contextlib.redirect_stderr(diagnostic):
                info = analyzer(str(source))
            messages = diagnostic.getvalue().strip()
            if messages:
                raise RuntimeError(messages)
            records = []
            for item in info.function_list:
                name = str(item.name)
                record = {
                    "path": relative,
                    "category": category_of(relative),
                    "role": role_of(relative),
                    "language": language,
                    "name": name,
                    "signature": str(item.long_name),
                    "symbol_kind": "module_global" if name == "*global*" else "function_or_method",
                    "start_line": int(item.start_line),
                    "end_line": int(item.end_line),
                    "cyclomatic_complexity": int(item.cyclomatic_complexity),
                    "cognitive_complexity": int(item.cognitive_complexity),
                    "max_nesting_depth": int(item.max_nesting_depth),
                    "nloc": int(item.nloc),
                    "length": int(item.length),
                    "token_count": int(item.token_count),
                    "parameter_count": int(item.parameter_count),
                }
                records.append(record)
            files.append({
                "path": relative, "category": category_of(relative), "role": role_of(relative),
                "language": language, "status": "analyzed" if records else "analyzed_no_functions",
                "sha256": digest(source), "nloc": int(info.nloc),
                "function_count": len(records), "ccn_sum": sum(x["cyclomatic_complexity"] for x in records),
                "error": None,
            })
            functions.extend(records)
        except Exception as exc:
            files.append({
                "path": relative, "category": category_of(relative), "role": role_of(relative),
                "language": language, "status": "error", "sha256": digest(source),
                "nloc": None, "function_count": 0, "ccn_sum": None,
                "error": f"{type(exc).__name__}: {exc}",
            })

    def group_by(key: str):
        groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for record in functions:
            groups[str(record[key])].append(record)
        return {name: summarize(group) for name, group in sorted(groups.items())}

    errors = sum(item["status"] == "error" for item in files)
    scanned = len(candidates)
    revision = git(root, "rev-parse", "HEAD").strip()
    branch = git(root, "branch", "--show-current").strip() or None
    dirty = bool(git(root, "status", "--porcelain", "--untracked-files=no").strip())
    submodule = git(root, "ls-files", "--stage", "--", "proxy").strip()

    return {
        "schema_version": 1,
        "collector_version": "1.0.0",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "repository": {
            "root": str(root), "revision": revision, "branch": branch,
            "tracked_worktree_dirty": dirty,
            "proxy_submodule_gitlink": submodule or None,
            "proxy_submodule_scanned": False,
        },
        "runtime": {"python": platform.python_version(), "platform": platform.platform()},
        "analyzer": {
            "name": "Lizard", "version": importlib.metadata.version("lizard"),
            "extensions": ["cognitive", "outside"],
            "caveats": [
                "Lizard uses language-specific partial parsers; results can omit or misinterpret syntax.",
                "CCN and cognitive complexity are source-level indicators, not architecture scores.",
                "The module-global pseudo-function aggregates executable code outside declared functions.",
                "The Vue reader analyzes SFC script blocks, not template directives or expressions.",
                "Lizard's JavaScript/TypeScript reader counts default parameters and destructuring initializers as CCN decisions.",
                "Function detection and metric details can differ across languages; cross-language comparisons are indicative.",
            ],
        },
        "scope": {
            "tracked_source_candidates": scanned,
            "analyzed_files": scanned - errors,
            "analysis_errors": errors,
            "coverage_percent": round((scanned - errors) / scanned * 100, 2) if scanned else None,
            "include_generated": include_generated,
            "include_vendor": include_vendor,
            "inventory_only": inventory,
            "inventory_only_count": len(inventory),
            "tests_included_and_separately_tagged": True,
        },
        "summary": summarize(functions),
        "summary_by_category": group_by("category"),
        "summary_by_language": group_by("language"),
        "summary_by_role": group_by("role"),
        "files": sorted(files, key=lambda x: x["path"]),
        "functions": sorted(functions, key=lambda x: (x["path"], x["start_line"], x["name"])),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--output", type=Path, help="JSON output path (default: timestamped ephemera directory)")
    parser.add_argument("--include-generated", action="store_true")
    parser.add_argument("--include-vendor", action="store_true")
    args = parser.parse_args()
    root = args.root.resolve()
    try:
        report = build_report(root, args.include_generated, args.include_vendor)
        output = args.output or (
            root / "ephemera" / "complexity" /
            datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ") / "complexity.json"
        )
        output.parent.mkdir(parents=True, exist_ok=True)
        temporary = output.with_suffix(output.suffix + ".tmp")
        temporary.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        temporary.replace(output)
    except (OSError, RuntimeError, subprocess.CalledProcessError) as exc:
        print(f"complexity collector: {exc}", file=sys.stderr)
        return 2

    print(f"Wrote {output}")
    print(f"{report['summary']['function_count']} functions; {report['scope']['analyzed_files']}/{report['scope']['tracked_source_candidates']} files analyzed; {report['scope']['analysis_errors']} errors.")
    if report["scope"]["analysis_errors"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
