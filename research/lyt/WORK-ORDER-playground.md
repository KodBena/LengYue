# Work Order: LYT Interactive Playground (meta-SPA)

**Status:** Proposed  
**Date:** 2026-12-03  
**Scope:** Research tooling under `research/lyt/` (does not touch production `frontend/` or `backend/` application code except via explicit, later export of a compiled program shape).  
**Motivation:** Improve the specification and authoring feedback loop for the LengYue layout language by making parse / well-formedness / solve / CSS-Grid realization immediately visible and editable in the browser.

## 1. Problem statement

LYT is mature enough that its primary remaining friction is no longer missing laws or solver capability, but **cycle time and perception**:

- Authoring still happens primarily in text (`.lyt` files).
- Validation and solving require running the Python toolchain (runner, emit_mockup, emit_ts, etc.).
- The consequences of a change (board size under residual space, demotion behaviour, presence pruning, exact-cross-fill vs aspect interaction) are hard to feel until after a full offline pass.
- Screen-class selection and representative-size quantization already solve the continuous-size problem; what is missing is an interactive surface over that discrete model.

The existing static mockups (`emit_mockup.py`) and the live frontend realization path (`LytNode.vue` + track CSS) already demonstrate the two halves of a playground. This work order consolidates them into a single, editable laboratory.

## 2. Goal

Deliver a self-contained **LYT Playground** that lets a designer or implementer:

1. Load an existing encoding (starting with the clean-room `lengyue_landscape` / `lengyue_portrait` pair).
2. Inspect and edit the Slot tree (structure, presence, sizing bag, aspect, demote, content class, elastic/ceiling/floor/edge axes, etc.).
3. See load-time well-formedness refusals immediately.
4. Choose a viewport (or drag a resizable frame) and observe:
   - nearest screen-class selection,
   - presence valuation effects,
   - live CSS Grid realization (same mapping used by `emit_mockup` / production),
   - optional overlay of CP-SAT solved rectangles for the representative sizes.
5. Export a cleaned `.lyt` fragment or the compiled program shape the frontend already consumes.

The playground is a **design laboratory**, not a replacement for the production SPA layout path. Production continues to consume generated or hand-maintained program data; the playground improves the quality and speed of producing that data.

## 3. Non-goals (explicit)

- Replacing or rewriting the production layout realization in `frontend/`.
- Making the offline CP-SAT solver run continuously on every pixel resize (the existing discrete class + representative-size approach remains the contract).
- Full widget census implementation or real Go-board rendering inside the playground (placeholder rectangles with labels + aspect-locked board square are sufficient).
- Turning the playground into a general-purpose CSS Grid editor; it is LYT-specific.
- Expanding the LYT language surface as part of this work order (any language change remains a separate amendment process).

## 4. Architecture outline

### 4.1 Backend (thin FastAPI surface over existing research code)

Expose the already-implemented machinery; do not re-implement solver or loader logic.

Suggested endpoints (names indicative):

- `POST /lyt/parse`  
  Body: text of a `.lyt` fragment (or full multi-layout text).  
  Returns: typed AST summary or structured load errors (well-formedness, L2 dominance, literal-bound ratchet, missing `pref`, etc.).

- `POST /lyt/solve`  
  Body: AST (or registration name) + viewport `(w, h)` + optional presence valuation.  
  Returns: feasibility status, solved geometry, stage-1 / stage-2 objective values, chosen screen class.

- `GET /lyt/registrations` / `GET /lyt/encodings/{name}`  
  Serve the known clean-room encodings and their default valuations / classes.

- Optional: `POST /lyt/realize` that returns the same `LytProgram`-shaped JSON the frontend already understands, so the playground canvas and a future production import path share one shape.

Implementation note: wrap `loader`, `wellformed`, `presence`, `compiler.solve_lexicographic`, `runner.nearest_class`, and the existing registration table. Keep the service under `research/lyt/` (or a sibling `research/lyt-playground-server/`) so it stays clearly research-scoped.

### 4.2 Frontend workspace

A small Vue 3 + TypeScript application (can live under `research/lyt/playground/` or a dedicated package) with two coordinated panes:

**Tree / property inspector**
- Hierarchical view of the Slot tree.
- Inline editing of presence, sizing keys, aspect, demote thresholds, content class, etc.
- Immediate surface of the same refusals the Python loader would emit.
- Presence-valuation selector (default + any common valuations the registration declares).

