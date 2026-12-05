# Frontend static remediation audit

Run: 2026-12-05T00-39-31-801Z-67325
Started: 2026-12-05T00:39:31.801Z
Node: v26.13.1
Pinned tools: jscpd 5.4.3, Knip 6.50.0, ast-grep 0.51.3

This is a read-only discovery run. It does not rewrite source, install permanent project dependencies, or modify package.json/package-lock.json.
npm exec downloads pinned tools into npm cache when they are not already cached.

## Result

Status: PASSED
Completed: 2026-12-05T00:39:56.995Z
Steps: 33
Failed steps: 0

All collection commands completed successfully.

## Coverage caveats

- Knip uses its built-in Vue compiler unless overridden. That compiler extracts imports but does not analyze exports declared inside Vue SFCs; treat .vue unused-export findings as incomplete.
- ast-grep scans JavaScript and TypeScript source files. Vue SFC script/template/style blocks are not parsed by this run; their paths are listed separately. jscpd is the Vue-SFC clone census.
- A structural match proves syntax occurrence, not semantic equivalence, shared ownership, or safe removal.
- Knip runs with --no-exit-code so ordinary unused-code findings remain data rather than aborting later steps. Execution/configuration failures still return a non-zero status.

## Reading the reports

- Each step has command.json, stdout.txt, stderr.txt, and result.json.
- jscpd machine-readable reports are under jscpd/.
- Knip JSON is knip-report.json; its resolved entrypoint/config census is in the Knip debug step stdout.
- ast-grep rules are under ast-grep/rules/ and each match report is under ast-grep/.
- vue-sfc-inventory.txt records SFC paths not parsed by ast-grep.
- summary.json records all commands, versions, exit statuses, and failures.

Do not delete source solely because a tool reports it as unused. Review dynamic entrypoints, Vue registrations, tests, exports, and the typed contracts first.
