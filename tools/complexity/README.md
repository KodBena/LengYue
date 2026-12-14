# Complexity census

This is a read-only, repeatable source-level census of tracked LengYue code.
It records per-function cyclomatic complexity (CCN), cognitive complexity,
nesting, and size in a versioned JSON report. A separate plotting script reads
that report and renders charts. Neither script changes application source code,
sets merge gates, or labels the codebase good/bad.

## What the metrics mean

Cyclomatic complexity is the number of linearly independent paths in a
function's control-flow graph. In the standard formulation, a straight-line
function starts at 1; each additional decision point adds a path. It is a
useful locator for branching concentration and a rough guide to test-path
burden.

Cognitive complexity is a different heuristic: it attempts to approximate the
difficulty of following control flow, especially when decisions are nested.
Nesting depth and function size supply further context. These values should be
read together, not collapsed into a single score.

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

# Explicit output locations, useful for a local investigation.
python tools/complexity/collect.py --output /path/to/complexity.json
python tools/complexity/plot.py /path/to/complexity.json --output /path/to/charts
~~~

The collector writes atomically. Each run is a new report; previous reports
are not overwritten. Reports and generated charts are machine-local
diagnostics and are ignored by Git.

## Measured scope and limitations

The collector enumerates **Git-tracked** source files. Tests are included and
tagged separately. The proxy is a Git submodule with its own repository and
tooling, so this umbrella-level scan records the gitlink but does not inspect
the submodule contents.

Lizard 1.26.1 supplies language readers for Python, JavaScript/TypeScript,
Vue SFCs, and Rust. It is an extensible, language-aware analyzer, but it uses
partial parsers rather than full compiler frontends. A count can be incomplete
or wrong when syntax is not fully understood. Read its findings as a
cross-language survey, not a proof of semantic equivalence between languages.

Specific parser semantics worth keeping visible:

- The Vue reader measures code in SFC script blocks. Template directives
  (v-if, v-for, and template expressions) are not included.
- The JavaScript/TypeScript reader counts default parameters and
  destructuring initializers as CCN decisions.
- The outside extension emits a module-global pseudo-function. Its metrics
  represent executable code outside declared functions, not a named function.
- Function detection and metric details can differ across languages.
  Cross-language comparisons are indicative, not a strict ranking.

The JSON records analyzer version, source hashes, Git revision/branch,
tracked-worktree cleanliness, per-file failures, and explicit inventory
records for source-like files not included in function-level measurements.
Generated OpenAPI declarations and vendored qEUBO code are excluded by default;
the collector has explicit opt-in flags to include them. Shell, SQL, and LYT
files are listed as not measured, rather than silently disappearing.
A file with an analyzer error is not counted as an analyzed file.

CCN thresholds of 10, 15, and 20 (and cognitive complexity 15) are
**descriptive histogram cut lines only**. They are not adopted project policy,
not gates, and not quality grades.

## Reading the charts

The plotter emits:

- ccn-distribution.png and cognitive-distribution.png: distribution shape
  and long tail, rather than only the average.
- ccn-vs-cognitive.png: functions with modest branching but high nesting
  may stand out from functions with many flat alternatives.
- highest-ccn-functions.png: candidate function-level inspection list.
- highest-ccn-files.png: sum of declared-function CCN by file. This can be
  driven by many ordinary functions, so it is not a god-object detector.
- ccn-by-language.png: a coarse, parser-dependent view; do not rank
  languages from it.
- file-outliers.csv: full file paths and supporting counts so same-named
  files in different packages remain distinguishable.

A sensible review sequence is: validate coverage and parse errors; inspect
distribution and outliers; compare production with tests; then read the
highest-impact source and ask whether a better type, state representation,
or collaborator boundary would make the complexity disappear without
removing required behavior.

## Other static analysis worth considering

The repository already has a substantial frontend-specific runner at
frontend/scripts/run-static-remediation-audit.mjs (jscpd, Knip, and
ast-grep). Do not duplicate those collectors. The following tools target
different defect classes:

| Tool | Scope | Potential value here | Adoption posture |
|---|---|---|---|
| **CodeQL** | JavaScript/TypeScript, Python, Rust, GitHub Actions | Semantic query analysis, including security and quality queries. The repository already has a monthly/manual CodeQL workflow. Inspect its effective query suite and retained alerts before adding another security scanner. | Review existing coverage first. |
| **Semgrep CE** | Multiple languages; syntax-aware AST patterns | Narrow, project-specific structural rules that ESLint/Ruff cannot express. CE should be treated as primarily local pattern matching; do not assume Pro cross-file/data-flow coverage is available. | Trial a small set of high-confidence rules; avoid broad auto-config gates. |
| **Bandit** | Python | AST-based Python security checks. It may overlap CodeQL, so compare unique findings rather than tool count. | Run once against backend and research code; compare against CodeQL. |
| **Radon** | Python | An independent Python-only CCN implementation plus raw/Halstead measures. Useful as a cross-check, not as numbers to merge with Lizard. Its Maintainability Index is explicitly experimental. | Optional second lens for Python only. |
| **Ruff / mypy** | Python | Fast linting/import hygiene and static typing. These complement the backend's typed Ports and service contracts. | Prefer existing configuration and strictness ratchets over introducing broad new rule families. |
| **ESLint + typescript-eslint + eslint-plugin-vue** | TypeScript/Vue | Type-aware rules, correctness, async hazards, and Vue-specific semantics. Already in active use. | Extend only for a named defect class with a measured baseline. |
| **cargo clippy** | Rust | Rust compiler/lint diagnostics for the Tauri shell. | Natural complement to cargo check/build; inspect warnings before selecting deny levels. |
| **ShellCheck** | Shell | Shell scripts are tracked but not part of this function-CCN survey. | Good candidate for the existing .sh surface. |
| **SQLFluff** | SQL | SQL linting and dialect-aware parsing for schema/migration files. | Consider only if SQL volume or repeated defects justify its config cost. |
| **Import Linter** | Python imports | Explicit import contracts (layers, forbidden dependencies, acyclic siblings). This is particularly relevant to the backend's Clean/Hexagonal dependency rule. | Strong candidate for a narrowly defined backend dependency contract. |
| **cargo-deny / cargo-audit** | Rust dependencies | Dependency advisories, licenses, and policy checks; distinct from source-level complexity. | Worth a one-time baseline for the small Rust surface. |

A proportionate next evaluation would be a read-only Semgrep CE and Bandit
baseline compared with the existing CodeQL alerts, plus an Import Linter
contract for a single concrete backend layer boundary. Adopt only checks
that find actionable defects not already caught elsewhere.