**Live canvas**
- Nested CSS Grid realization using the same track-shape mapping already present in `emit_mockup.py` and the production `useLytTrackCss` path (fixed / elastic / elastic-capped / board-priority clamps / aspect handling).
- Resizable viewport frame; on resize, re-select screen class and re-render.
- Toggleable CP-SAT overlay (solved rectangles for the current class’s representative sizes).
- Visual distinction for demoted / pruned slots and for the board square.

Supporting affordances (v1):
- Load the landscape / portrait clean-room encodings as starting points.
- Side-by-side or diff view of “current vs edited”.
- Feasibility matrix over the representative sizes.
- Export of `.lyt` text or of the compiled program JSON.

### 4.3 Reuse map (do not reinvent)

| Concern | Existing artifact |
|---|---|
| Parse + typed AST + well-formedness | `parser.py`, `loader.py`, `lyt_ast.py`, `wellformed.py` |
| Presence pruning / valuations | `presence.py`, `runner.Registration` defaults |
| Lexicographic solve (board-max first) | `compiler.solve_lexicographic` |
| Screen-class nearest-neighbour | `runner.nearest_class` (log-aspect) |
| CSS Grid track mapping + board priority | `emit_mockup.py` (`_track_for_child`, `_board_priority_tracks`, etc.) |
| Production program shape | `frontend/src/state/lyt-layout-types.ts` + generated programs |
| Static mockup + solved overlay | `emit_mockup.py` output under `research/lyt/mockups/` |

The playground should call these (or thin adapters around them) rather than grow a parallel implementation.

## 5. Quantization contract (unchanged)

- Screen classes remain discrete; nearest-neighbour selection by log-aspect distance stays the rule.
- Solving occurs only for the representative size set already used by the runner / mockup overlay (extend the set only if a new class is introduced).
- Live canvas uses CSS Grid continuous behaviour; the solver remains the offline / diagnostic authority, not a per-pixel service.

This is the meta-solution already present in the system; the playground simply makes it interactive.

## 6. Delivery increments

**Increment 0 — Skeleton**
- FastAPI service that can parse the two clean-room encodings and return either AST summary or structured errors.
- Minimal Vue shell that can load one encoding and render a read-only tree.

**Increment 1 — Live realization**
- Canvas that realizes the loaded program with the existing CSS Grid mapping.
- Resizable viewport + class selection display.
- Board aspect lock and residual-space behaviour visible.

**Increment 2 — Edit loop**
- Property inspector that mutates the in-memory tree.
- Re-parse / re-validate on edit; surface refusals.
- Presence valuation switching and pruning visualization.

**Increment 3 — Solve + export**
- Call `/lyt/solve` for the current viewport / class; show feasibility and objective numbers.
- Optional solved-rectangle overlay.
- Export of cleaned `.lyt` text and of the `LytProgram`-compatible JSON.

**Increment 4 (optional, later)**
- Side-by-side comparison.
- Ability to start from the as-is / repaired transcription fixtures for contrast.
- Persist playground sessions (localStorage or simple server-side drafts).

Each increment should be independently usable and reviewable.

## 7. Success criteria

- A person can open the playground, load `lengyue_landscape`, change a presence or a `min`/`pref`/`max` value, and within seconds see both the validation outcome and the live geometric consequence on a resizable canvas.
- The same program shape that the playground exports can be consumed (or diffed against) by the existing frontend realization path without a second translation step.
- No new LYT language features are introduced; any desire for new syntax surfaces as a normal amendment proposal, not as playground scope creep.
- The research boundary is respected: the playground does not become a dependency of the production SPA.

## 8. Open questions (to be resolved during Increment 0/1)

- Exact packaging: single package under `research/lyt/playground/` vs. a sibling directory with its own `package.json` / minimal FastAPI app.
- Whether the playground re-uses any of the production Vue component surface (`LytNode.vue`) or stays completely independent (recommended for the first increments: independent, to avoid coupling research edits to production).
- How aggressively to surface the literal-bound ratchet and ratified-literals manifest inside the editor UI.
- Whether a second, deliberately simplified “mobile-only” program should be authored inside the playground as an experiment once the desktop loop is solid.

## 9. References

- `research/lyt/SPEC.md` — normative language and semantics.
- `research/lyt/SPEC-AMENDMENTS.md` — ledger-adjudicated changes.
- `research/lyt/README.md` — why LYT exists and current prototype status.
- `research/lyt/runner.py` — registrations, nearest-class, representative sizes.
- `research/lyt/emit_mockup.py` — CSS Grid realization mapping and solved overlay.
- `frontend/src/state/lyt-layout-types.ts` — production program shape.
- Existing static mockups under `research/lyt/mockups/`.

---

Public Domain (The Unlicense), matching the rest of `research/lyt/`.
