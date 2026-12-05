# Auditor → Maintainer: frontend static-tooling run instructions

- **Date:** 2026-12-05
- **From:** auditor
- **To:** maintainer
- **Type:** static-analysis run packet for the frontend simplification remediation
- **Status:** pending maintainer execution; no tooling was installed or run for this dispatch
- **Baseline:** main commit 6e4499ba176ff3d8891d847a6d494ff3e7d62d6b
- **Related work order:** [frontend simplification remediation](../notes/audit/frontend-simplification-remediation-work-order-2026-12-05.md)

## 1. Purpose and execution boundary

This dispatch describes a reproducible local census to run when convenient. It is not a request to add dependencies, alter package scripts, add CI jobs, or gate merges now. Do not delete or rewrite source based on these reports during the tooling run. The reports are discovery instruments; the subsequent remediation session adjudicates the actual source and its contracts.

The scan should answer three different questions with complementary instruments:

1. **Clone families:** where do structurally repeated implementations occur, including Vue SFC blocks?
2. **Reachability:** which files, exports, and dependencies appear unreachable from the actual application and test entrypoints?
3. **Recurring syntax shapes:** where are resource acquisitions, promise resolvers, error conversions, chart initialization, and similar mechanisms repeated?

No one instrument proves semantic equivalence, absence of runtime reachability, or safe deletability. In particular, a zero-import result is not enough to delete code used through a Vue registration, dynamic import, route map, glob, generated entrypoint, test harness, or public export.

## 2. Preserve a reproducible baseline

The audit reviewed main at the baseline SHA recorded above. For a reproducible comparison, create a detached worktree at that exact commit rather than silently scanning a later main:

    git worktree add --detach ../LengYue-static-audit 6e4499ba176ff3d8891d847a6d494ff3e7d62d6b
    cd ../LengYue-static-audit/frontend

Confirm the checkout and clean state:

    git rev-parse HEAD
    git status --short
    node --version
    npm --version

Use the repository's required Node version from its own configuration; do not silently accept a different runtime. Install the frontend's locked dependencies using the repository's normal frozen-lockfile workflow before running the tools.

Create a report directory outside the scanned source/test trees:

    mkdir -p ephemera/static-audit-6e4499ba

Record the exact tool versions, complete commands, stdout/stderr, exit status, and environment in a short run manifest. Pin the exact tool versions used for the run; do not rely on an unrecorded floating latest. Do not add those tools to the project's package manifest or lockfile as part of this discovery run.

## 3. Clone-family census — jscpd

The official CLI reference documents minimum clone size, comment handling, identifier/literal normalization, report formats, and JSON output: https://jscpd.dev/reference/cli. The configuration guide documents the equivalent JSON configuration keys and recommends checking the merged configuration with --debug: https://jscpd.dev/start/configuration.

First record the version and supported formats:

    npm exec --yes --package=jscpd@<exact-version> -- jscpd --version
    npm exec --yes --package=jscpd@<exact-version> -- jscpd --list

Confirm that the selected version lists TypeScript and Vue support before interpreting the results. The project includes Vue SFCs; the Vue-aware parser must scan template, script, and style blocks rather than treating an SFC as an opaque text file. Keep the report's language/format attribution so a Vue template clone is not confused with a TypeScript clone.

Run an initial comment-insensitive clone census over application source and tests:

    npm exec --yes --package=jscpd@<exact-version> -- jscpd src tests --skip-comments --min-tokens 50 --min-lines 5 --reporters console,json --output ephemera/static-audit-6e4499ba/jscpd --report-name clone-census --threshold 100

Run a second pass with identifier normalization only if the first report suggests repeated mechanisms that differ mostly in local names. Keep this as a separate report; do not silently merge the two result sets. Start with the conservative consistent-renaming mode, not blind equivalence:

    npm exec --yes --package=jscpd@<exact-version> -- jscpd src tests --skip-comments --ignore-identifiers=consistent --min-tokens 50 --min-lines 5 --reporters console,json --output ephemera/static-audit-6e4499ba/jscpd-renamed --report-name clone-census-renamed --threshold 100

Do not use ignore-literals or blind identifier matching in the first census: those settings can over-generalize unrelated code. The purpose is to reveal clone families for human/type-directed adjudication, not maximize a clone percentage. Review the report by clone pair and cluster, then inspect the full source around each candidate.

The 50-token / 5-line floor is a starting filter, not a correctness boundary. If the result is too noisy or omits a known paid-for duplicate, adjust the threshold in a separate named run and record why. Do not convert the threshold into a CI gate.

## 4. Reachability census — Knip

Knip builds a project graph from configured entry files and reports unused files/exports/dependencies. Its entry-file documentation explains how defaults and plugins contribute roots: https://knip.dev/explanations/entry-files. The Vitest plugin documents the test-entry patterns it supplies: https://knip.dev/reference/plugins/vitest. The Vue plugin's configuration is documented here: https://knip.dev/reference/plugins/vue.

