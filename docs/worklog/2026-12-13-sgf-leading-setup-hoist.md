# Worklog — SGF leading-setup hoist + multi-file open (2026-12-13)

> Fixes issue #566 (KataGo `Illegal move 65: Q15` on a FoxWQ handicap
> SGF). Branch `fix/sgf-leading-setup-hoist`, base `main` at f76c402.

## Resume here

- **State:** implemented, committed on the branch; NOT yet verified by
  `vitest` / `vue-tsc` / `eslint` (the authoring session had no
  `node_modules` and no package-install network). CI is the first real
  run — read its result before merging.
- **Change:** `frontend/src/engine/sgf-normalize.ts` (new, pure) hoists
  `AB`/`AW`/`PL` from the leading single-child move-less setup-only
  node chain into the root and infers `PL[W]`; `sgf-loader.ts::loadSgf`
  calls it between `transform` and `hydrate`. `useSgfLoader.ts`
  `openFileDialog` sets `multiple` and loads files sequentially through
  the unchanged `loadFile`.
- **Tests:** `frontend/tests/unit/engine/sgf-normalize.test.ts` (real
  Fox game as fixture; asserts root-derived `initialStones` =
  Q16/D4/D16, `initialPlayer` W, and that all moves replay legally from
  root-only stones).
- **Resume:** `cd frontend && npm ci && npx vitest run
  tests/unit/engine/sgf-normalize.test.ts tests/unit/engine/sgf-loader.test.ts
  tests/unit/engine/util.test.ts && npx vue-tsc -b && npx eslint .`

## ADR-0000 disposition

(a) Class: *display/analysis divergence of the initial position* — the
loader's `hydrate` honours setup on any node, every engine reader reads
the root only. Type-level answer: normalise at the file-trust boundary so
the root is the single home of the initial position.
Closure statement and the named non-covered cases are in the header of
`sgf-normalize.ts`.
(b) Lapse: `pathHasMidTreeSetup` iterates from index 1, so it classed the
leading node as "mid-tree"; and no test compared the displayed position
with the root-derived one. The new test is that comparison for the Fox
shape. Not mechanized for the class in general (no property test over
arbitrary SGFs) — deliberately deferred, not done.

## Chronological

- 2026-12-13 — Replayed the reported SGF in a standalone simulator: legal
  with the three AB stones; first illegal move is index 65 (B Q15,
  occupied by W) without them. Root cause confirmed in code (`util.ts`
  `getInitialStones` root-only). Issue #566 filed.
- 2026-12-13 — Implemented the normaliser; ran it under
  `node --experimental-strip-types` against the real SGF with a minimal
  linear parser: 157 → 156 nodes, root `AB` = pd/dp/dd, `PL[W]`, second
  run is a no-op. **Not run:** vitest, vue-tsc, eslint (no
  `node_modules`; Bash network off for installs).
- Deviation from the issue text: no user-visible UI notice (would need
  i18n keys in four locales); normalisations are recorded with
  `console.info` (prod-visible) instead. Komi ×100 heuristic NOT done —
  a value heuristic with false-positive risk, left to a follow-up.
