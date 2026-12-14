# Complexity census — worklog

## Resume here

- **Repository:** KodBena/LengYue
- **Branch:** feat/codebase-complexity-census
- **Base:** main at 08470b24abdb27c4531e792bb71330139a3baa7e
- **Latest implementation checkpoint:** 359c04e08ed21b13100d538c8e820eca6f638e8f
- **Scope:** Read-only, tracked-source complexity collection and JSON-driven charts. No application source changes, no gates, and no removal recommendations.
- **Primary tooling:** Lizard 1.26.1 with cognitive/outside extensions; Matplotlib 3.11.2. Dependencies are isolated in tools/complexity/requirements.txt.
- **Next:** Install the pinned tools on a host with package access; run the committed unit tests; collect a full census; inspect all analysis errors and inventory exclusions; then render charts from the JSON report.

## Design and invariants

The JSON is the durable report; charts are disposable projections. The collector records per-function CCN, cognitive complexity, maximum nesting, NLOC, function length, tokens, parameter count, source location, path, subsystem, language, and production/test role. It records per-file source hashes, analyzer failures, and coverage counts. Module-global executable code is retained as a distinct pseudo-function.

The tracked-source universe is explicit. Python, JavaScript/TypeScript, Vue SFCs, and Rust have configured Lizard readers. Generated OpenAPI declarations and vendored qEUBO code are excluded by default but can be opted in. SQL, shell, and LYT are inventory-only; CSS/HTML are non-function-level markup. The proxy gitlink is recorded but not traversed. Tests are included and tagged rather than mixed invisibly into production aggregates.

The plotter consumes an existing report; it never runs the analyzer. Charts do not define thresholds as project policy. CCN, cognitive complexity, and size remain distinct measurements.

Known analyzer caveats are written into the JSON and README: Lizard uses partial language parsers; Vue analysis covers script blocks but not template directives/expressions; JavaScript/TypeScript default parameters and destructuring initializers contribute to CCN; the module-global pseudo-function aggregates code outside named functions. Cross-language metric comparisons are indicative, not a strict ranking.

## Chronology

### 2026-12-14 — investigation and implementation

- Inspected LengYue main at 08470b24abdb27c4531e792bb71330139a3baa7e, its soft-monorepo layout, static remediation audit, CodeQL workflow, contribution conventions, and relevant architectural records.
- Confirmed the existing frontend remediation audit already collects clone families (jscpd), reachability (Knip), and selected syntax patterns (ast-grep); this census deliberately does not duplicate those.
- Created this branch from main without changing main or rewriting history.
- Added collect.py, plot.py, pure aggregation tests, pinned requirements, a tool README, and root ignore entries for generated diagnostics.
- Recorded the analyzer-specific Vue and TypeScript caveats in both the design documentation and the machine-readable report.

## Verification status

**Not yet verified against a complete LengYue tree.** Lizard was not installed in the execution environment. An attempt to install the pinned release failed because package-host DNS/network access was unavailable. The exact upstream Lizard API and reader/extension source were inspected, but inspection is not equivalent to executing the pinned package.

The checked-in tests are intended to run with the Python standard library:

~~~sh
python -m unittest discover -s tools/complexity -v
~~~

Install the pinned dependencies, then run:

~~~sh
python tools/complexity/collect.py
python tools/complexity/plot.py ephemera/complexity/<run-id>/complexity.json
~~~

The first real run must be treated as an integration check: verify Lizard's version, confirm the analyzer-error count, inspect every file with an error, inspect the inventory-only exclusions, and confirm the reported tracked revision/dirty state. Do not treat a zero-function parser result as proof that a source file contains no control flow. No repository-wide metric values are claimed in this worklog.

## Commit sequence

The implementation was committed as ordinary append-only commits on the feature branch. The implementation checkpoint is 359c04e08ed21b13100d538c8e820eca6f638e8f; the initial worklog checkpoint was committed separately as a5b0f4438edefb078f513a97fb2d717b813bd381. No source changes followed the implementation checkpoint.
