# What this application does

A tour, organised by user-facing surface. Written for people
evaluating the software (Go players, researchers, would-be
contributors); read top-to-bottom for orientation, or jump to
the surface you're curious about.

The project's working purpose: **forward the average capability
of human Go players, as a virtue in itself**. The features below
serve that purpose by composing into a study workflow that
treats positions — not whole games — as the unit of practice,
with KataGo's evaluation as the grader and Ebisu's Bayesian
recall model as the scheduler.

> **Disclaimer.** The application's user-facing surface has
> outgrown what any single person can reliably enumerate from
> memory — neither the project author nor the LLM that helped
> draft this tour is fully cognisant of every capability the
> software ships. This document is best-effort. If you find a
> feature missing, mistagged, or described inaccurately, an
> issue (or PR) is welcome and useful.

For the *pedagogy* behind this — why position-based study with
unrelenting machine evaluation produces durable Go improvement
— see `docs/handoff-current.md`'s "What this product is"
section. For *how* the software is built, see the umbrella
`README.md`, the per-sub-project `CLAUDE.md` files, and the
seven ADRs under `docs/adr/`.

Items in `[brackets]` denote state qualifiers — `[experimental]`
for features that ship but haven't been validated end-to-end;
`[partial]` for features whose backend exists but whose UI is
still being wired; `[planned]` for items the architecture
supports but which haven't been built yet.

---

## The board

A wood-textured SVG Go board with gradient-rendered stones.
Coordinate labels on all four edges, following the
Lizzie / Sabaki / KaTrain / KGS / OGS convention. Board size is
read from the loaded SGF (any size; 9 / 13 / 19 hoshi
patterns supported, others render without hoshi).

- **Stone placement and rule enforcement.** Click an
  intersection to play; the rule engine validates legality
  (suicide / ko / occupied), updates captures, and threads the
  move into the game tree as a new child of the current node.
  Pass moves are representable in the data model and SGF I/O
  but no UI surface for issuing one ships today `[planned]`.

- **Ghost-stone hover preview.** A translucent stone in the
  side-to-move's colour follows the pointer to the nearest empty
  intersection (cgoban3 convention). Deliberately the simplest
  preview possible: on an empty point it renders identically
  whether that placement is legal or not, and it never previews
  a capture — no board-evaluation affordance, just "here's where
  and what colour a click would place." It is hidden on an
  already-occupied intersection rather than painting over the
  existing stone. On by default; toggle it off via the Session
  (UI) settings pane.

- **Move-number annotation toggle.** A "#" button in the status
  bar overlays each placed stone with its ordinal (1, 2, 3, …),
  scaling font size with digit count so three-digit numbers
  still fit. When the toggle is on, the last-move indicator
  ring is suppressed — the highest number already identifies
  the most-recent move.

- **Last-move indicator.** When move-numbers are off, the
  most-recent placement carries an inner ring; the ring's
  colour contrasts with the stone so it's legible on both B
  and W.

- **Coordinate-label visibility.** Always rendered; sized
  proportionally to the board so the labels stay readable
  across 9-line, 13-line, and 19-line boards.

