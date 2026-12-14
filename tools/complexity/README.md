# Complexity census

A read-only, repeatable census of tracked LengYue source. It records
per-function cyclomatic complexity (CCN), cognitive complexity, nesting,
and size in a versioned JSON report. A separate plotting script reads that
report and renders charts. Neither script changes application source code,
sets merge gates, or labels the codebase good/bad.

## What the metrics mean

Cyclomatic complexity is the number of linearly independent paths in a
function's control-flow graph. In the standard formulation, a straight-line
function starts at 1; each additional decision point adds a path. It helps
locate branching concentration and gives a rough indication of test-path
burden.

Cognitive complexity is a different heuristic: it attempts to approximate the
difficulty of following control flow, especially when decisions are nested.
Nesting depth and function size supply further context. These values should
be read together, not collapsed into a single score.

**None is an architecture score.** A low-CCN function can participate in a
strongly coupled dependency graph. A carefully designed state machine can
legitimately have many branches. Treat high values as prompts to inspect the
contract, state representation, and ownership—not as proof that a function
should be split.

## Install and run

The collector and plotter have their own small, pinned Python tool environment;
the application dependencies are unchanged.

~~~sh
python -m pip install -r tools/complexity/requirements.txt

# From the repository root: emits a timestamped JSON report under ephemera/.
python tools/complexity/collect.py

# Render all charts from that JSON. This does not rerun Lizard.
python tools/complexity/plot.py ephemera/complexity/<run-id>/complexity.json

# Restrict plots to production code or tests.
python tools/complexity/plot.py ephemera/complexity/<run-id>/complexity.json --scope production
python tools/complexity/plot.py ephemera/complexity/<run-id>/complexity.json --scope test
~~~

Each run is a new report; previous reports are not overwritten. Reports and
charts are machine-local diagnostics and are ignored by Git.

## Measured scope and limitations

The collector enumerates **Git-tracked** source files. Tests are included and
tagged separately. The proxy is a Git submodule with its own repository and
tooling, so this umbrella-level scan records the gitlink but does not inspect
the submodule contents.

Lizard 1.26.1 supplies language readers for Python, JavaScript/TypeScript,
Vue SFCs, and Rust. It uses language-specific partial parsers rather than full
compiler frontends. A count can be incomplete or wrong when syntax is not
fully understood. Read its findings as a cross-language survey, not proof of
semantic equivalence between languages.

Specific parser semantics worth keeping visible:

- The Vue reader measures SFC script blocks. Template directives (v-if,
  v-for, and template expressions) are not included.
- The JavaScript/TypeScript reader counts default parameters and
  destructuring initializers as CCN decisions.
- The outside extension emits a module-global pseudo-function. Its metrics
  represent executable code outside declared functions, not a named function.
- Function detection and metric details can differ across languages.
  Cross-language comparisons are indicative, not a strict ranking.

The JSON records analyzer version, source hashes, Git revision/branch,
tracked-worktree cleanliness, and per-file failures. Generated OpenAPI
declarations and vendored qEUBO code are excluded by default; opt-in flags
include them. Shell, SQL, and LYT files are listed as not measured, rather
than silently disappearing. A file with an analyzer error is not counted
as an analyzed file.

CCN thresholds of 10, 15, and 20 (and cognitive complexity 15) are
**descriptive histogram cut lines only**. They are not project policy,
gates, or quality grades.

## Reading the charts

The plotter emits:

- ccn-distribution.png and cognitive-distribution.png: distribution shape
  and long tail, rather than only the average.
- ccn-vs-cognitive.png: functions with modest branching but high nesting
  may stand out from functions with many flat alternatives.
- highest-ccn-functions.png: candidate function-level inspection list.
- highest-ccn-files.png: sum of declared-function CCN by file. This can be
  driven by many ordinary functions, so it is not a god-object detector.
- mean-ccn-by-language.png: a coarse, parser-dependent view; do not rank
  languages from it.
- file-outliers.csv: full file paths and supporting counts so same-named
  files in different packages remain distinguishable.

A sensible review sequence is: validate coverage and parse errors; inspect
distribution and outliers; compare production with tests; then read the
highest-impact source and ask whether a better type, state representation,
or collaborator boundary would make the complexity disappear without
removing required behavior.

## Other static analysis worth considering

The existing frontend runner at frontend/scripts/run-static-remediation-audit.mjs
already collects jscpd duplication, Knip reachability, and selected ast-grep
patterns. Do not duplicate those collectors. These tools address other classes:

| Tool | Scope and potential value | Adoption posture |
|---|---|---|
| **CodeQL** | Semantic security/quality queries across JavaScript/TypeScript, Python, Rust, and GitHub Actions. A monthly/manual workflow already exists. | Inspect the effective query suite and existing alerts before adding another broad security scanner. |
| **Semgrep CE** | Syntax-aware, AST-pattern rules for focused, same-file project invariants. CE should not be assumed to provide Pro's cross-file/deep data-flow coverage. | Trial only a small, high-confidence rule set. |
| **Bandit** | Python AST-based security checks; likely overlaps CodeQL. | Run once and compare unique findings before adoption. |
| **Radon** | Python-only CCN, raw/Halstead measures, and Maintainability Index. It is an independent lens, not a source of numbers to merge with Lizard; its MI is experimental. | Optional Python cross-check. |
| **Ruff / mypy** | Python linting, import hygiene, and static typing. | Prefer existing backend conventions and strictness ratchets over broad, untriaged rules. |
| **ESLint + typescript-eslint + eslint-plugin-vue** | Type-aware, async, and Vue-specific rules. Already in active use. | Extend only for a named defect class with a measured baseline. |
| **cargo clippy** | Rust compiler/lint diagnostics for the Tauri shell. | Natural complement to cargo check/build; inspect warnings before selecting deny levels. |
| **ShellCheck** | Shell script analysis. | Direct fit for the tracked .sh surface. |
| **SQLFluff** | SQL linting and dialect-aware parsing for schema/migration files. | Consider if SQL volume or repeated defects justify its config cost. |
| **Import Linter** | Python import contracts (layers, forbidden dependencies, acyclic siblings). Relevant to the backend's Clean/Hexagonal dependency rule. | Strong candidate for a narrowly defined backend dependency contract. |
| **cargo-deny / cargo-audit** | Rust dependency advisories, licenses, and policy checks; not source-complexity tools. | Worth a one-time baseline for the small Rust surface. |

A proportionate next evaluation would be a read-only Semgrep CE and Bandit
baseline compared with existing CodeQL alerts, plus an Import Linter contract
for one concrete backend layer boundary. Adopt only checks that find
actionable defects not already caught elsewhere.
