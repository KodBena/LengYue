#!/usr/bin/env python3
"""tools/complexity/plot.py — render charts from a complexity.json report.

This script consumes JSON only; it never re-runs the analyzer.
License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

import matplotlib.pyplot as plt


def selected_functions(report: dict[str, Any], scope: str) -> list[dict[str, Any]]:
    functions = report["functions"]
    if scope == "all":
        return functions
    return [item for item in functions if item["role"] == scope]


def per_file(functions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in functions:
        if item["symbol_kind"] != "module_global":
            groups[item["path"]].append(item)
    rows = []
    for path, group in groups.items():
        rows.append({
            "path": path,
            "function_count": len(group),
            "ccn_sum": sum(x["cyclomatic_complexity"] for x in group),
            "ccn_max": max(x["cyclomatic_complexity"] for x in group),
            "cognitive_sum": sum(x["cognitive_complexity"] for x in group),
            "nloc": sum(x["nloc"] for x in group),
        })
    return rows


def save_histogram(values: list[int], title: str, xlabel: str, path: Path) -> None:
    fig, ax = plt.subplots(figsize=(9, 5))
    if values:
        bins = min(20, max(5, int(len(values) ** 0.5)))
        ax.hist(values, bins=bins)
        ax.axvline(10, linestyle="--", linewidth=1, label="CCN 10 (orientation only)")
        ax.axvline(15, linestyle=":", linewidth=1, label="15 (orientation only)")
        ax.legend()
    else:
        ax.text(0.5, 0.5, "No functions in this scope", ha="center", va="center", transform=ax.transAxes)
    ax.set(title=title, xlabel=xlabel, ylabel="Function count")
    fig.tight_layout()
    fig.savefig(path, dpi=160)
    plt.close(fig)


def render(report: dict[str, Any], output: Path, scope: str = "all", top_n: int = 20) -> list[Path]:
    functions = selected_functions(report, scope)
    rows = per_file(functions)
    output.mkdir(parents=True, exist_ok=True)
    label = scope
    created: list[Path] = []

    for field, title, xlabel, filename in [
        ("cyclomatic_complexity", f"Function CCN distribution ({label})", "Cyclomatic complexity", "ccn-distribution.png"),
        ("cognitive_complexity", f"Cognitive complexity distribution ({label})", "Cognitive complexity", "cognitive-distribution.png"),
    ]:
        target = output / filename
        save_histogram([int(x[field]) for x in functions], title, xlabel, target)
        created.append(target)

    scatter = output / "ccn-vs-cognitive.png"
    fig, ax = plt.subplots(figsize=(8, 6))
    if functions:
        ax.scatter(
            [x["cyclomatic_complexity"] for x in functions],
            [x["cognitive_complexity"] for x in functions],
            alpha=0.55,
        )
        ax.set(xlabel="Cyclomatic complexity", ylabel="Cognitive complexity")
    else:
        ax.text(0.5, 0.5, "No functions in this scope", ha="center", va="center", transform=ax.transAxes)
    ax.set_title(f"CCN vs cognitive complexity ({label})")
    fig.tight_layout()
    fig.savefig(scatter, dpi=160)
    plt.close(fig)
    created.append(scatter)

    ranked = sorted(
        (x for x in functions if x["symbol_kind"] != "module_global"),
        key=lambda x: (x["cyclomatic_complexity"], x["cognitive_complexity"]),
        reverse=True,
    )[:top_n]
    top = output / "highest-ccn-functions.png"
    fig, ax = plt.subplots(figsize=(11, max(5, len(ranked) * 0.32)))
    if ranked:
        labels = [f"{Path(x['path']).name}:{x['start_line']} · {x['name']}" for x in ranked][::-1]
        ax.barh(labels, [x["cyclomatic_complexity"] for x in ranked][::-1])
    else:
        ax.text(0.5, 0.5, "No declared functions in this scope", ha="center", va="center", transform=ax.transAxes)
    ax.set(title=f"Highest-CCN functions ({label})", xlabel="Cyclomatic complexity")
    fig.tight_layout()
    fig.savefig(top, dpi=160)
    plt.close(fig)
    created.append(top)

    file_top = sorted(rows, key=lambda x: (x["ccn_sum"], x["ccn_max"]), reverse=True)[:top_n]
    files = output / "highest-ccn-files.png"
    fig, ax = plt.subplots(figsize=(11, max(5, len(file_top) * 0.32)))
    if file_top:
        labels = [Path(x["path"]).name for x in file_top][::-1]
        ax.barh(labels, [x["ccn_sum"] for x in file_top][::-1])
    else:
        ax.text(0.5, 0.5, "No files with declared functions", ha="center", va="center", transform=ax.transAxes)
    ax.set(title=f"Files by summed function CCN ({label})", xlabel="Sum of function CCN")
    fig.tight_layout()
    fig.savefig(files, dpi=160)
    plt.close(fig)
    created.append(files)

    language_groups: dict[str, list[int]] = defaultdict(list)
    for item in functions:
        language_groups[item["language"]].append(item["cyclomatic_complexity"])
    box = output / "ccn-by-language.png"
    fig, ax = plt.subplots(figsize=(9, 5))
    languages = sorted(language_groups)
    if languages:
        ax.boxplot([language_groups[name] for name in languages], labels=languages, showfliers=False)
    else:
        ax.text(0.5, 0.5, "No functions in this scope", ha="center", va="center", transform=ax.transAxes)
    ax.set(title=f"CCN by language ({label})", ylabel="Cyclomatic complexity")
    fig.tight_layout()
    fig.savefig(box, dpi=160)
    plt.close(fig)
    created.append(box)

    # A companion table makes the file chart interpretable when basenames collide.
    table = output / "file-outliers.csv"
    import csv
    with table.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=["path", "function_count", "ccn_sum", "ccn_max", "cognitive_sum", "nloc"])
        writer.writeheader()
        writer.writerows(sorted(rows, key=lambda x: x["ccn_sum"], reverse=True))
    created.append(table)
    return created


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path, help="path to complexity.json")
    parser.add_argument("--output", type=Path, help="output directory (default: sibling charts directory)")
    parser.add_argument("--scope", choices=("all", "production", "test"), default="all")
    parser.add_argument("--top", type=int, default=20)
    args = parser.parse_args()
    if args.top < 1:
        parser.error("--top must be positive")
    try:
        report = json.loads(args.report.read_text(encoding="utf-8"))
        if report.get("schema_version") != 1 or not isinstance(report.get("functions"), list):
            raise ValueError("unsupported or malformed complexity report schema")
        output = args.output or args.report.parent / f"charts-{args.scope}"
        created = render(report, output, args.scope, args.top)
    except (OSError, ValueError, KeyError) as exc:
        print(f"complexity plotter: {exc}", file=sys.stderr)
        return 2
    print(f"Wrote {len(created)} chart/data files to {output}")
    for path in created:
        print(f"  {path.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