- **Multiple boards in tabs.** A board rail hosts each open
  board as a tab — a game name derived from its root SGF
  metadata, a close button, an inline analysis-meter rugplot
  showing recent visit pressure, and an activity dot ("geiger
  counter") indicating real-time engine work. Hover a tab for a
  summary of its players, ranks, event, date, result, komi and
  rules when present, and preview that board's current position
  in a docked shelf without switching to it. The active board
  carries a distinct persistent marker. Off by default; reachable
  via the corner presence menu's
  "Board Rail" checkbox (bottom-right of the workspace), which
  also offers a choice between docking the rail in the layout
  or opening it as a popover from a corner-adjacent button. A
  rail checkbox controls whether closing a board with moves asks for
  confirmation; it is off by default and the preference persists.

- **Position preview panel.** `[experimental]` A small square
  board mounted in the lower-right of the workspace, off the
  corner presence menu (default off). Mirrors the active
  board's current position, and — when an analysis packet
  covers it — overlays the engine's best-move variation as
  faded, numbered stones, the same principal-variation data the
  main board's hover overlay reads. A planned upgrade will make
  the base position follow the cursor as you hover variations
  elsewhere in the app (tree, analysis charts), rather than
  always trailing the active board.

- **SGF import and export.** Load via the toolbar's file dialog
  (select several files at once to open each on its own board);
  handicap stones stored in a leading setup node (as FoxWQ exports
  do) are moved into the root on load so analysis sees them;
  export the active board to an SGF file via the same surface.
  Game metadata (player names, komi, rules, event, date)
  propagates into the status bar. (Drag-drop import may also
  work depending on your desktop environment's file-manager
  integration, but isn't the documented path.)

## Move analysis (KataGo)

When the engine is connected, the active board is continuously
analysed. The connection is to **KataProxy**, the project's
own KataGo-wrapping proxy (independently developed; included
as a git submodule).

- **Move-suggestion overlay.** Per-move candidates rendered as
  coloured discs on the board, intensity-mapped against the
  visit count of non-best moves. The disc shows the winrate
  inline; the best move carries a score-delta label.

- **Programmable move filter.** A user-editable JavaScript
  expression decides which of KataGo's move candidates render
  as suggestion discs. The expression sees `(move, root, ui)` —
  the per-move `moveInfo` packet, the root info, and a
  ui-context object exposing a numeric threshold slider. The
  default keeps the engine's best move plus any move whose
  visits exceed `ui.threshold` of the root's: a clean "show the
  serious candidates, hide the long tail" predicate. Edit the
  expression to surface only moves above a policy cutoff, only
  cluster representatives, only moves with a positive
  scoreLead delta — anything expressible in a single-line
  JavaScript predicate. This kind of programmable filter is
  conspicuously absent from every other Go GUI we've surveyed,
  and the SR study workflow values it specifically: reviewing
  a position with 30 plausible suggestions on screen is a
  different cognitive task than reviewing the same position
  with 3.

- **Principal-variation preview on hover.** Hovering a move
  suggestion fades the surrounding overlay and animates the
  PV stone sequence on the board in three configurable modes:
  `instant` (all at once), `sequential` (one move per step),
  `window` (sliding window of N consecutive moves). Timings
  user-tunable via the registry editor. Hold **Shift** to enter
  manual navigation and use the mouse wheel to step through the
  line; release Shift to restore the prior frame and resume its
  animation. In `instant` mode, pressing Shift immediately
  rewinds the full line to its beginning; scrolling down then
  reveals moves one at a time. In `sequential` and `window`
  modes, Shift preserves the current frame until the first
  manual wheel step.

- **Paste PV into the game tree.** **Ctrl+click** (Cmd on Mac)
  or **middle-click** a move suggestion to commit its entire
  principal variation as a new branch in the game tree.
  Existing nodes along the path are descended into rather
  than duplicated, so pasting a PV that partially overlaps an
  existing branch extends cleanly from the divergence point.
  A status-bar hint surfaces the gesture on hover.

- **Ownership overlay.** In *Absolute* mode, the existing
  display layers remain available:
  - *Continuous fill* — every empty intersection tinted by
    territorial expectation (white-fill for expected-W,
    black-fill for expected-B).
  - *Discrete dots* — the same data as small markers.
  - *Stone liveness* — placed stones gain a marker when the
    engine expects the *opposing* colour to own that point
    (i.e., the stone is at risk of capture).

  The **Own** selector in the status bar (immediately before
  move navigation) chooses the continuous ownership facet:
  - *Absolute* — the current position's ordinary ownership map.
  - *Last move* — the current map minus the map immediately
    before the most recent actual move. Moveless SGF nodes do
    not count as moves.
  - *Reference* — compare the current map with a user-selected
    board position. Press **Ref** at the position to capture it;
    the reference stores the board/node identity and follows
    later analysis updates rather than freezing a packet.
  - *Smart* — first inspect the analysis from the position
    before the latest actual move. When its best PV extends to
    the current ply and begins with the move that was actually
    played (including pass), show absolute ownership. An empty
    or non-matching PV is not a match. Otherwise, compute the
    ownership difference and show absolute ownership when the
    largest pointwise change is at or below the Smart cutoff;
    show the delta facet only when it exceeds that cutoff.

  Comparison facets replace the absolute continuous fill;
  they are not painted on top of it. Delta shading uses the named
  `OWNERSHIP_DELTA_NEGATIVE_COLOR` and `OWNERSHIP_DELTA_POSITIVE_COLOR`
  anchors exported by `ownership-delta.ts`; hue is sign-selected
  only. Magnitude follows the shared nonlinear/dead-band transfer,
  whose gain is adjustable through the
  `display.ownership-signal-opacity-gain` registry setting for both
  absolute and delta facets. The default gain is 5 (range [0, 10]).
  Delta still uses a fixed opacity ceiling of 1.0 rather than the
  configurable base-ownership ceiling. The Smart
  cutoff is adjustable through the slider registry as
  **Smart ownership delta cutoff** (`display.ownership-delta-threshold`):
  default `0.1`, range `[0, 2]` in raw ownership-difference
  units, before the delta map's normalization. The apostrophe
  key cycles the four scopes; **a** sets the current position
  as the reference.

  **Conservative delta** (optional, off by default) is a Session (UI) setting
  with the **v** shortcut. When enabled, a delta point keeps opacity only
  if its signed change agrees with the sign of current absolute ownership
  (`c * d > 0`). Counter-directional changes and either exact-zero case are
  transparent. It applies to Last move, Reference, and Smart when Smart
  displays a delta; it does not modify signed values or hues and does not
  affect Absolute ownership or Smart's absolute branch.

- **Sibling-variation rings.** The current node's siblings (the
  other moves that could be played from the parent position)
  are rendered as stroke-only coloured rings on the board, so
  the user can see alternative branches without leaving the
  current position. Optional label-letter annotations (A / B /
  C / …) when more than one alternative exists.

- **Active-next-move hint.** A small grey ring at the next
  move along the active variation path — visible cue for
  "where this line is going."

- **Engine controls.** Status indicator, connect / disconnect /
  toggle in the toolbar. Auto-reconnect on transient drops;
  capability-negotiation with the proxy (`delta_analysis`,
  `transposition`, `adaptive_reevaluate`, `selector`) gates
  features that depend on proxy version. Hovering the VERSION
  metric shows the full `query_version` probe payload, plus a
  line inferred locally from the SPA's own replay-cache settings
  (on/off for cache write and cache lookup) — clearly marked as
  SPA-side configuration rather than something the proxy
  advertises.

- **Multi-model engine selection.** When the proxy is in
  SELECTOR mode (multiple labelled upstream KataGo instances),
  a Toolbar dropdown lets the user pick which model serves the
  active board. The choice flows through to the wire as a
  `model` field on each analysis query.

- **Persisted NN-cache context** `[experimental]`. A checkbox +
  text field beside the model picker lets the user attach a
  named context to KataGo's persisted neural-net cache (a
  newer KataGo capability — the engine keeps evaluations on
  disk across sessions rather than recomputing them from a
  cold cache each time). Wire contexts are namespaced under
  the signed-in username so multiple users sharing one engine
  never collide. Enabled automatically for spaced-repetition
  review — each card gets its own context, re-attached on
  every card advance — and available as a manual toggle
  elsewhere. Requires the connected engine to be configured
  with a persisted-cache directory; on an engine without it,
  the toggle surfaces the engine's own refusal rather than
  silently doing nothing.

