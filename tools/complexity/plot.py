#!/usr/bin/env python3
"""tools/complexity/plot.py — render charts from a complexity.json report.

Consumes JSON only; it never re-runs the analyzer.
License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path
from statistics import fmean
from typing import Any

import matplotlib.pyplot as plt


def scoped_functions(report: dict[str, Any], scope: str) -> list[dict[str, Any]]:
    functions = report["functions"]
    return functions if scope == "all" else [x for x in functions if x["role"] == scope]


def file_rows(functions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in functions:
        if item["symbol_kind"] != "module_global":
            grouped[item["path"]].append(item)
    return [{
        "path": path,
        "function_count": len(group),
        "ccn_sum": sum(x["cyclomatic_complexity"] for x in group),
        "ccn_max": max(x["cyclomatic_complexity"] for x in group),
        "cognitive_sum": sum(x["cognitive_complexity"] for x in group),
        "nloc": sum(x["nloc"] for x in group),
    } for path, group in grouped.items()]


def histogram(values: list[int], title: str, xlabel: str, target: Path, cuts: list[int]) -> None:
    fig, ax = plt.subplots(figsize=(9, 5))
    if values:
        ax.hist(values, bins=min(24, max(5, int(len(values) ** 0.5))))
        for cut in cuts:
            ax.axvline(cut, linestyle="--", linewidth=1, label=f"{cut} (orientation only)")
        if cuts:
            ax.legend()
    else:
        ax.text(0.5, 0.5, "No functions in this scope", ha="center", va="center", transform=ax.transAxes)
    ax.set(title=title, xlabel=xlabel, ylabel="Function count")
    fig.tight_layout()
    fig.savefig(target, dpi=160)
    plt.close(fig)


def render(report: dict[str, Any], output: Path, scope: str, top_n: int) -> list[Path]:
    functions = scoped_functions(report, scope)
    rows = file_rows(functions)
    output.mkdir(parents=True, exist_ok=True)
    created: list[Path] = []

    for field, title, xlabel, filename, cuts in [
        ("cyclomatic_complexity", "Function CCN distribution", "Cyclomatic complexity", "ccn-distribution.png", [10, 15, 20]),
        ("cognitive_complexity", "Cognitive complexity distribution", "Cognitive complexity", "cognitive-distribution.png", [15]),
    ]:
        target = output / filename
        histogram([int(x[field]) for x in functions], f"{title} ({scope})", xlabel, target, cuts)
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
    ax.set_title(f"CCN vs cognitive complexity ({scope})")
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
    ax.set(title=f"Highest-CCN functions ({scope})", xlabel="Cyclomatic complexity")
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
    ax.set(title=f"Files by summed function CCN ({scope})", xlabel="Sum of function CCN")
    fig.tight_layout()
    fig.savefig(files, dpi=160)
    plt.close(fig)
    created.append(files)

    by_language: dict[str, list[int]] = defaultdict(list)
    for item in functions:
        if item["symbol_kind"] != "module_global":
            by_language[item["language"]].append(item["cyclomatic_complexity"])
    language_chart = output / "mean-ccn-by-language.png"
    fig, ax = plt.subplots(figsize=(9, 5))
    names = sorted(by_language)
    if names:
        ax.bar(names, [fmean(by_language[name]) for name in names])
    else:
        ax.text(0.5, 0.5, "No declared functions in this scope", ha="center", va="center", transform=ax.transAxes)
    ax.set(title=f"Mean function CCN by language ({scope})", ylabel="Mean CCN")
    fig.tight_layout()
    fig.savefig(language_chart, dpi=160)
    plt.close(fig)
    created.append(language_chart)

    table = output / "file-outliers.csv"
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