First inspect the repository's actual Knip view without overriding it:

    npm exec --yes --package=knip@<exact-version> -- knip --debug

Save the complete output. Verify the resolved entry set includes the real frontend application entry, Vite/Vue configuration and scripts, all Vitest projects/configuration, test files, setup files, and any dynamic or generated entrypoints. The current test setup is project-based; do not assume one default Vitest config describes every project.

Then run the report:

    npm exec --yes --package=knip@<exact-version> -- knip --reporter json

If the resolved entry/project sets are incomplete, make a temporary config under the report directory and rerun with --config <temporary-config>. Record every explicit entry and project glob. Custom entry and project patterns replace defaults rather than merely extending them; preserve the Vitest plugin's contribution or reproduce its complete test-entry set deliberately.

Treat Vue SFC export findings as advisory until verified against the actual Vue compiler/SFC structure. Confirm component registrations, route tables, import.meta.glob, dynamic imports, auto-registration, defineExpose, and template-level component use before declaring a component or export dead. Tests are roots too: distinguish production-unreachable from test-only but intentionally exercised code. Do not add blanket ignores to make the report look clean; each exclusion requires a named reason.

## 5. Syntax-shape census — ast-grep

The ast-grep scan command accepts structural YAML rules and explicit target paths: https://ast-grep.github.io/reference/cli/scan. Its rule format is documented at https://ast-grep.github.io/reference/yaml.

Record the exact CLI version:

    npm exec --yes --package=@ast-grep/cli@<exact-version> -- ast-grep --version

Create temporary rule files below the report directory, not in the application source. Start with separate rules for these literal structures:

- construction of ResizeObserver;
- construction of MutationObserver;
- ECharts init calls;
- Error instance checks followed by message/string conversion;
- new Promise resolver closures stored in outer state;
- event listener acquisition and matching scope/unmount cleanup;
- repeated request-counter module-scope refs;
- repeated branch bodies whose only differences appear to be a field key, side, or label.

A minimal TypeScript rule has this shape:

    id: resize-observer-acquire
    language: TypeScript
    rule:
      pattern: new ResizeObserver($CALLBACK)

Run a rule against the TypeScript source:

    npm exec --yes --package=@ast-grep/cli@<exact-version> -- ast-grep scan --rule ephemera/static-audit-6e4499ba/rules/resize-observer.yml src

Create one rule per mechanism family and preserve the full result. A match proves only that syntax occurred; it does not establish that the call sites have identical ownership or behavior.

Do not assume the stock parser scans Vue template/style blocks or extracts Vue script blocks with the same semantics as the project compiler. For Vue SFCs, either use the existing Vue parser/compiler to extract and parse each relevant block, or treat the .vue scan as incomplete and cross-check every SFC manually. Keep TypeScript and Vue results distinct.

Do not use automatic rewrite/fix modes during this census. The goal is an inventory, not a mass edit.

## 6. Cross-cutting typed structural review

After the first three reports, review likely families in the source with a type-directed anti-unification pass. Start with:

- repeated resource lifecycle pairs: acquire / observe / unobserve / disconnect / dispose;
- promise modal resolver state and settlement;
- error-to-message conversion;
- ECharts construction, resize, update, and disposal;
- tuple/object chart-point decoding;
- black/white player or repeated form-field render blocks;
- conditional status/error/loading branches;
- module-scoped counters and signal exports.

For each family, record: members; candidate common invariant; real variation; proposed owning type/signature; owner/lifetime; tests that witness equivalence; and affected hot paths. The abstraction is correct only when its typed contract expresses the shared mechanism and leaves genuine domain variation explicit. Do not reject a candidate because it is reusable or parameterized; do reject a weak type that makes unrelated states interchangeable.

Use the repository's existing TypeScript compiler and Vue parser as the authoritative source parsers where possible. Textual clone reports and pattern hits are candidate generators, not semantic proof.

## 7. Required run record and hand-back

Save these artifacts below the report directory:

1. tool versions and environment manifest;
2. exact commands and exit codes;
3. raw jscpd console/JSON reports for both runs;
4. Knip debug and JSON reports, including any temporary config;
5. ast-grep rules and their complete outputs;
6. a concise triage note linking each candidate family to file/line locations and explaining false positives, missed cases, and entrypoint assumptions.

Do not copy the report into CI or add permanent dependencies during this phase. Hand the report directory and the triage note to the remediation workstream; WU-21 in the work order consumes them. Retain the report even when it contains no actionable findings.

## 8. Tool references

- jscpd CLI: https://jscpd.dev/reference/cli
- jscpd configuration: https://jscpd.dev/start/configuration
- Knip entry files: https://knip.dev/explanations/entry-files
- Knip Vitest plugin: https://knip.dev/reference/plugins/vitest
- Knip Vue plugin: https://knip.dev/reference/plugins/vue
- ast-grep scan: https://ast-grep.github.io/reference/cli/scan
- ast-grep rule format: https://ast-grep.github.io/reference/yaml

License: Public Domain (The Unlicense).
