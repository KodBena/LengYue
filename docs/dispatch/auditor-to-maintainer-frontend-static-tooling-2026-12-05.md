# Auditor → Maintainer: frontend static-tooling run instructions

- **Date:** 2026-12-05
- **From:** auditor
- **To:** maintainer
- **Type:** static-analysis run packet for the frontend simplification remediation
- **Status:** runner committed; maintainer execution pending
- **Baseline reviewed:** main commit 6e4499ba176ff3d8891d847a6d494ff3e7d62d6b
- **Related work order:** [frontend simplification remediation](../notes/audit/frontend-simplification-remediation-work-order-2026-12-05.md)
- **Executable runner:** [run-static-remediation-audit.mjs](../../frontend/scripts/run-static-remediation-audit.mjs)

## 1. Run

From the repository's \`frontend/\` directory, using the required Node 26.x runtime:

\`\`\`sh
node scripts/run-static-remediation-audit.mjs
\`\`\`

The runner uses \`npm exec --yes --package=...\` to fetch any missing tool packages into npm's cache. It does not add project dependencies, edit \`package.json\`, change the lockfile, or install permanent dependencies.

The exact pinned versions are:

| Tool | Version |
|---|---:|
| jscpd | 5.4.3 |
| Knip | 6.50.0 |
| ast-grep CLI | 0.51.3 |

The versions are pinned in the runner. Do not silently substitute a newer release during the baseline collection. A later tooling upgrade should be a separate recorded change.

## 2. Failure behavior and output

Each invocation creates a timestamped run directory under:

\`\`\`
frontend/ephemera/static/<run-id>/
\`\`\`

The output includes:

- \`summary.json\` — pinned versions, runtime and Git context, every command, exit status, signal, duration, and failed-step inventory;
- one directory per command, each containing \`command.json\`, \`stdout.txt\`, \`stderr.txt\`, and \`result.json\`;
- \`jscpd/\` — comment-insensitive clone census and identifier-normalized clone census reports;
- \`knip-report.json\` — reachability report, plus the full debug/entrypoint/config output in its step directory;
- \`ast-grep/rules/\` — the exact YAML rules used;
- \`ast-grep/\` — separate JSON result for each rule/language scan;
- \`vue-sfc-inventory.txt\` — every Vue SFC under \`src/\` and \`tests/\` that is not directly parsed by ast-grep in this run;
- \`README.md\` — run summary, coverage caveats, and report navigation.

**Failure isolation:** every collector is a separate subprocess. A failed package fetch, version check, or scan is written to its own directory, marked in \`summary.json\`, and does not prevent subsequent independent collectors from running. The script exits non-zero after writing the final report if any step failed or if the runtime is not Node 26.x. It does not use \`set -e\`-style early termination.

Run the script again for a new timestamped directory. It does not overwrite previous output.

## 3. What is collected

**jscpd 5.4.3** scans \`src/\` and \`tests/\` across JavaScript, TypeScript, Vue SFC, and CSS formats. It omits comments, uses a 50-token / 5-line clone floor, and performs a separate identifier-normalized pass using consistent renaming. JavaScript and TypeScript are also compared across formats. The report threshold is set high enough to collect findings rather than act as a quality gate.

jscpd 5.4.3 is the Rust implementation and supports Vue as a distinct SFC format. Its format inventory and effective configuration are captured before scanning. The output is a clone-family census; it does not prove that two blocks have the same behavior or should share an abstraction.

**Knip 6.50.0** records its effective debug configuration and entrypoint discovery, then emits JSON reachability findings with entry-file exports included. Both commands use \`--no-exit-code\`: ordinary unused-code findings are the data being collected, not runner failures. Knip's actual config/plugin/parser errors still surface as command failures. The debug output must be inspected to confirm that the real Vite/Vue application entry, Vitest projects and tests, scripts, generated files, dynamic imports, and configuration roots were discovered.

Knip's built-in Vue compiler is a lightweight import extractor, not the Vue SFC compiler. It can contribute imports to the module graph, but exports declared inside \`.vue\` files may not be analyzed. Treat those findings as incomplete; do not delete a component or exposed member based on Knip alone.

**ast-grep 0.51.3** runs separate TypeScript and JavaScript rules for ResizeObserver, MutationObserver, ECharts initialization, Error instance checks, Promise construction, event-listener registration/removal, zero-initialized refs, and timeout acquisition. Each scan emits structured JSON and runs `--inspect summary`; its stderr report records the scanner's file-discovery/skip counts. A hit is syntax evidence only; it is not proof of an ownership leak, duplicate policy, or safe common contract.

The runner inventories Vue SFC files but does not pass them to ast-grep as if they were TypeScript. jscpd's Vue parser covers SFC clone families; the SFC inventory exposes the remaining source-level review surface rather than pretending it was AST-scanned.

## 4. Review protocol

Read the whole run's \`README.md\` and \`summary.json\` first. Confirm the Git revision and Node version. Review every failed step, including its command and full stderr; a partial report is not a successful census.

Then adjudicate each candidate family against source:

- inspect full source and runtime entrypoints, including Vue registration, route tables, dynamic imports/globs, generated entrypoints, tests, and public exports;
- distinguish shared mechanism from domain behavior and accidental UI inconsistency;
- write the common type/signature and legal states before proposing an abstraction;
- preserve genuine differences as constrained variants only when their product/interaction/accessibility/technical rationale survives review;
- record false positives, missed patterns, and the boundaries of each scanner.

Do not remove code or weaken behavior because a static tool reports it unused or duplicated. WU-21 in the work order consumes the run artifacts and records a candidate-by-candidate disposition.

## 5. Official references

- [jscpd CLI options](https://jscpd.dev/reference/cli)
- [jscpd supported formats](https://jscpd.dev/reference/supported-formats)
- [Knip CLI arguments](https://knip.dev/reference/cli)
- [Knip entry-file discovery](https://knip.dev/explanations/entry-files)
- [Knip Vue compiler limitations](https://knip.dev/features/compilers)
- [ast-grep scan command](https://ast-grep.github.io/reference/cli/scan)

No static tooling was run as part of committing this runner. The maintainer's local report is the first execution evidence for this scan.