- **Engine-vs-engine match.** A modal lets the user configure
  black and white engines (independent model + visit budget
  per side), an end condition (N moves), and starts an
  alternating self-play from the current position. The match
  opens its own WebSocket so the singleton analysis service
  stays responsive; STOP MATCH on the toolbar interrupts
  cooperatively.

## Analysis charts

A per-board "Analysis" tab hosts the chart cluster — every
chart reads from the same in-memory ledger of merged KataGo
packets, keyed by `(configHash, nodeId)`.

- **Tabbed layout.** The charts are organised into tabs — the
  default split is **Basic** (score lead + delta), **Distributions**,
  **Stability**, and **Multiresolution** — and only the active tab's
  panels are rendered, so switching tabs focuses the view (and keeps
  the panels you aren't looking at from recomputing as packets
  stream). The timeline rugplot stays pinned above the tabs. The
  whole tab set is customisable — create, rename, reorder, and assign
  panels under **Settings → Analysis Layout** (see Power-user
  customisation).

- **Timeline / rugplot.** Per-move visit pressure rendered as
  a rug along the variation path; densest segments draw the
  eye to where the engine has spent the most cycles. Includes
  selection-range affordance for triggering re-analysis with
  an explicit visit budget over a chosen ply window.

- **Winrate / score-lead / state charts.** Configurable
  per-move metrics — winrate, scoreLead, and any
  palette-defined state function — rendered as line charts
  across the variation path. Clicking a point navigates the
  board to that move; hovering surfaces a board-thumbnail
  preview.

- **Multiresolution-interval triangular heatmap.** A triangular
  heatmap rendered from KataProxy's `triangular` enrichment.
  Each cell encodes the engine's evaluation of a slice of the
  variation at a given resolution; clicking a cell projects to
  the matching ply range and re-evaluates. Hovering a cell fills
  a fixed preview window below the heatmap with the start and end
  board positions of that interval (plus the colour, move range
  and value). (Previously labelled "Stability Interval Analysis"
  — renamed in chart code; the earlier nomenclature was
  misrepresenting what the panel actually shows.)

- **Custom palette state functions.** Every visible metric is
  defined by a user-editable expression over KataGo's response
  packet (winrate, scoreLead, visit distribution, ownership
  map, policy head, principal variations). Adding a new metric
  is one entry in the palette editor — no source edits.

- **Range-selection re-analysis.** Drag a range on any chart
  and request fresh KataGo evaluation across that range with a
  caller-specified visits target. The chart updates as packets
  arrive.

- **Adaptive re-evaluation controls.** When adaptive
  re-evaluation is enabled, the user can pick the analysis
  value function used for worst-turn selection; proxy-hosted
  learned predictors (`learned_v1`) appear as options when the
  connected proxy advertises them `[experimental]`.

