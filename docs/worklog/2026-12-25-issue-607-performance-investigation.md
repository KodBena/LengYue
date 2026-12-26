# Issue #607 investigation: browser expansion, import OOM, and FoxWQ load time

- **Date:** 2026-12-25
- **Branch:** `docs/607-performance`
- **Scope:** Code-path analysis and discriminating test proposals for the three reported symptoms.
- **Evidence status:** Static source inspection only. No timing, memory, or cross-browser run was performed for this document. The actual FoxWQ SGF and the Linux OOM-killer record were not available in this investigation.

## Executive findings

1. **The Chrome/Firefox discrepancy is not caused by an explicit browser branch in the tree implementation.** Navigation and explicit expansion exercise materially different paths. Mainline navigation is deliberately kept away from full tree recomputation; expansion recomputes the visible subtree, runs the post-#668 relative-layout allocator, rebuilds display projections, and patches SVG. The code identifies the stages; only a same-fixture, cross-browser phase-attribution run can tell us whether the discrepancy is JavaScript/GC, Vue/SVG patching, browser rendering, or deferred hash-fill work.
2. **The SPA import path definitely materializes the entire selected corpus before it starts chunked upload.** All selected files are read concurrently with `Promise.all(File.text())` into one retained input array. The 1,000-file chunk size limits request size, not the client-side working set. This makes the SPA/browser process the first suspect for a 20,000-file OOM, but the killed process must be identified from kernel/cgroup evidence before attributing the incident.
3. **The FoxWQ load path processes every variation, not only the active line.** It parses the complete SGF, recursively constructs the complete engine graph, then recursively hydrates every node. Hydration clones the stones map for each node; move validation clones it again and allocates chain/liberty sets and queues. This is a concrete allocation/CPU pressure source for branch-heavy games. The 40 KB byte count is not a sufficient workload descriptor; node count, depth, and branch distribution are needed.

The proposed tests below are intended to localise these costs before any implementation change is chosen.

---

## 1. Chrome scrolls faster, but expands more slowly than Firefox

### Observation and current implementation

