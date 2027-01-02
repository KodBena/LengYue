# First-visit latency sweep across commits (#787)

## Resume here

- Branch: `perf/787-first-visit-sweep`, based on `main` at `a108da70`.
- Script: `frontend/scripts/first-visit-sweep.mjs <sgf> <commit>`; options in its header.
- Premise, from the maintainer's direct observation: the latency was remediated
  at some point and is present again. The sweep is to locate where it works.
- Unresolved: which commit or environment had the fast behaviour.
- Next: run the sweep on the maintainer's machine with the SGF that shows it.

## 2027-01-02

- History check: the merges of #797 (`3b84ed0c`) and #799 (`b8f22df1`) are
  ancestors of `fix/802-projection-scratch-types`,
  `fix/795-layout-structural-projection` and `perf/670-filter-layout-evidence`.
- An earlier jsdom timing on synthetic trees showed no first-visit difference
  across #799. It has no paint, so it does not speak to what a browser shows.
- Sweep checked in headless Chromium with a synthetic 6303-node SGF, no real
  game file: `3b84ed0c` through `52a1ab83` measured about 20-30 ms.
- Positive control: a planted 200 ms busy wait in `useTreeLayout` moved the
  reading from 24 ms to 421 ms.
- `0e589ad4` does not render the tree under the sweep.
- Not run: headed mode, Firefox, the full descendant set, the maintainer's SGF.