- **Analysis bundle persistence.** Save the active board's
  analysis ledger as a per-board bundle on the backend; restore
  on next session for the same board. Manual save via the
  AnalysisControls panel (or auto-save if `analysisAutoSave`
  is on, debounced after each authoritative ledger record).
  The panel's subtitle reports record count + stored size, plus
  a savings ratio when the bundle was uploaded under a
  compressing scheme ("307 analyses · 795 KB, saved 78% from
  3.6 MB").

- **Analysis bundle compression** *[experimental]*. The
  registry editor exposes a wire-format choice under engine →
  katago → bundleCompressionScheme:
    - `'v1'` — the historical wire (JSON + gzip on the backend).
    - `'v2-projected'` — lossless on the SPA's typed shape. The
      frontend projects each packet through the typed-shape
      allow-list (drops every KataGo field the SPA never reads,
      like `scoreStdev` / per-move `ownership`); the backend
      brotli-wraps the result. Reconstruction is bit-identical
      for every field the SPA reads.
    - `'v2-quantized'` — lossy. In addition to projection,
      ownership is 4-bit-uniform-quantised (max-abs error ≤
      0.0625) and policy is 8-bit-quantised over its legal
      cells (max-abs error ≤ 0.002 on legals; illegal cells
      exact). The byte leader from the 2026-05-25 research
      arc; ~85% smaller than canonical JSON. The Q4 step on
      ownership produces visible banding on slowly drifting
      cells.
    - `'v2-quantized-hifi'` — same as `'v2-quantized'` but
      ownership is 8-bit-uniform-quantised (max-abs error ≤
      0.004). The banding effect is gone at the cost of ~6%
      additional bytes; pick this if you study ownership maps
      and the precision shows through.
    - `'v2-quantized-hifi-xor'` — same shape and reconstruction
      quality as `'v2-quantized-hifi'`, with byte-level XOR
      delta encoding across consecutive packets in a bundle.
      Brotli compresses the literal-zero bytes the XOR produces
      when consecutive packets share Q8 bin values; the
      2026-05-26 compression-evaluation framework probe
      measured ~23% additional post-brotli savings vs. the
      plain hifi variant on a 40-game corpus. Reconstruction is
      byte-identical to hifi (XOR is algebraic, no precision
      loss).
  Default is `'v1'`. Stored bundles always decode regardless
  of the current selection — flipping the toggle only affects
  future saves.

## Spaced-repetition study — the Cards tab

The Cards tab is the primary study surface. Splits into
**Decks** (curated subsets of cards for focused review) and
**Browse** (file-manager-style navigation of every game-source
in the database).

### Card minting

Turn any position on any board into a **flashcard**. The mint
modal collects:

- **Target moves** — how far past the position the engine
  evaluates when grading the user's response.
- **Default visits** — the visit budget for grading queries.
- **Discount γ** — Ebisu's recall-decay parameter, per card.
- **Analysis palette** — which palette compiles the grading
  signal.
- **Calibrate komi** — an opt-in pedagogical control, shown
  only when an engine is connected. When checked, minting first runs a fresh bounded
  evaluation of the position (at a per-mint visit budget,
  prefilled from a user setting) and adjusts the minted card's
  komi so the position is even — teaching the student the
  correct move set *as if the game were balanced*, rather than
  the move set the current score margin favours. If the
  evaluation fails (engine disconnect, error, timeout) the mint
  aborts loudly rather than minting an uncalibrated card; the
  system log records the komi set (and notes when it was clamped
  to KataGo's range).
- **Tags** — comma-separated plain tags attached to the card.
  Virtual tags (the `$tactic,~$blocked` macro form) are NOT
  authored at mint time; they live as a query-time
  macro-expansion language layered on the datalog-like tag DSL
  used by deck pipelines. See *Decks* below for how virtual
  tags participate in selection.
- **Lineage** — the card is born either as a *Root* (new
  origin from the SGF) or as a *Branch* (derived from an
  existing card), forming the parent-child *Heredity tracking*
  surface the pedagogy depends on.

### Decks (the pipeline DSL)

A **deck** is a saved pipeline that produces a card list at
review time. Pipelines compose stages: `select` (lineage or
tag-DSL), `take` (limit count), `shuffle`, `order` (BFS, DFS,
recency, …). Composition is JSON-shaped and hand-edited via a
CodeMirror 6 editor with continuous lint. The full grammar —
stages, selections, order keys, structural coordinates — is
documented in `backend/docs/tree-dsl.md`.

- **Tag-DSL virtual tags.** Define `$attack :- $tactic, ~$blocked`
  in the editor and reuse `$attack` as a tag elsewhere. The
  language supports negation in definitions, parenthesised
  grouping, and transitive references; full grammar, semantics,
  and worked examples in `backend/docs/tag-dsl.md` (an interactive
  REPL ships at `backend/scripts/tag_dsl_repl.py`).

- **Context-id macros.** Use `${N}` for one game-source display
  ordinal, `${start-end}` for the half-open interval
  [start, end), `${start-}` for all known ordinals from start
  onward, or `${*}` for all known ordinals. The SPA selects
  from the loaded forest stats; the backend resolves the chosen
  ordinals to roots within the caller's tenancy.

- **Hyperparameter harness** `[experimental]`**.** Decks can
  declare *holes* — named handles bound at pipeline-run time.
  A bare identifier in value position (e.g.
  `{ "stage": "take", "n": deck_size }`) marks a hole; the
  CardSet editor lints definitions against usage with a
  per-declaration panel for name / type / default / constraints.
  Clicking "Run pipeline" or "Start Review" opens a small modal
  that collects values (defaults pre-filled, per-field validators
  in place) — same deck produces a family of related sessions
  parameterised by the holes, with no deck duplication. Built-in
  default decks ship with their session-size knob (`deck_size`)
  declared as a demonstration.

- **Start review.** "Start Review Session" runs the pipeline
  and immediately enters review mode. "Run pipeline" runs the
  same query but stays in browse — useful for inspecting what
  a deck would surface without committing to study it.

### Review sessions

In-session, the right panel of the Cards tab transforms into
the review controls:

- **Card N of M counter.** Always visible — progress through
  the session.

- **AWAITING_MOVE state.** The board is set to the card's
  position; the user plays their guess. Move suggestions are
  hidden during this phase so the user isn't influenced by the
  engine.

- **Start marker in the game tree.** While a review session is
  active, the game-tree panel rings the node the current card
  starts from — the same visual family as the green "play vs
  engine" head ring and the engine-match head, an accent-colored
  ring around the node's circle. It appears when a card loads and
  disappears when the session ends, so navigating the tree
  mid-review always shows where the card began.

- **Engine response and grading.** After the user moves,
  KataGo evaluates the position; the palette-compiled grading
  signal produces a recall outcome that Ebisu uses to schedule
  the card's next review.

- **INTERMISSION state.** Between cards, suggestions become
  visible and the intermission chart shows the user's move in
  context (palette-derived metrics). Click anywhere on the
  intermission chart to navigate the board to the position
  before that move.

- **Per-card visit override.** A number input on the in-session
  panel lets the user override the visit budget for the current
  card. Each card carries its own `defaultVisits` set at mint
  time (cards are the things that have visit budgets — decks
  are ephemeral DSL programs that asynchronously resolve to a
  card list, not parameter carriers; the same deck evaluated at
  different times can produce different card sets per the
  time-dependent Ebisu schedule). The override applies to the
  current card only and persists across the session.

- **FINISHED state.** Session-end summary; back to the deck
  picker.

- **Back / Forward (deck repeat).** Step back to a card already
  visited this session and its exact played line, per-move
  scores, and grading chart reappear — no re-analysis, nothing
  lost. A card revisited this way is view-only ("Reviewed"): no
  new moves, no re-grading. "Retry Card" (with a confirmation,
  since it replaces the recorded score) discards the retained
  attempt and re-enters the card fresh for a genuine second try.
  Forward returns to wherever the session was, including an
  attempt left mid-move. Retained visits are session-scoped —
  they don't survive "End Session" or closing the tab.

### Browse mode (Forest Directory)

A file-manager-style navigator alongside a card-tree chart.

- **Game-source → roots hierarchy.** The left navigator lists
  game-sources at the top level; expand a game-source to see
  its root cards. Aggregate counts per game-source (total
  cards, total reviews, average recall). The "Game ID" badge
  on each game-source row is the stable identifier the user
  references in context-id macros (`${N}`, `${start-end}`,
  `${start-}`, and `${*}`).

- **Card-tree forest visualisation.** Selecting a game-source
  or root in the navigator renders the matching card tree as
  an ECharts tree-series in the right pane. Per-tree
  accordion: one tree expanded at a time. Hover a card node
  for a board-thumbnail preview. Orientation toggle
  (horizontal / vertical).

- **Active-set overlay.** When a deck-pipeline result is
  loaded, the matching cards in the tree paint blue (active
  set); context cards stay grey. During an active review
  session, the current card paints orange so the user can see
  where they are in the deck's forest.

## SGF library — the Library tab

A first-class repository for the user's collection of SGF
files: import a directory of games, browse them in a
sortable / filterable table, preview the position on a
scrubbable mini-board, open one on the active board for
analysis or card creation.

### Importing

Three entry points, all converging on the same chunked-
upload pipeline:

- **Drag-and-drop** an SGF file or a folder of SGFs onto the
  import zone at the top of the Library tab. The dropped
  directory is walked recursively; non-`.sgf` files (READMEs,
  `.DS_Store`, thumbnails) are filtered client-side.
- **Pick files…** opens the native multi-select file picker.
- **Pick directory…** opens the native directory picker.
  Yields every `.sgf` under the chosen root with its
  on-disk path preserved into the library entry's
  `metadata_extra.source_path`, so a collection organised
  by `sgf_db/1996/cho-vs-lee.sgf` keeps that lineage for
  any future collection-grouping feature.

Uploads chunk at 1000 files per request (matching the
backend's per-request cap); progress shows "Reading N / M",
then "Uploading chunk X / Y" with running counts of
`created` / `deduplicated` / `errored` outcomes. Duplicate
SGFs (same canonical content, same user) deduplicate at
import — re-importing a folder is idempotent.

### Browsing

A master-detail layout: virtual-scrolled table on the left,
preview pane on the right. The table renders at 25k+ rows
without lag — only the visible window plus a small overscan
is in the DOM at any time, with the rest occupying the
scrollbar via a tall spacer.

- **Sortable headers.** Click `Date`, `White`, `Black`,
  `Result`, `Rules`, or `Size` to sort; click again to
  reverse. Stable secondary sort on row id so ties don't
  shuffle across pages.
- **Player filters.** Two autocomplete inputs (one per
  side); type a prefix and pick from the dropdown. The
  cache is the distinct player set across the user's
  library, frequency-ordered, fetched once at tab mount
  and refreshed after imports.
- **Click selects, double-click opens.** Click a row to
  populate the preview pane; double-click to send the game
  to the active board (passing through the shared
  dirty-board guard — same modal + remembered preference
  as Browse-mode card loads).

### Preview pane

Header carries player names + date + result + ruleset +
board size. The mini-board renders via the same SVG
renderer the card-tree thumbnails use. A scrub slider
underneath traverses the main variation move by move —
useful for quickly checking "does this game match what I
thought it was" before opening it on a full board.

Two action buttons:

- **Open in board** routes through the dirty-board guard
  (asks-or-honours-preference depending on
  `navigation.actionOnDirtyBoard`), stamping the
  library row's `client_game_id` onto the loaded board so
  a subsequent card mint reuses the existing library row
  via the backend's `get_or_create_game_source_by_client_id`
  dedup — the library is the seed bed, not a parallel
  namespace.
- **Delete from library** removes the row; cards minted
  from this game survive (cascade is `ON DELETE SET NULL`)
  but lose the source link.

### What's deferred

- Player-name normalisation (Cho Chikun / 趙治勳 / Cho U
  variants stay as raw strings; query-time normalisation
  when it bites).
- Collection / tag grouping at the library level (different
  from card tags; absent until a concrete use case).
- Full-text search on player names or descriptions (simple
  LIKE filters suffice).

Design rationale: `docs/archive/notes/design/sgf-library-plan.md`.

## Power-user customisation

The application's working philosophy is "transparent depth" —
every abstraction the system uses is exposed and editable.

- **Palette editor.** The Analysis Environment is a palette of
  named functions over KataGo's response packet. Each function
  is a Python-shaped expression (e.g.
  `_maxvisits(x) / x["rootInfo"]["visits"]`). Built-ins like
  `safe()`, `entropy()`, `player_sign(x)` are available. Add
  your own metrics; reuse them in charts, in card-grading
  pipelines, anywhere the palette is consulted.

- **Analysis layout editor.** Organise the Analysis tab's charts
  into your own tabs (Settings → Analysis Layout): add, rename,
  reorder, and delete tabs, and assign each panel to a tab. Only
  the active tab renders, so a focused tab is also lighter while
  analysis streams; panels left unassigned are hidden. The default
  is a four-tab split (Basic / Distributions / Stability /
  Multiresolution).

- **Registry editor.** A dynamic editor over the entire
  AppSettings tree — engine URL, KataGo override settings,
  palette parameters, PV animation knobs, board overlays,
  chart visibility, every tweakable threshold. Add /
  remove / mutate keys at runtime; changes apply immediately
  and persist on next sync.

- **Knob registry.** A cross-domain sliders surface in the
  Other tab, listing every preference-flavoured scalar in
  the system grouped by domain (Display, Engine, Palette, …).
  Drag a slider; the underlying value updates in real time
  on every consumer surface that reads it (board overlays,
  watchdog animation pacing, intensity gradient). When qEUBO
  is running an experiment, the parameters it controls show
  as locked with a tooltip naming the consumer; the same
  enforcement applies when other consumers (autonomous-SR
  scenarios, etc.) take a claim. Sliders for analysis-env
  palette parameters appear automatically when their range
  is configured in PaletteEditor. A toolbar quick-access
  popover ("SLIDERS" badge) gives a priority-ordered hover
  list of the same sliders in compact form for rapid
  adjustment without switching tabs; the Other-tab editor
  remains the spacious grouped view.

- **Card-set editor.** Tree-DSL pipelines edited in CodeMirror
  6 with JSON5-superset dialect (trailing commas, single
  quotes admitted). The hyperparameter-declarations panel lives
  alongside the pipeline editor and lints definitions against
  usage.

- **Keyboard registry.** All keyboard shortcuts route through
  a single hardware-event-to-domain-verb registry. Editable
  bindings, with form-control / contenteditable guards so
  shortcuts don't fire while typing.

## qEUBO palette calibration `[experimental]`

Bayesian preference-based optimisation over palette parameters.
The user presents themselves with two candidate palette
configurations (A vs B) during review, expresses a preference,
and qEUBO updates a posterior over the parameter space — over
many comparisons, converges to a palette that surfaces reviews
the user finds most valuable.

- **Audition toggle.** Try A or B non-destructively — overrides
  what the engine sees during this session without persisting.
- **Verdict pair.** "I prefer A" / "I prefer B" — submits the
  qEUBO observation without changing the active palette.
- **Apply.** Promote the currently-effective audition into the
  active palette parameters.
- **Pin.** Save and name the parameter set qEUBO is currently
  presenting — promotes the live A-or-B candidate into a
  durable named entry so the user can return to it after
  further optimisation rounds.
- **Bookmarks.** The list of pinned parameter sets, independent
  of the experiment lifecycle (bookmarks survive experiment
  deletions, restarts, etc.).

Status: feature-complete in code; end-to-end UI validation with
Redis still pending. `QEUBO_ENABLED=False` by default on the
backend; flip the env-var to opt in.

## Workspace and chrome

The chrome is compiled from a small layout-as-data language (LYT):
a per-screen-class grid program, checked in as a plain data
structure, that a generic renderer interprets — moving a widget
between a tab and a side-by-side split is a data edit, not a
template rewrite. Two screen classes exist today, **landscape**
and **portrait**; the app measures its own aspect ratio and swaps
between the two compiled programs automatically (with hysteresis,
so a window sitting near the boundary doesn't flicker between
them), each with its own resizer/tab/rail arrangement suited to
the shape.

- **Resizers.** Two independent drag handles: one between the
  board column and the tree-plus-control-panel region (landscape
  only — portrait's single-column stack has no equivalent split to
  own), and one between the game-tree panel and the control panel
  (both screen classes). Drags persist across sessions. The Cards
  tab's own tree-forest resizer (inside Browse mode) is a separate,
  unrelated control. A **"Default layout"** button at the bottom of
  the corner presence menu (below) clears both drags in one click,
  returning each resized region to the size the app would compute
  fresh for the current window — not a remembered factory pixel
  value, so the result can differ before and after a window resize.
  It only touches these two drag facts; which panels are shown or
  hidden is untouched. At a narrow/short window where a panel would
  already be hidden for lack of room, it stays hidden after the
  reset — that's the correct outcome, not a partial reset.

- **Toolbar organisation.** Two purposed clusters sit in the side
  column (landscape) or the top strip (portrait): an **engine
  cluster** — connect/disconnect, mint-card / learn-this-path /
  play / match, and (once connected) the live engine-telemetry
  readout — and an **app cluster** — load/save SGF, the knob
  quick-access popover, the setup tool palette, PBO calibration,
  the engine address editor, and the locale picker. Connecting or
  disconnecting the engine only changes what's visible *inside*
  the engine cluster's own reserved space; it never moves anything
  else on screen. Move-navigation (first/previous/next/last, the
  genre-standard `|< < > >|` cluster) lives on the status bar
  directly under the board, alongside Pass and the move-number
  toggle, rather than in either toolbar cluster.

- **Corner presence menu.** A small button in the bottom-right
  corner opens a popover listing the panels that can be toggled
  on or off — the board rail, the position preview panel (see
  "Multiple boards in tabs" and "Position preview panel" above),
  the **control panel**, and the **setup tool palette** — plus the
  board-rail style selector (docked-in-layout vs.
  popover-from-a-corner-button, described there too). The menu is
  the one home for panel visibility; it replaced a set of
  individually-scattered collapse toggles. Each checkbox reflects
  the CURRENT screen size's own sensible starting point until the
  user explicitly changes it — the control panel starts checked on
  a wide window and unchecked on a narrow/tall one (repetition-
  first: a narrow window prioritises the board and game tree), and
  a user's own choice, once made, always wins over that starting
  point and is remembered across sessions. The same popover's
  "Default layout" button (see "Resizers" above) lives at the
  bottom, below the panel checkboxes and the rail-style selector —
  this menu is the one existing chrome surface that already gathers
  layout-shaping controls, so the reset action joins it rather than
  opening a second menu.

- **Tabs.** The control panel hosts five named tabs: Library (the
  SGF repository above), Cards (the primary study surface above),
  Settings (managed registry + palette + deck editors + analysis
  environment), Analysis (the chart cluster), Other (gradient
  calibration, qEUBO bookmarks). On a narrow/tall (portrait) window,
  where the control panel starts hidden to keep the board and game
  tree front-and-centre, a small button appears next to the corner
  presence menu to open it as a temporary popover with every tab
  still fully working — closing the popover (the same button, a
  click outside it, or Escape) returns to the narrow layout without
  changing the underlying show/hide choice.

- **Overlay banners and alerts.** Transient chrome — the
  keybinding-capture banner, a workspace-save-error banner — and
  the system log (below) render in a fixed overlay layer anchored
  above the corner presence menu, never as in-flow chrome that
  would push the board or tree smaller. The layer contributes no
  layout cost and is verified never to overlap the board.

- **Setup tool palette.** The classic Go-editor setup mode (place
  a BLACK/WHITE setup stone, or a triangle mark, without it
  counting as a played move) docks as a fixed-space toolbar
  cluster — its trigger and open panel never cover the board,
  by standing design rule. Hidden by default; a checkbox in the
  corner presence menu turns it on, and the choice persists across
  sessions.

- **Debug menu** *(development builds only)*. A pill-shaped
  trigger consolidating cache-clearing, perf-scenario, popover-
  stress, and jank-test affordances used while developing the
  chrome itself. Absent from production builds; not a
  user-facing feature.

- **Internationalisation.** Vue-i18n with bundled catalogs.
  English source is fully populated. Simplified Chinese,
  Japanese, and Korean ship as LLM-drafted catalogs with a
  machine-translation notice — native-speaker review is the
  remaining gate per locale. Locale picker in the toolbar;
  selection persists across sessions. The first-run setup
  wizard's opening step offers the same choice — picking a
  language there takes effect immediately, so the rest of the
  wizard (and the app) renders in the chosen language right
  away.

- **System log.** A panel showing errors, warnings, and info
  messages; renders in the overlay layer described above. A small
  toggle button next to the corner presence menu opens and closes
  it manually, and the choice persists across sessions. Error /
  warning arrivals also briefly auto-reveal it regardless of the
  manual setting, so the user notices even when the panel is
  collapsed. Its build-identity readout shows the frontend branch
  (or explicitly identifies detached/unavailable metadata), full
  commit hash, and whether the frontend source tree was clean or
  modified when Vite started.

- **Theme substrate.** All chrome colours and typography route
  through CSS variables. A "Gradient Calibration" surface in
  the Other tab lets the user tune the colour gradient driving
  move-suggestion intensity.

- **High-contrast text (opt-in).** A checkbox next to the theme
  picker (Settings → Advanced Registry → `appearance.highContrastText`)
  darkens the light ("cluster") theme's low-emphasis text and
  primary accent colour just enough to clear WCAG's 4.5:1 contrast
  floor — same hues, better readability. Off by default; leaves the
  dark theme and every chart / data-series colour untouched either
  way.

## Authentication and persistence

- **Zero-friction local-install mode.** A fresh install runs
  transparently passwordless — open the app and the workspace
  is yours. Switch into multi-user mode by flipping the
  backend's `ALLOW_PASSWORDLESS_LOGIN` flag.

- **Optional username + password.** Register, sign in, sign
  out, switch user. The login modal handles all four flows.
  JWT-based, with auto-401 retry plumbing so a session
  expiring mid-use doesn't lose the user's place.

- **Identity-aware workspace sync.** The entire SPA state
  (open boards, expansion state, palette overrides, analysis
  ranges, settings) is debounced-uploaded to the backend as a
  single per-user document. On sign-in, the document hydrates
  back into the SPA. Schema migrations bring older blobs
  forward through `frontend/src/store/migrations.ts`.

- **Force-persistence button.** In Settings — bypasses the
  debounce and writes immediately. Useful for debugging or
  before a known disconnect.

- **Future-workspace recovery.** If the workspace document saved
  on the server is from a newer app version than the one
  currently running (schema migrations only walk forward), the
  app no longer goes blank. A blocking prompt names both
  versions and offers two explicit choices: continue this
  session on in-memory defaults with saving suppressed (the
  server's newer workspace is left untouched — the default,
  non-destructive option), or reset the server workspace to
  defaults, permanently overwriting it (behind a confirmation
  that spells out what is lost). If "continue" is chosen, a
  persistent banner keeps reminding that saving is off for the
  rest of the session, with the same reset option still
  available from there.

- **Versioned study backup and restore.** A scriptable, tenant-scoped
  archive captures Cards, Library, Workspace and Analysis by default,
  with composable unit selection for recovery. The artifact records its
  producer commit and relevant backend/frontend schema versions; restore
  verifies checksums and stable card identities, refuses incompatible
  code/schema pairs, and never runs migrations. See
  `docs/backup-restore.md` for the operator workflow.

## What's intentionally absent

- **No multiplayer.** The engine is the only opponent.
- **No game database / playback library.** Storage is
  incidental to the SR workflow; loading SGFs is one-shot.

These are deliberate scope decisions, recorded in
`docs/handoff-current.md`'s "What this product is" section.

A **human-vs-engine play mode** is *not* on the
intentionally-absent list — it simply hasn't been built yet. The
engine-vs-engine match is the closest surface that ships today;
a casual play affordance is a plausible direction `[planned]`,
not a scope-line decision against the idea.

---

## Maintaining this tour

When you add a new user-facing feature, add an entry here in
the same PR — under the surface it lives on, with one to three
descriptive sentences. The full discipline is recorded in the
umbrella `CLAUDE.md`'s "User-facing tour" section.

**Immature-feature allowance.** A feature that ships but
hasn't been validated end-to-end should be tagged
`[experimental]`; one whose backend exists but UI is partial,
`[partial]`; one the architecture supports but which isn't
built, `[planned]`. Refining the entry as the feature firms
up is expected; pretending a feature is settled when it isn't
is the failure mode the tags exist to prevent.

If a feature is **removed**, remove the entry. If it changes
materially, update the description in the same PR.

## Companion docs

- `README.md` (umbrella) — clone, build, run.
- `docs/handoff-current.md` — the *why* (pedagogy + system-level
  orientation).
- `frontend/FILES.md` — per-file navigation map for the SPA.
- `frontend/README.md` — frontend-specific build / lifecycle.
- `frontend/CLAUDE.md` — frontend authoring discipline.
- `docs/adr/` — architectural decision records.