The observation is recorded in [#607 comment 7925936019](https://github.com/KodBena/LengYue/issues/607#issuecomment-7925936019): Chrome appears faster while scrolling through a game, while expanding a node in a large FoxWQ commentary game takes hundreds of milliseconds in Chrome and tens of milliseconds in Firefox.

There is no Chrome/Firefox conditional in the relevant tree path. The current implementation instead has two distinct workloads:

**Cursor navigation / scrolling**

- `TreeWidget.vue` watches the current node and calls `expansion.ensureVisible`.
- Since #668, mainline edges are implicitly visible. When navigation remains on the mainline, `ensureVisible` does not mutate the expansion map and does not invalidate `useTreeLayout`.
- The current-node marker is deliberately decoupled from the node loop: `activeRingPos` is watched and the standalone SVG circle is updated imperatively. It is not supposed to re-render the complete tree on every cursor move.
- This is consistent with the earlier navigation-cost work in [the 2026-05-30 TreeWidget worklog](2026-05-30-perf-treewidget-nav-cost.md).

**Explicit branch expansion**

- The toggle calls `expansion.toggle`, changing the variation-child set for that fork.
- `useTreeLayout`'s `watchEffect` observes that change and runs `filterToExpandedSubtree` followed by `computeLayout`.
- `computeLayout` builds a bottom-up relative subtree plan. For each variation child it searches for a first-fit track offset by checking translated per-depth occupancy profiles, merges occupancy sets, and later materializes absolute positions.
- `TreeWidget` then rebuilds its `nodeList` and SVG `edges` projections. Vue patches the new/changed SVG groups and paths. Per-item `v-memo` reduces unnecessary vnode/DOM work, but does not make the new branch free to construct or render.

This is why the two observations need separate tests. A mainline scroll can avoid a layout pass altogether; an explicit expansion necessarily requests a new visible-tree layout and rendering pass.

### Allocation and deferred work worth measuring

The source makes allocation/GC a plausible hypothesis, but does not establish that it is the cause of the browser delta:

- The relative-layout builder creates a layout object per visible node, child-layout arrays for forks, and per-depth occupancy sets. `firstAvailableOffset` can test multiple candidate offsets for a variation; each candidate walks shared profile depths and occupied tracks. High fan-out is the case most likely to amplify this.
- Filtering, `nodeList`, and `edges` each create derived objects/arrays for the visible tree. SVG rendering adds a separate browser-engine workload.
- A `nodeList` change also schedules `requestHashFill`. That operation is debounced by 150 ms; its flush serializes active paths and calls the backend in sequential batches of at most 200. It is asynchronous relative to the expansion's immediate layout/patch, but can contribute to the perceived settling time after the click.

The application path contains no browser-specific branch that would explain “Chrome expand is 10× slower” by inspection. The likely categories are JavaScript engine/GC, time spent in the allocator, Vue/vnode work, SVG DOM/style/paint, or the deferred node-hash fill. We need measurements at those boundaries.

### Proposed test: cross-browser phase attribution

Add a small cross-browser scenario runner rather than trying to compare the existing Chromium-only trace with a manually selected Firefox profile. The current `perf-capture.mjs` uses Chromium/CDP; it does not run the same scenario under Firefox.

Use the same real FoxWQ SGF in both browsers, on the same machine and fixed viewport/device scale. Disable KataGo queries and other unrelated background work. Warm each browser before collecting results, then alternate browser order (for example Chrome–Firefox–Firefox–Chrome) to expose machine drift. Each run must assert identical graph and workload witnesses before its timings are compared.

Run two independent cases:

1. **Mainline navigation:** send the same wheel/scroll gestures over the same navigation surface that produced the reported symptom (fixed delta and cadence, e.g. 165/200 steps), starting from the same node each time. Assert that the expansion map and layout reference remain stable for mainline-only steps. Record input-to-cursor latency and TreeWidget render/patch counts. Run a second, programmatic `nav.next()` pass as a control: if only wheel-driven navigation diverges, the event/input path is implicated rather than the tree update itself.
2. **One explicit expansion:** reset to a known collapsed state, expand the same high-fan-out fork, wait for the UI to settle, collapse it, and repeat. Use a warm-up block followed by at least 10 measured expansion/collapse pairs. Record the visible-node delta, edge delta, changed-position count, layout rows/columns, and final SVG node/path counts.

Add User Timing marks around these stages:

- expansion toggle / expansion-map publication;
- `filterToExpandedSubtree`;
- `computeLayout`;
- `nodeList` and `edges` projection;
- Vue render and patch;
- the next two animation frames (paint/frame completion proxy);
- the later 150 ms node-hash flush, recorded as a separate phase.

Capture a native profile for each browser: Chromium trace with GC events and scripting/rendering categories; Firefox Profiler with JavaScript, GC, DOM, style, layout, and paint markers. Do not infer GC from a long task alone.

**Interpretation:**

- If `computeLayout` dominates in both engines, the allocator is the target; compare its per-call cost against `#670`'s pure/representative graph benchmarks.
- If Chrome's allocator time is comparable but its render/patch or style/paint phase is much larger, the difference is in Vue/SVG/browser rendering, not the allocator.
- If the gap coincides with Chrome GC pauses or high allocation volume, the profile can substantiate the allocation/GC hypothesis and identify the allocating call stacks.
- If the immediate expansion is fast but the delay appears in the later hash-fill phase, instrument serialization and backend hash calls separately.
- If the graph/visible-node/edge witnesses differ, the runs are not comparable and their time delta is not evidence.

Issue [#670 — Measure and bound game-tree layout costs on large/deep SGFs](https://github.com/KodBena/LengYue/issues/670) already owns the post-#668 allocator benchmark, including first-fit worst-case, retained expansion state, and bitset evaluation. It is explicitly blocked by #607. The cross-browser scenario above complements #670 by separating the browser rendering path from the engine allocator; it should not duplicate #670's pure allocator work.

---

## 2. GoGoD import OOM: SPA, API process, or database?

### Confirmed SPA-side unbounded working set

The directory-import path in `frontend/src/composables/library/useLibraryImport.ts` currently does the following:

1. `filesToInputs(files)` maps over the complete file list and starts `File.text()` for every file inside one `Promise.all`.
2. Each completed read is stored as a `LibraryImportInput.rawContent` string in an array whose length equals the entire selected corpus.
3. `importAcceptedFiles` waits for that entire array before it enters the uploading phase.
4. Only then does `LibraryService.importGames` split the already-materialized inputs into 1,000-file request chunks and send them sequentially.

Consequently, 1,000 is **not** a bound on SPA memory. All 20,000 raw SGF strings remain reachable while the chunks are uploaded. During each request, `JSON.stringify` also creates a serialized request body for that chunk. The original full input array remains live until `importGames` returns. `useLibraryImport` also stores the final outcomes until reset.

The setup-wizard path has a separate, intentional retention shape: `useWizardImportStaging.stageFiles` stores every staged `rawContent` in the wizard's `plan` until commit/clear. If GoGoD was imported through that path, the same full-corpus retention applies even before commit.

This is a code-established unbounded-by-chunk client working set. It makes the browser renderer a credible OOM candidate **only on the host where that browser process is running**. If the SPA browser and API server are on different machines, the browser's working set cannot directly trigger the API server's Linux OOM killer; in that deployment the server-host OOM record must point to an API, database, or other server-side process. Establish which host produced the kernel record before treating the SPA path as the cause.

### What the backend does

The API path is chunk-bounded by **file count**, not by total request bytes:

- `SGF_LIBRARY_IMPORT_BATCH_MAX` is 1,000.
- The route parses one `ImportGamesRequest`, maps its items to service inputs, and runs that request inside one database transaction.
- `GameLibraryService.import_games` normalizes every item in the request and retains a slot for each successful normalized request. Each such value contains the original raw SGF plus the canonical content and metadata.
- The repository processes those requests sequentially, with a SAVEPOINT per file. It does not receive the full 20,000-file corpus in one request from the current SPA client.
- `normalize_sgf` uses `sgfmill.Sgf_game.from_string`, so each request's SGFs are parsed as complete SGF trees, including variations.

Thus there is also a bounded-per-request server memory/CPU cost, and a request containing 1,000 unusually large SGFs can still be large. The present code inspection did not find a backend-side in-memory accumulator of all 20,000 files across requests. That does **not** rule out an API or database process OOM; it means that we must identify the killed process instead of inferring it from the UI symptom.

### Proposed test: split-origin 20,000-file replay

Use the exact GoGoD directory, but run against a disposable tenant/database or a restorable database copy. First produce a manifest with file count, total bytes, median/p95/max SGF bytes, and (where practical) SGF node/variation counts. This makes “20,000 files” a reproducible workload rather than an unqualified count.

Run two isolated experiments using the same manifest:

**A. SPA-only staging test**

- Select the directory through the normal Library import UI.
- Intercept and hold the first `POST /library/games/import` before it reaches the backend. The current code enters upload only after all `File.text()` promises resolve, so this captures the exact pre-upload high-water point.
- Sample the browser renderer's RSS/PSS and its containing cgroup's `memory.current`/`memory.peak`; also record bytes read and files completed.
- Repeat at 1,000, 5,000, and 20,000 files. Do not use only `performance.memory`, which is Chromium-specific and not a cross-browser process-memory measurement.

**B. API-only import test**

- Replay the same SGFs directly to the API in the current 1,000-file request shape, sequentially, without the SPA.
- Sample the API worker process and database process RSS/PSS and cgroup peaks before, during, and after each request.
- Record request-body bytes, per-file outcomes, and the number of committed library rows after each completed chunk.

For the incident itself, retrieve the kernel/systemd-oomd record from the affected boot. On a systemd host, useful first probes are:

~~~sh
journalctl -k -b --grep='oom|Out of memory|Killed process'
journalctl -u systemd-oomd -b
~~~

For the relevant service cgroup, also record `memory.current`, `memory.peak`, and `memory.events`; for individual processes, sample `/proc/<pid>/smaps_rollup`. The kernel's “Killed process” line and cgroup path settle whether the victim was Chromium, the API worker, PostgreSQL, or another process.

**Discriminating result:**

- Browser memory rises sharply during A, before the first POST is released, while API/DB remain flat: SPA staging is the primary cause.
- A stays bounded but B climbs per request: investigate request parsing, SGF normalisation, transaction/adapter retention, or database behavior.
- Both stay bounded but the kernel killed another process: follow the actual cgroup/process evidence rather than the import path's apparent owner.
- Memory tracks total corpus size under the current SPA path but tracks only the largest upload chunk under a bounded pipeline: the SPA working-set diagnosis is confirmed.

If A confirms the client-side issue, the appropriate next design is a bounded producer/consumer pipeline: read only a limited number of files concurrently, form an upload batch bounded by **both file count and bytes**, upload it, release its raw strings, and only then read the next batch. A count-only cap is insufficient when SGF sizes vary. The current wizard staging contract is deliberately different because it retains a plan until Finish; it must either declare a safe staging budget or gain a streaming/large-import path rather than silently inheriting the Library import's all-in-memory behavior.

---

## 3. FoxWQ pro game: 40 KB SGF takes several seconds to load

### Code path and likely pressure source

The file-open path is:

- `useSgfLoader.loadFile`: `File.text()` → `@sabaki/sgf.parse` → `loadSgf` → add board to the store.
- `loadSgfIntoBoard` uses the same parser and engine loader for replacing an existing board (including the Library/performance-harness path).

The engine loader deliberately constructs and hydrates the complete game tree:

1. `transform` recursively visits every child of every parsed SGF node and creates an engine `GameNode` for it. It does not restrict this pass to the active variation.
2. `normalizeLeadingSetup` performs the Fox/FoxWQ leading-setup normalization.
3. `hydrate` recursively visits every node and computes its board delta. At each node it creates `nextStones = { ...stones }`. For move nodes, `validateMove` makes another `{ ...stones, [key]: color }` copy and runs chain/liberty searches using fresh Sets and queues. Each variation is hydrated from its parent's position, so branch-heavy files multiply this work across the whole tree.
4. While `loadSgf` runs, the parsed `@sabaki/sgf` tree and the newly constructed engine node graph coexist. The parser tree is still referenced by the caller until `loadSgf` returns.

The likely cost is therefore not “40 KB of text” in isolation. It is the number of SGF nodes and how they fan out, plus the per-node board-state copies and move-validation allocations performed while hydrating all branches. A commentary file with roughly three alternatives per professional move can have many times as many tree nodes as its main-line move count suggests.

There is a second, later phase to distinguish from loading itself. Once the board is published, `TreeWidget` filters to the currently revealed subtree and computes layout for that visible subset; it does not automatically lay out every hidden sibling variation. Its node-list watcher also schedules position hashing after 150 ms, which serializes paths and calls the backend in sequential batches. Those costs may affect when the screen feels settled, but they are not the same phase as SGF parse/transform/hydrate.

### Proposed test: phase-decomposed real-SGF load

Use the actual 40 KB FoxWQ file as a local test fixture for the measurement (do not commit it to the repository unless its provenance/licence permits that). Record at least:

- SGF byte length;
- parsed AST node count;
- resulting engine node count;
- main-line length;
- number of branching nodes and their fan-out distribution;
- maximum tree depth;
- count of actual move nodes versus move-less/setup nodes.

Add User Timing boundaries around:

1. file read;
2. `sgf.parse`;
3. `transform` (parsed tree → engine node map);
4. `normalizeLeadingSetup`;
5. `hydrate` (all branches);
6. active-variation path resolution and board/store publication;
7. `filterToExpandedSubtree` + `computeLayout`;
8. `nodeList` + `edges` projection and Vue render/patch;
9. first stable frame (two animation frames after the DOM patch);
10. deferred node-position-hash flush, reported separately.

Run at least five repeat loads with a fresh board and the same cache/viewport conditions; report median and p90 per phase and total time-to-first-stable-frame. Do not run engine analysis. Capture a browser CPU profile with allocation/GC events so that the time attributed to hydration can be matched to the actual functions and allocation stacks.

Use one control fixture derived from the same SGF with variations stripped while preserving the same root metadata and active main line. Record both fixtures' node counts and branch distributions; do not compare only their byte sizes. The control estimates the extra cost of parsing/transforming/hydrating commentary variations. A second capture with the real game but collapsed/default tree visibility separates full-tree hydration from visible-tree layout/rendering.

**Interpretation:**

- Large `sgf.parse` time: parser/AST construction.
- Large `transform` time: recursive graph construction / per-node object creation.
- Large `hydrate` time, especially with GC pauses: per-node stone-map copies, `validateMove`, and chain search are the primary targets.
- Large `computeLayout` time: hand off the measured graph to #670's allocator investigation.
- Large render/patch/frame time with a fast loader/layout: SVG/Vue DOM volume is the bottleneck.
- Large delayed hash-fill time: treat it as a separate post-load service/serialization cost, not as parse time.

The existing Chromium capture can accept an SGF with `--sgf` for scenarios that support it, and `--cpu-profile` adds V8 samples. That is useful as an initial Chrome profile, but it does not yet expose all of the loader phase boundaries above and it does not provide a Firefox counterpart.

---

## Recommended order

1. Recover the OOM-killer record first; it may immediately settle which process failed. In parallel, the SPA-only staging test is the highest-value reproduction because unbounded whole-corpus reads are directly visible in the current code.
2. Add the FoxWQ load-phase marks and collect one profile. This is a separate synchronous path and can be measured without KataGo.
3. Restore the deterministic #607 harness sufficiently to run the cross-browser tree comparison. Keep #670's allocator-only benchmark as a separate layer of evidence.

No implementation change is proposed by this document. In particular, no allocator rewrite, hydration rewrite, or import-pipeline change should be made solely from these source-level hypotheses. The test results should identify the dominant stage first.

## Source map

- Frontend import: `frontend/src/composables/library/useLibraryImport.ts:122-151,310-356`; `frontend/src/services/library-service.ts:68-84,306-345`.
- Backend import: `backend/api/routes/library.py:130-180`; `backend/services/game_library_service.py:69-145`; `backend/repositories/game_library_repository.py:106-200`; `backend/domain/normalization.py:80-152`.
- SGF load: `frontend/src/composables/sgf/useSgfLoader.ts:45-78`; `frontend/src/composables/sgf/loadIntoBoard.ts:47-76`; `frontend/src/engine/sgf-loader.ts:88-150,155-258`; `frontend/src/engine/rules.ts:9-125`.
- Tree expansion/layout: `frontend/src/composables/forest/useTreeLayout.ts`; `frontend/src/composables/forest/useTreeExpansion.ts`; `frontend/src/engine/tree.ts:36-244`; `frontend/src/components/tree/TreeWidget.vue:232-311,453-544,577-708`.
- Deferred hash fill: `frontend/src/composables/cards/useNodePositionHashes.ts:25-45,190-294`.
- Existing blocked allocator follow-up: [#670](https://github.com/KodBena/LengYue/issues/670). Existing performance operations guide: [PERFORMANCE.md](PERFORMANCE.md).


---

## Maintainer clarification and bounded work decomposition (2026-12-25)

This section supersedes earlier proposed stimuli/fixtures in this document wherever they differ.

### 1. Browser discrepancy: keyboard autorepeat, not wheel scrolling

The navigation observation in [#607 comment 7925936019](https://github.com/KodBena/LengYue/issues/607#issuecomment-7925936019) concerns **keyboard autorepeat**. The maintainer's X11 setting is `xset r rate 195 62` (195 ms initial delay and 62 repeats/second). The initial hypothesis is a difference in JavaScript execution substrates (for example V8 versus SpiderMonkey), including allocation/GC—not an expected browser-specific branch.

Therefore the navigation workload must be a deterministic keyboard-driven sequence with that repeat cadence represented explicitly. A human key hold and OS event scheduling are not benchmark inputs. A supplementary manual check under the actual X11 setting may be useful, but the comparable test must produce the same keydown/command sequence and timing in both browsers. Expansion is a separate workload. This correction supersedes the earlier wheel/scroll stimulus above.

The browser comparison belongs in [#734 — Discriminate Chrome/Firefox JavaScript and rendering costs on keyboard navigation and tree expansion](https://github.com/KodBena/LengYue/issues/734), and is explicitly held until #732 and #733 are complete.

### 2. Import path: shared importer, distinct effect timing

Source verification shows the Library UI and setup wizard do **not** have separate SGF parsers or separate backend-import implementations:

- Both reuse `filesToInputs` from `useLibraryImport.ts`.
- Both call the same `libraryService.importGames` transport.
- The wizard's distinct staging state is intentional: it must not write to the database until Finish; cancel/clear must discard the staged operation without a write.

The defect is shared whole-corpus retention, not divergent parser/import code. The Library path retains every `rawContent` string before upload. The wizard retains every string in its staged plan until Finish. The service additionally pre-constructs all 1,000-item chunk arrays and accumulates every per-file outcome before returning. Therefore the 1,000-file chunk cap does not bound the browser's full live object graph.

[ #732 — Bound memory for large SGF imports across Library and setup wizard](https://github.com/KodBena/LengYue/issues/732) owns the bounded-memory correction. It preserves the wizard's no-write-before-Finish contract and requires one shared typed producer/consumer path with count **and byte** limits. No separate SSOT-consolidation issue is justified by the current code.

The issue's verification is synthetic: 20,000 generated files / about 200 MB logical payload, lazily generated under a constrained Node heap, plus in-browser synthetic `File` inputs. The SPA fixture drives both Library import and wizard stage/Finish/cancel with a deterministic intercepted API stub. No GoGoD corpus, real backend writes, real account, human file selection, or random network latency is permitted. It must observe all corpus-scaled retained structures, not merely request size.

This also keeps the failure attribution disciplined: JavaScript heap measures are not RSS; browser-process memory and server-process memory are distinct. The synthetic browser test establishes the frontend's working-set behavior without risking another OOM.

### 3. Single-file SGF load: synthetic 9,000-node fixture and phase runner

[ #733 — Instrument and benchmark the complete single-file SGF load path](https://github.com/KodBena/LengYue/issues/733) owns the single-file loader investigation.

The runner takes a directory, recursively discovers `.sgf` files, sorts paths deterministically, fails on an invalid/empty fixture root, and processes files one at a time through the same parser and engine-loader phases used by the SPA. It reports graph shape as well as file bytes: parsed/engine node counts, mainline length, branch count/fan-out, depth, and move/setup node counts. It measures read, `@sabaki/sgf.parse`, transform, leading-setup normalization, full-tree hydration, then the browser-only board/layout/render/frame/hash stages separately.

Both fixture families are mandatory:

- Pure Node: deterministic generated SGF with roughly 3 × 10 × 300 = 9,000 variation nodes, a variation-stripped control preserving the mainline, and a small harness self-test fixture.
- In-browser: the equivalent synthetic graph through the actual SPA file-load path, with matching graph witnesses/checksum and no KataGo, real-user data, backend write, or human timing.

The earlier suggestion to use the actual FoxWQ file or another real corpus as the benchmark fixture is superseded. No third-party game file is required or to be committed. Measure `@sabaki/sgf.parse` independently; if that stage dominates, document the dependency as the current bottleneck rather than silently expanding this issue into a parser rewrite or a new lazy-SGF library. If hydration dominates, use its own allocation/profile evidence. If layout dominates, link to #670 rather than duplicating that work.

### 4. Browser fixture and profiling isolation

The existing Chrome harness launches Chromium and creates a fresh Playwright `BrowserContext`; that is the required path. Do not use its `--connect` mode for these fixtures because that can attach to an existing browser context and its local storage. The scenario must use a disposable test identity or API stub, and it must not mutate the maintainer's browser data.

The June automation survey established that Playwright can drive Firefox but its protocol does not expose Chromium's CDP `Tracing` domain or Gecko's native profiler. Mozilla now documents a Firefox MCP profiler start/stop path. #734 must first verify whether that can be used reliably with a fresh disposable Firefox profile. If not, it must provide a dev-only in-SPA run button in Firefox that runs the same deterministic workload and emits the same User Timing marks/checksums; the maintainer can then capture a native Firefox DevTools profile manually. Human interaction is permitted to start that deterministic test/profile, never to determine its measured stimulus cadence.

### 5. Tracker decomposition and sequencing

The three bounded work units under #607 are:

1. [#732 — Bound memory for large SGF imports across Library and setup wizard](https://github.com/KodBena/LengYue/issues/732).
2. [#733 — Instrument and benchmark the complete single-file SGF load path](https://github.com/KodBena/LengYue/issues/733).
3. [#734 — Discriminate Chrome/Firefox JavaScript and rendering costs on keyboard navigation and tree expansion](https://github.com/KodBena/LengYue/issues/734), **held until #732 and #733 are complete**.

#670 remains the separate tree-layout allocator benchmark, currently blocked by #607. This decomposition adds no fourth SSOT issue because the two import entry points already share the same parser/helper and transport.

These issues specify the work and synthetic witnesses; no timing, heap, RSS, or comparative browser measurements have yet been run. The code-level observations above remain static-inspection findings, not experimental attribution.


### Addendum: optional live browser observation (2026-12-25)

The benchmark harness must support optional live observation. A maintainer may connect to a visible Chromium process using the existing `--connect CDP_URL` facility and watch the benchmark page while it runs. This must not reuse the connected browser's default/user context.

The safe ownership sequence is:

1. Attach to the visible Chromium process over CDP.
2. Create a fresh, non-persistent Playwright BrowserContext with `browser.newContext()`.
3. Create and run the benchmark page only inside that new context.
4. Close only the benchmark context when the run finishes; never close the connected browser or touch pre-existing pages.

Playwright documents BrowserContexts as isolated browser sessions: a new context does not share cookies/cache with other contexts and non-persistent contexts do not write browsing data to disk. `connectOverCDP` exposes the existing default context, so the harness must deliberately avoid `browser.contexts()[0]` and create its own isolated context instead. See [Browser.newContext](https://playwright.dev/docs/api/class-browser) and [connectOverCDP](https://playwright.dev/docs/api/class-browsertype).

This corrects the earlier wording that excluded `--connect` outright. The prohibition is specifically against borrowing the user's existing default context—not against connecting to the visible browser process. Fresh headless/visible launch remains supported for unattended runs; attached live mode is optional and must have the same storage-isolation guarantee.


---

## Session — 2026-12-26: #734 implementation begins

- **Branch:** `feat/734-browser-js-rendering-discrimination`
- **Base:** `docs/607-performance` at `f9ab2e18387a1d9ff11378369685b40fbe7c911e` (the merged #737 tip; #735 already supplies the #733 completion).
- **Starting revision:** `f9ab2e18387a1d9ff11378369685b40fbe7c911e`.
- **Scope:** deterministic real-keyboard-dispatch navigation and repeated high-fan-out expansion/collapse in Chrome and Firefox, with graph/workload witnesses and phase attribution; keep #670's pure allocator work separate.
- **Dependency verification:** #732 is completed by merged PR #737; #733 is completed by merged PR #735. Their implementation and evidence are in the base branch.
- **Defect questions, before correction:**
  - **(a) Type/contract:** a browser automation session must own a freshly created non-persistent `BrowserContext`; obtaining a context from `browser.contexts()` cannot satisfy that contract. The session factory should expose only context creation and return a branded owner carrying the exact context plus its disposal operation.
  - **(b) Operational lapse:** CDP attachment was implemented as a tab-creation convenience without preserving the context-isolation invariant in the API or a regression gate. The user-context reuse shape was therefore left representable in two capture drivers.
- **Outward source survey:** `frontend/scripts/perf-capture.mjs` and `frontend/scripts/perf-heap.mjs` both select `browser.contexts()[0]` in CDP mode (confirmed instances). `frontend/scripts/sgf-load-browser.mjs` unconditionally creates its own context and is a disconfirming sibling for that particular failure shape. The survey is limited to the browser capture drivers identified by the current perf tooling; other Playwright use sites remain to be inspected before the class-wide survey can be called complete.
- **Initial state:** branch was created from the exact base SHA above. No source or documentation files have yet been changed on this branch. No tests, builds, or browser captures have been run.
- **Tooling constraint:** the current session has GitHub source/API access but no mounted repository checkout or available Firefox MCP profiler actions. Local execution and Gecko profiling are therefore not yet verified here; do not infer timings or cross-browser attribution from static source inspection.
- **Next steps:** implement a typed owned-context factory and strict regression test; update both CDP drivers to use it; inspect the remaining browser scenario path; add deterministic keyboard-repeat and expansion workloads using production dispatch/expansion contracts; document Firefox capture procedure and update this worklog with each verified checkpoint.


---

## Session — 2026-12-26: #734 implementation checkpoint

- **Branch:** `feat/734-browser-js-rendering-discrimination`
- **Base:** `docs/607-performance` at `f9ab2e18387a1d9ff11378369685b40fbe7c911e`.
- **Dependencies:** #732 completed by #737; #733 completed by #735.
- **Implemented:**
  - A branded `OwnedBenchmarkBrowserSession` whose only acquisition capability is `Browser.newContext`; it fixes viewport/scale and blocks service workers. CDP and heap capture drivers now close only the context they created; no driver selects `browser.contexts()[0]`.
  - A pure Node baseline over the shared variation-rich SGF using the production parser, `navigateNext`, `useTreeExpansion`, visibility filtering and layout.
  - A DEV-only keyboard workload dispatching one `ArrowDown` keydown plus deterministic repeats at 195 ms / 62 Hz through the production window keybinding listener. It records claimed events, actual intervals, dispatch durations, and actual cursor advancement.
  - A DEV-only tree workload repeatedly toggling the same rendered first-mainline-fork target. Every cycle measures dispatch, Vue flush, and two-frame completion, and checks DOM node/edge counts and rendered CSS-pixel geometry against an engine-derived, NodeId-independent layout witness.
  - A closed synthetic API identity for `local_user`, empty isolated workspace, deterministic bootstrap fixtures, local no-op persistence, and deterministic ephemeral `/positions/hash-batch` values. Unknown API routes, mutations, external HTTP requests, and non-app WebSockets are refused; valid and invalid attempts are recorded in an isolation sidecar.
  - A Playwright-launched Firefox harness using the same API policy and context owner, with manual DevTools Performance start/stop gates.
  - Updated `docs/PERFORMANCE.md`, `frontend/FILES.md`, and this worklog.
- **Defect questions:**
  - **(a) Type/contract:** benchmark execution can own only a newly constructed isolated `BrowserContext`; it cannot borrow a process's ambient context. API/bootstrap behavior is also a closed discriminated policy: only explicitly modelled requests receive stubbed responses.
  - **(b) Operational lapse:** CDP attachment and no-token bootstrap were allowed to inherit convenience defaults without an executable isolation invariant. A second unreviewed assumption was that a fresh context alone prevented backend identity creation; the API boundary is now explicitly stubbed and audited.
- **Outward survey:** two actual context-reuse instances were found and corrected (`perf-capture.mjs`, `perf-heap.mjs`); the existing SGF browser runner is retained as a correct control. The SPA tree path additionally revealed automatic visible-node hash batching, now locally stubbed. Other browser/network call sites outside the identified benchmark paths have not been exhaustively audited.
- **Verification state:** source and API contracts were statically inspected against the current production keybinding, navigation, tree layout, expansion, and hash-batch call sites. Unit tests and strict typecheck have been added to the relevant Vitest/Node configuration, but have **not** been executed in this session. No Chromium or Firefox profiles/captures have been run, so no performance attribution or comparative result is claimed.
- **Known validation boundary:** browser traces must be rejected when their API sidecar is invalid or their structural witnesses do not match the Node baseline. Cross-browser captures and real timings remain outstanding.


### #734 implementation addendum — in-SPA controls and browser ordering (2026-12-26)

- Added two dev-only controls to the existing `DebugMenu.vue` corner overlay: keyboard autorepeat and tree expand/collapse. The controls close the popover before workload setup, publish a stable status/test selector outside the popover, and call the same typed scenario registry used by the Chromium capture.
- Firefox capture now sets the scenario config through the typed `window.__issue734BenchmarkConfig` seam and clicks the actual in-SPA DEBUG control. The automation waits for the UI's completed/failed state; it no longer calls the registry directly.
- Documented an ABBA capture order (Chromium, Firefox, Firefox, Chromium) and the need to preserve browser Memory/GC evidence alongside Chrome's V8 CPU profile and existing heap capture path.
- The connected tool surface has no Firefox-native profiler start/stop action. The issue's maintainable fallback is implemented: a fresh Playwright Firefox process with manual Firefox DevTools Performance recording, the same in-SPA control, the same fixture, and the same closed API boundary.
- The API sidecar now persists on failed Chromium setup/scenario paths as an invalid record. CORS preflight is allowed only for explicitly stubbed method/path pairs.


### #734 implementation addendum — command completion and deployment boundary (2026-12-26)

- The browser keyboard pass now observes the actual reactive cursor mutation synchronously and emits `keyboard-navigation-processed` User Timing marks, with the last dispatched event index and dispatch-to-cursor-update latency. This makes the first synchronous navigation action and later rAF-coalesced actions distinguishable in the trace. The Node baseline records per-call `navigateNext` durations and the normalized root-to-cursor path; the browser records the same path as mainline indices (never generated NodeIds).
- The capture drivers resolve the API origin through Vite's development-mode `loadEnv`, so project `.env` values and the SPA agree. CORS preflight responses permit only explicitly stubbed method/path pairs and include the actual app origin.
- `docs/PERFORMANCE.md` explicitly records where production bundles may contain these diagnostics despite runtime guards: `main.ts` statically imports the DEV-gated registry, and `App.vue` statically imports the `DebugMenu.vue` component whose root DEV condition prevents rendering but does not guarantee bundle exclusion. The new scenario modules have no module-load benchmark side effects; API/session/Node/Firefox harnesses remain Node-only tools.
- Chromium commands retain the existing `--cpu-profile` trace category for V8 CPU attribution, in addition to GC, Vue User Timing, style/layout, paint and frame tracks.
