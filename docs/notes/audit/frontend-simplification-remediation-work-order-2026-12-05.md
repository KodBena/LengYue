# Frontend simplification remediation — work order

- **Date:** 2026-12-05
- **Authority / baseline:** repository main at commit 6e4499ba176ff3d8891d847a6d494ff3e7d62d6b
- **Scope:** frontend structural remediation arising from the simplification audit
- **Disposition:** execution mandate, partitioned into session-sized work units
- **Companion dispatch:** [static-tooling run instructions](../../dispatch/auditor-to-maintainer-frontend-static-tooling-2026-12-05.md)
- **Execution log:** [workstream log](../../../frontend/ephemera/frontend-simplification-remediation-worklog-2026-12-05.md)

## 1. Rationale — why these changes matter

The frontend should have one authoritative implementation for each repeated mechanism, types that express real contracts, explicit resource ownership, and components whose structure reflects their responsibilities. Those are not merely aesthetic preferences: duplication stores the same rule in several places, unowned effects make invalid lifetimes representable, and oversized mixed-responsibility files increase the chance that a change misses a relevant invariant.

The present implementation is evidence about what exists, not authority about what ought to exist. An observed difference is not automatically an intentional variation. The modal audit, for example, found differences in backdrop tint, header/footer spacing, Teleport use, and scroll ownership. Each is a candidate for consistency correction until there is a concrete interaction, accessibility, product, or technical reason to preserve it. The correct result may be one common policy, or a smaller closed set of justified variants; the existing distribution does not decide which.

This principle applies beyond modals. A work unit names the paid-for problems that motivated the audit, but it does not exhaust the defects or simplifications that an engineer may notice while reading the surrounding code. The mandate is not a permission slip to ignore adjacent defects.

## 2. Mandate — what must be delivered

Make the rationale above real in the frontend through the 21 session-sized work units below. Remove duplicated knowledge, consolidate recurring mechanisms, repair accidental inconsistency, make ownership and legal state transitions explicit in types, and decompose mixed-responsibility files along coherent boundaries.

This is not a line-count contest. Reduction is a consequence of a better structure. Preserve clarity and runtime behavior; do not compress decision logic, introduce untyped dictionaries, erase meaningful domain distinctions, or substitute one oversized utility for several smaller duplicated implementations.

The audit is reconnaissance, not a proof that every candidate has been found. The static-tooling dispatch and local runner provide a further source-and-test census. Interpret those results by risk, not by count: prioritize hidden duplicated behavioral rules and ownership/lifecycle mechanisms whose copies can silently diverge. Conspicuous orphan files and inert exports are normally a lower-priority housekeeping concern; resolve them when evidence is cheap and conclusive, but do not let dead-code cleanup displace behaviorally significant work. Static findings inform WU-21 and the relevant source work units; they do not block independently evidenced remediation.

This work order is governed in particular by:

- [Execution Integrity](../../adr/0013-execution-integrity.md): the mandate defines completion; disclosures do not authorize silent narrowing; verify the artifact, not the claim.
- [The Alpha and the Omega: Type-Driven Design](../../adr/0000-the-alpha-and-the-omega-type-driven-design.md): types and signatures are the contract, not decoration after control flow is written.
- [Compositional and Structural Hygiene](../../adr/0012-compositional-and-structural-hygiene.md): single-source-of-truth and derive-don't-duplicate are the default; each collaborator has one owner and a coherent responsibility.
- [File Size and Information Density](../../adr/0007-file-size-and-information-density.md): recover file budgets by extraction or suitable content contraction, never by code golf.
- [Performance Investigation Discipline](../../adr/0009-performance-investigation-discipline.md): structural changes to hot paths require reproducible before/after evidence.
- [Mechanization Discipline](../../adr/0011-mechanization-discipline.md): recurring defects should acquire a proportionate mechanism, measured before adoption.

## 3. Engineering latitude and in-passing corrections

The work units are session boundaries and execution aids, not an exhaustive allow-list of permissible improvements. An engineer should read enough adjacent code to understand the invariant being changed and should not preserve a defect merely because it was not named in the original audit.

This is the execution form of ADR-0000 and ADR-0013 together: the typed contract constrains what a correct correction can be, while execution integrity does not require the engineer to avert their eyes from an adjacent defect. The mandate defines the required outcome; it does not convert the listed audit findings into an exhaustive permission boundary. The in-passing route below preserves that distinction by requiring same-boundary proof, while the escalation route makes wider judgment visible to the maintainer.

When a defect or simplification opportunity is discovered outside the unit's literal scope:

1. **Resolve it in passing** when its cause and intended behavior are clear, the correction is local to the same responsibility or directly adjacent mechanism, the typed contract can be stated, and the engineer can add the appropriate regression witness and run the relevant verification in the same session. Record the finding, generalized defect class, type-level correction, operational lapse, and evidence in the workstream log. Keep the diff coherent and bisectable.
2. **Raise it to the maintainer** when it crosses ownership or sub-project boundaries, changes a public contract or user-visible policy whose intent is unclear, affects a hot path without adequate measurement, requires a wider migration, or cannot be verified within the session. The escalation must identify the exact source artifact, the observed behavior, why it conflicts with the rationale, the proposed typed contract/correction, the risk, and the proof still needed. Do not silently drop it, bury it as an unexplained TODO, or treat the original work-unit list as a reason not to act.

This latitude does not authorize unrelated cleanup or speculative redesign. The test is whether the work directly advances the rationale and can be verified at the same engineering boundary. A substantial adjacent correction may become its own work unit after maintainer review; it must still be surfaced now rather than lost.

This execution context lacks the resources needed to run the project under autoharn discipline; no ledger operation is claimed here.

## 4. Baseline observations

The reviewed source snapshot was main at the immutable SHA above. These counts are navigation aids, not acceptance thresholds; approximate effective-line counts depend on comment/blank-line removal and do not replace the source-level responsibility analysis.

- The same error-to-message conversion appears across multiple services, composables, components, and bootstrap paths.
- Two request-counter signal modules implement the same module-scoped counter/read-only-ref mechanism: useMintDialogSignal.ts and board/usePassSignal.ts.
- Four promise-returning modals independently own pending resolver state: ConfirmCloseBoardModal.vue, ConfirmLoadModal.vue, ResetAllKeybindingsModal.vue, and HyperparamPromptModal.vue. The lifecycle implementations are not fully symmetric; ConfirmLoadModal does not clear its resolver after settlement.
- Modal backdrop/content/header/body/footer structures recur across the modal directory. Backdrop tint, spacing, Teleport use, and scroll ownership differ. Treat those differences as candidate UI inconsistencies to investigate and correct; retain typed variation only when a concrete product, interaction, accessibility, or technical contract justifies it.
- ResizeObserver setup appears at approximately 18 sites across 17 files. Some call sites genuinely differ: one shares an observer across elements; one adds window/font/rAF/polling behavior; the ECharts forest path has per-tree observation.
- ECharts instance ownership is implemented in BaseChart.vue, HeatmapChart.vue, DistributionChart.vue, and useEChartsForestRender.ts.
- BaseChart.vue repeatedly decodes more than one point representation in multiple operations.
- App.vue contains substantial LYT interpretation/layout work as well as engine/session/modal coordination, workspace/bootstrap recovery, and board navigation/input wiring.
- BaseChart.vue, DistributionChart.vue, HeatmapChart.vue, and MintCardModal.vue exceed the frontend SFC size/section guidance and contain logic that warrants responsibility-level extraction.
- EngineMatch and editor surfaces contain repeated field/control structures suitable for typed data-driven rendering where their contracts genuinely coincide.
- useResizablePanel.ts is physically large but its estimated effective script is within the allowance for one coherent state machine. It needs a cohesion review, not an automatic split.
- CSS has many one-declaration-per-line rules despite the established CSS density convention. This is a formatting-contraction candidate only; it is not a semantic or runtime optimization.
- The static census found 659 exact clone pairs (8,422 duplicated lines; 4.83% of scanned lines) and 887 identifier-normalized pairs (11,513 lines; 6.61%). These are reconnaissance measures, not targets or a count of defects. The report includes many same-file and test-fixture clones; source-level semantic review is still required.
- The strongest cross-file CSS clone families include the modal shell and editor surfaces. The TypeScript report points to repeated `onPin` behavior in `PboPopover.vue` / `QeuboBookmarks.vue` and engine-model mode derivation across the model-select and modal components. The same census also exposes duplicated board-coordinate projection in `BoardHeatmapOverlay.vue` / `BoardVariationsOverlay.vue`, despite the existing `boardGeometry()` source of truth. These three behavioral candidates are expanded in WU-21. A separate requestAnimationFrame batching similarity in `analysis-ledger.ts` / `stability-trajectory-store.ts` remains a candidate mechanism; preserve domain-specific contracts when deciding whether it has one owner.
- The two batching implementations are similar, but not interchangeable by text alone: the analysis ledger has synchronous first-packet and purge behavior plus change-set notifications; the trajectory store does not. Any shared scheduler must leave those semantics with their existing owners.
- `filters.ts` has only one recorded path commit, the repository's initial commit `e5c857bc1402d9de987980fc7598a4131dab8150` (2026-04-26), and no later path history. Its `AnalysisPredicate`, `isBlack`, `isWhite`, `highVisits`, and `and` declarations have no apparent consumers in the inspected source. This is a strong abandoned-scaffold candidate, subject to a final work-branch `git log --follow` / reference search and build check before deletion.
- `contract.ts` is a probable obsolete frontend interface, not a protocol or wire-schema authority. The upstream [KataGo Analysis Engine protocol document](https://github.com/lightvector/KataGo/blob/master/docs/Analysis_Engine.md), frontend wire types in `types.ts`, and frontend `KataGoClient` API are distinct layers; this file is none of the first two and is not an enforced port for the third. It declares an unused `IKataGoClient` interface, its `connect()` signature differs from `KataGoClient.connect(url, callbacks)`, and its `subscribe<Q extends KataGoQuery>` constraint is wider than the implementation's routed-query/action constraint. GitHub code search found no consumers outside the file and its historical worklog. The owner clarification for this work order is that the file is not the actual protocol; WU-21 therefore expects deletion after a final source-branch `git log --follow` and exact reference/entrypoint check confirms no importer, implementation, generated consumer, or external public contract. Do not repair a dead parallel interface merely to justify retaining it.
- Knip's `@codemirror/view` finding is a package-boundary issue rather than dead code: `CardSetEditor.vue` and `PaletteEditor.vue` import it directly, but it is absent from the root `package.json` dependency declarations and lockfile root dependency set. Resolve the direct dependency declaration in the editor work, with package-lock and build evidence.
- Preserve compile-time type-test modules under `src/`, manually invoked scripts, and generated files when their compile-time or script consumers are established. Knip's reachability model is not a substitute for checking `tsconfig` inclusion, package scripts, generation commands, or `FILES.md`.
- Other candidates such as `useActivePath.ts` and `lyt-capability-registry.ts` require their own source/history/ownership disposition. In particular, a data-only registry may be an intentional typed model awaiting realization; do not equate inertness with uselessness.

## 5. Execution protocol — applies to every work unit

### Branch and pull-request identity

Every branch that implements or closes out a numbered work unit MUST contain that unit's exact identifier, `WU-NN`, in the branch name. Use this canonical shape (with a prefix that accurately describes the change):

`refactor/frontend-WU-01-error-message-boundary`

For example, the implementation branch for WU-03 would be `refactor/frontend-WU-03-promise-modal-lifecycle`; a bug-fix unit may use `fix/frontend-WU-NN-<short-slug>`. Preserve the uppercase `WU-NN` token exactly so the unit is searchable from the branch name. Keep one work unit per source branch and PR unless the dependency table or maintainer explicitly authorizes otherwise. The existing documentation/commissioning branch is not a WU implementation branch and is not subject to this naming rule.

Each unit is one focused session, one independently reviewable change, and a bounded commit. A session must not silently absorb the next unit because a neighboring concern is visible.

Before authoring a fix for a defect, answer both questions in order and record the answers in the workstream log:

1. **Type question:** What type or typing discipline would have made this defect class unrepresentable? Name the generalized class, not merely the observed instance.
2. **Operational question:** What operational lapse let this class remain authorable or undetected?

Then define the contract before implementation. Identify the owner, inputs, outputs, state transitions, lifetime, failure modes, and any domain-specific variation. The implementation follows from those types.

For each session:

1. Start from the latest intended main or the explicit predecessor branch/commit named by the dependency table. Verify the starting SHA; do not rewrite history or disturb unrelated branches.
2. Read the current full contents of every touched source file, the relevant test guidance, and all applicable ADRs/dispatches. The audit's old line positions are only search coordinates.
3. Establish the current behavior and targeted-test baseline before changing it. Do not rerun an already-known expensive test without a reason; record why each selected verification is sufficient.
4. Implement only the unit's concern. A new source file requires a same-change entry in frontend/FILES.md, with its purpose and domain-coupling band.
5. Add or adapt behavior tests at the right tier. Read frontend/tests/CLAUDE.md in full before authoring tests.
6. Run strict typecheck, lint, production build, and the targeted tests for the changed contract. Run the full configured suite at the appropriate integration milestones and before final closure; never infer a green suite from partial output or a command exit alone.
7. For hot-path units, follow the performance evidence requirements in §5. Preserve raw capture and exact source SHA.
8. Inspect the final diff and test output. Update the workstream log before ending the session. Commit a bisectable unit; do not combine unrelated units.
9. Every discovered defect is either fixed in-scope/in-passing or raised to the maintainer under §3 with an inspectable artifact and a proposed disposition. A statement that a defect is “known” is not a disposition. If an actual external bound requires changing the mandate, surface the completed work, exact remainder, and proposed change to the ratifier before narrowing.

A unit is complete only when its typed contract, implementation, behavior witnesses, documentation obligations, and residual-defect accounting agree. An unchanged implementation can be an accepted result only when the session demonstrates that the suspected defect is absent and records the evidence.

## 6. Work units

The sequence below is the intended execution order. Independent units may be scheduled separately, but dependencies are real: do not begin a dependent unit against an API that has not landed.

Each work unit has a completion checkbox immediately below its heading. An unchecked `[ ]` means **not done**; `[x]` means **done**. Leave it unchecked while work is in progress, while its PR is open, or while any proof/disposition remains outstanding. Mark it `[x]` only when the unit satisfies §5's exit criteria and its implementation (or evidence-backed absence/disposition) is merged and recorded in the workstream log. Do not mark a unit complete merely because code has been written or tests pass locally.

### WU-01 — One error-to-message boundary

- [x] WU-01 complete

**Scope:** repeated conversions using the expression error instanceof Error ? error.message : String(error) across the frontend.

**Design contract:** define one pure boundary whose input is unknown and whose output is a message string. Its implementation and tests must specify the semantics for Error, non-Error values, null, undefined, and values with unusual string conversion behavior. Preserve call-site behavior unless the session proves it incorrect and records the correction.

**Do:** consolidate the equivalent conversion sites onto that function. Keep translation, logging, pushSystemError, retry policy, and service-specific context at their current owners. Do not build an “error handling framework” around a formatting primitive.

**Witness:** unit tests for the conversion contract; search evidence that equivalent hand-written conversions have been removed; strict typecheck, lint, build, and affected tests.

**Dependencies:** none.

### WU-02 — One request-counter signal factory

- [x] WU-02 complete

**Scope:** useMintDialogSignal.ts and board/usePassSignal.ts.

**Design contract:** one factory creates an independent counter signal instance with a read-only observable value and a named increment operation. The factory must not introduce shared state between its instances. Keep each module's current public signal identity and exported operation names unless a typed API migration is explicitly proven safe.

**Do:** derive both module-level signals from the same implementation. Keep boolean open/close state such as useSetupWizardSignal distinct; it is not the same state machine merely because it is also a module-level signal.

**Witness:** tests prove two factory instances do not share a counter, consumers cannot write through the exposed read interface, and both existing modules preserve behavior. Search evidence shows one counter implementation.

**Dependencies:** none.

### WU-03 — Promise-modal lifecycle as a typed state machine

- [x] WU-03 complete

**Scope:** ConfirmCloseBoardModal.vue, ConfirmLoadModal.vue, ResetAllKeybindingsModal.vue, and HyperparamPromptModal.vue. Also review the active-request slot in `useAppDialogs.ts`, whose own module comment says a second request overwrites a pending one. Treat it as the same lifecycle defect class, but do not force it into the modal composable if its application-level API requires a distinct contract.

**Design contract:** represent the modal's pending/closed lifecycle as a discriminated union or an equivalently closed type. The public operation accepts the modal's typed input and returns a promise of its typed result. Settlement must be single-shot, clear the resolver, and make the post-settlement state explicit. Re-entrant open() while a prior request is pending must have a declared policy; it must not overwrite an unresolved resolver or orphan a promise.

**Do:** create a shared composable/state owner for the four modal promise lifecycles, then migrate those consumers. Give `useAppDialogs.ts` an explicit non-overwrite policy as well; share the same implementation only if its typed request/result contract genuinely matches. Keep each modal's domain-specific input, result, validation, and presentation local. Resolve/cancel/close semantics must be explicit per modal.

**Witness:** state-transition tests cover open, resolve, cancel, repeated settlement, close, and re-entrant open. Each modal's public behavior is covered, including the resolver-clear case found in ConfirmLoadModal. The `useAppDialogs` tests must also cover a second confirm/prompt request arriving before the active request settles and prove that the declared arbitration policy never silently orphans either promise.

**Dependencies:** none.

### WU-04 — Shared modal shell with typed presentation variation

- [x] WU-04 complete

**Scope:** the actual modal SFCs under frontend/src/components/modals/, excluding non-modal controls; account for the distinct setup wizard separately.

**Design contract:** define one authoritative modal policy and shell structure: backdrop, dialog surface, header/body/footer regions, close affordance, accessibility, keyboard behavior, and scroll ownership. First decide which current differences are defects and standardize them. Preserve a variant only when a concrete product, interaction, accessibility, or technical requirement justifies it; encode that closed set in types. Teleport and scroll ownership are design questions to resolve, not automatic exceptions because the current files differ.

**Do:** audit all actual modals and the setup wizard against the chosen policy. Consolidate structure and styles, fix accidental differences in passing, and make any justified remaining variants explicit. Decide whether Teleport and scroll locking/ownership should be standardized as part of the shell. Keep domain content local; do not retain an inconsistent policy merely to avoid touching an existing consumer.

**Witness:** a policy table covering every modal consumer and every retained variant, with a reason for each non-default choice. Component-level or integration tests cover the standardized backdrop, spacing, header/body/footer, keyboard/close behavior, Teleport/scroll contract, and modal-specific exceptions. Compare all consumers before removing their old shell code.

**Dependencies:** WU-03 is the preferred predecessor for modal consumers; the shell's contract may be developed independently, but do not conflate the two abstractions.

### WU-05 — Shared ResizeObserver ownership primitive

- [x] WU-05 complete

**Scope:** ResizeObserver sites across composables, components, chart rendering, and LYT assertions.

**Design contract:** one owner controls observer construction and disposal. Its typed API must express whether it owns one target or several, target registration/removal, callback delivery, and idempotent disposal. Scope-bound cleanup must be explicit. Unsupported environments must be represented or refused deliberately; do not silently pretend that observation occurred.

**Do:** migrate only the common resource-lifecycle mechanism. Callers retain geometry calculation, scheduling, window/font events, polling, and domain-specific callback semantics. Preserve the multi-target observer in useLytFitAssertion, the additional settling behavior in useElementWidth, and the per-tree ownership in the ECharts forest renderer. Do not add synchronous layout reads to hot paths.

**Witness:** tests cover target add/remove, multiple targets, one observer's disposal, repeated disposal, scope unmount, unsupported capability, and callback delivery. Inventory before/after observer cardinality and prove no target loses or gains observation unintentionally.

**Dependencies:** none.

### WU-06 — Shared ECharts instance lifecycle

- [x] WU-06 complete

**Scope:** BaseChart.vue, HeatmapChart.vue, DistributionChart.vue, and useEChartsForestRender.ts.

**Design contract:** one typed collaborator owns the ECharts instance's acquisition and release, and the chart-resize subscription that belongs to that instance. It must expose a valid instance only in the initialized state and must make disposal idempotent. Renderer choice, chart option semantics, retry policy, data updates, zoom/marker state, and forest-specific scheduling remain explicit caller concerns.

**Do:** factor only the common resource ownership and lifecycle. Do not turn BaseChart.vue into a generic “chart utility” or erase distinct chart behavior. Reuse WU-05's observer owner where the lifecycle and cardinality match.

**Witness:** tests cover init/dispose, failed or unavailable host capability, resize subscription and release, remount, and repeated cleanup. Verify all four consumers release their own instances. Capture before/after performance evidence where the render or resize path is affected.

**Dependencies:** WU-05.

### WU-07 — Canonical typed chart-point boundary

- [x] WU-07 complete

**Scope:** repeated point-shape decoding in BaseChart.vue, including visible-Y bounds, display-series construction, and marker update paths.

**Design contract:** express the actual accepted ECharts point forms as a closed input union, normalize once into a canonical point representation, and make downstream chart algorithms consume that canonical type. Any-based shape probing must not remain as a second path. If external data is genuinely unknown, validate it at the boundary and return a typed result or a loud failure; do not broaden internal types to unknown merely to defer validation.

**Do:** identify every point producer and consumer before choosing the union. Preserve metadata that affects rendering, markers, tooltips, or series semantics.

**Witness:** table-driven tests cover every accepted point form and relevant malformed input. The three or more consumers use the canonical representation, with no duplicated tuple/object extraction logic.

**Dependencies:** none; WU-08 consumes this contract.

### WU-08 — BaseChart responsibility decomposition

- [x] WU-08 complete

**Scope:** BaseChart.vue.

**Design contract:** map each behavior to its owner before moving code: instance lifecycle, option/data projection, zoom/navigation, marker handling, and event/interaction surfaces are candidates, not predetermined modules. Each extracted collaborator must own one coherent concept and declare a typed input/output contract. The SFC becomes render/wiring, not a second logic layer.

**Do:** use WU-06 for instance lifecycle and WU-07 for point normalization. Extract by responsibility and preserve the existing public props/emits/slots. Keep render-locality and data-density constraints intact; no reactive high-frequency value should be pulled into a composition node merely to simplify wiring.

**Witness:** contract tests for extracted pure/composable units, unchanged component API tests, visual/interaction regression tests for chart navigation and markers, and before/after profiles for affected hot paths. The SFC's sections return within the file guidance without logic compression.

**Dependencies:** WU-06 and WU-07.

### WU-09 — DistributionChart decomposition

- [x] WU-09 complete

**Scope:** DistributionChart.vue.

**Design contract:** separate any genuinely independent data transformation/option construction from Vue rendering and ECharts lifecycle. Inputs and outputs are typed; chart-specific visual semantics stay with the Distribution chart domain. Reuse shared ECharts ownership from WU-06, not its chart option policy.

**Do:** make the script a renderer/wiring layer and keep the chart's public contract stable. Split only along real ownership boundaries discovered by reading the full file.

**Witness:** pure tests for data projection, component tests for the chart contract, production build, and an SFC section-size review. Record any intentionally retained script logic and why it belongs to this component.

**Performance disposition (maintainer decision, 2026-12-06):** paired before/after performance capture is explicitly backlogged and is not a WU-09 merge or completion gate. The retained `distribution-nav-range` fixture was observed to play out the moves while the engine query was active, then terminate without analysis visibly rendered or apparently received on the target board; the intended Distributions panel was not reliably activated. The fixture is therefore not a valid chart-path/performance witness. See §7 and the execution worklog for the observed symptoms, uncertainty, retained artifacts, and required investigation.

**Dependencies:** WU-06.

### WU-10 — HeatmapChart decomposition

- [x] WU-10 complete

**Scope:** HeatmapChart.vue.

**Design contract:** the heatmap's data-to-pixel transformation and drawing mechanism must have typed inputs, explicit geometry ownership, and no render-path subscription to high-frequency values. The component owns the canvas surface and wires drawing; the rendering unit owns the deterministic mapping/draw steps.

**Do:** preserve the existing canvas approach. Reuse WU-05/WU-06 where contracts match; keep cached geometry and resize-time reads separate from hot-path draws. Do not replace canvas with per-cell DOM/SVG nodes.

**Witness:** deterministic tests for coordinate mapping and drawing inputs, component-level lifecycle/resize tests, render-count or profile evidence for the affected path, and a no-synchronous-layout-read check on the hot path.

**Dependencies:** WU-05 and WU-06 where the common lifecycle is used.

### WU-11 — LYT program model and pure interpretation

- [x] WU-11 complete

**Scope:** the LYT program interpretation region currently embedded in App.vue (approximately the former lines 460–1254 at the baseline SHA; re-identify against the live file).

**Design contract:** the Python research pipeline remains the sole .lyt concrete-syntax parser, AST loader, and language well-formedness authority. The SPA receives its emitted, structurally typed LytProgram candidate, validates frontend realization invariants into an opaque ValidatedLytProgram, then interprets that value into a typed LytProgramIntent/AppLytProgramIntent. Downstream App wiring accepts only the validated/interpreted stages; the pure boundary returns structured failures rather than silently defaulting.

**Do:** separate pure interpretation/validation from Vue state and DOM effects. The session must discover the actual stages from the full source; names and file split are not prescribed in advance. Keep Go/domain-bound concerns in their proper band and record the intended band for new modules.

**Witness:** pure unit tests for valid programs, invalid forms, boundary values, and exhaustive interpretation branches. App-level call sites consume only the validated output type. Every new source file is entered in frontend/FILES.md.

**Dependencies:** none; WU-12 consumes the resulting contract.

### WU-12 — LYT layout execution and effect ownership

- [x] WU-12 complete

**Scope:** the layout mutation/application portion of the LYT code in App.vue, after WU-11's pure contract exists.

**Design contract:** the executor accepts a validated layout intent and explicitly typed collaborators for store mutation, DOM/layout measurement, scheduling, and cleanup. Separate calculated layout state from applied layout state. Any observer, frame callback, listener, or pending async operation has an explicit owner and disposal/cancellation capability.

**Do:** extract the effectful orchestration from the component. Preserve ordering, frame scheduling, measurement timing, and failure surfacing. Keep the pure interpreter from reaching into the store or DOM.

**Witness:** state-transition/integration tests cover layout application, replacement, cancellation, unmount, and invalidation of pending work. The maintained observer owner is reused, and no observer, callback, or async operation outlives its declared owner. The before/after profile was not captured: the maintainer reviewed the live SPA and reported no perceptible performance regression, explicitly accepting that qualitative review as sufficient for this unit. No quantitative performance improvement or latency non-regression is claimed.

**Dependencies:** WU-11; WU-05 if the executor owns resize observation.

### WU-13 — App engine/session/modal coordination

- [x] WU-13 complete

**Scope:** engine, session, and modal orchestration currently concentrated in the early/middle script region of App.vue (approximately the former lines 287–459 at the baseline SHA).

**Design contract:** the component composes typed collaborators; it does not own several unrelated state machines. Define the coordinating inputs/outputs and legal transitions for engine/session/modal interactions before extracting. Resource handles must have explicit owners and teardown.

**Do:** move the state machine(s) to composables or coordinators according to their real ownership. Do not create a single AppController god-object that merely relocates the whole script.

**Witness:** transition tests for the extracted coordinator, integration tests at the service boundary, unchanged app-level behavior, and verified cleanup of every owned effect. Record the responsibility map in the worklog.

**Dependencies:** independent of WU-11/12 except for any directly shared state those sessions identify.

### WU-14 — App bootstrap and workspace recovery

- [x] WU-14 complete

**Scope:** bootstrap/workspace recovery/load paths in App.vue (approximately the former lines 1256–1309 at the baseline SHA), plus the existing bootstrap owner.

**Design contract:** bootstrap phases, recovery outcomes, and owned service connections must be represented explicitly. The current service connection/disposal pattern is the precedent: a started subsystem returns a capability representing its lifetime; ownership is held by the bootstrap owner and released on teardown.

**Do:** move recovery/load orchestration out of the component. Keep the ACL as the only backend wire-shape translation boundary. Make retries, partial recovery, and failure states explicit rather than hiding them in generic catch/fallback code.

**Witness:** tests cover successful startup, recovery, failed load, cancellation/unmount, and disposal. Search for unowned timers/watchers/listeners/async work created by the extracted path.

**Dependencies:** none; coordinate with WU-13 if both touch the same orchestration boundary.

### WU-15 — App board input, navigation, and right-panel wiring

- [x] WU-15 complete

**Scope:** board input/navigation/right-panel surfaces in App.vue (approximately the former lines 1310–1445 at the baseline SHA).

**Design contract:** commands are typed values or typed functions with one owner; navigation state is not duplicated between App and its display leaves. Keep high-frequency reactive reads in the leaf whose job is to display them. App composes board surfaces and forwards explicit commands/accessors.

**Do:** extract command/navigation logic from the root component. Preserve keyboard, pointer, panel, and board interaction semantics; do not introduce a generic event bus where named collaborators suffice.

**Witness:** focused interaction tests for the command and navigation contracts, unchanged leaf props/emits, and render-locality evidence for any changed reactive subscriptions.

**Dependencies:** none; coordinate with WU-13/14 to avoid conflicting App.vue edits.

### WU-16 — MintCardModal decomposition

- [x] WU-16 complete

**Scope:** MintCardModal.vue.

**Design contract:** the component owns presentation; the extracted composable/pure collaborators own card-creation state and transformations. Form state must be typed, with the legal combinations of fields/actions represented explicitly. Repeated controls should use typed descriptors only where the controls share the same contract.

**Do:** use the shared modal shell and promise lifecycle from WU-03/04 where appropriate. Separate independent card-creation logic from the SFC without moving domain rules into a generic UI utility.

**Witness:** form-state unit tests, component behavior tests for submit/cancel/validation, and stable modal/keyboard behavior. The template and script each meet the SFC guidance without compression.

**Dependencies:** WU-03 and WU-04.

### WU-17 — EngineMatch player-field rendering

- [ ] WU-17 complete

**Scope:** repeated black/white player override controls in the EngineMatch surface.

**Design contract:** define the player-side vocabulary as a closed type and the field descriptor as a typed mapping from each legal field key to its value/editor behavior. Reuse the existing MatchPlayerOverridesConfig contract as the source, not a string-keyed Record<string, unknown>.

**Do:** replace equivalent repeated field blocks with one renderer/loop over the typed descriptors. Preserve differences in validation, labels, and per-side behavior as explicit typed data.

**Witness:** tests cover both sides and each field's read/write/validation behavior; typecheck proves descriptor keys and values remain aligned with the domain config.

**Dependencies:** none.

### WU-18 — PaletteEditor field/control descriptors

- [ ] WU-18 complete

**Scope:** repeated field/control structures in PaletteEditor and its related editor surface.

**Design contract:** derive a descriptor type from the actual editor value model. A descriptor must carry the correct value type and control contract for its field; no Record<string, unknown>, broad casts, or index-signature escape hatch.

**Do:** unify only structures that are truly the same mechanism. If different editors have different value or update semantics, represent those differences with a discriminated union and exhaustive renderer rather than flattening them into a weak generic object.

**Witness:** tests prove each field maps to the correct editor, value type, update path, and validation; no parallel hand-coded field metadata remains for the consolidated structure. Also close the direct-dependency gap for `@codemirror/view` if the direct SFC imports remain: declare it at the package root and verify the lockfile and production build.

**Dependencies:** none.

### WU-19 — useResizablePanel state-machine and information-density review

- [ ] WU-19 complete

**Scope:** useResizablePanel.ts.

**Design contract:** determine whether the module is one coherent state machine with one lifecycle owner or several independent responsibilities. Its approximate effective size is within the allowance for a coherent state machine, so line count alone does not require splitting.

**Do:** if it is one machine, retain that cohesive owner and improve its types/contracts where the review finds genuine ambiguity. If distinct lifecycles or policies are present, separate them by explicit typed interfaces. Do not split for the sake of splitting, and do not leave a proven duplicated mechanism unshared.

**Witness:** a written state/ownership diagram in the worklog, tests for the legal transitions and boundary conditions, and an explicit keep/split disposition tied to source evidence.

**Dependencies:** none.

### WU-20 — CSS density contraction

- [ ] WU-20 complete

**Scope:** duplicated one-declaration-per-line CSS formatting across the frontend SFC style blocks.

**Design contract:** this is a formatting-only transformation. CSS declaration order, selector structure, custom properties, cascade, specificity, comments, and at-rule nesting must remain semantically identical.

**Do:** use a PostCSS-based AST-preserving transformation or a carefully bounded formatter. Respect the repository's CSS density convention: short single-property rules can be one line; short multi-property rules can be compacted; long rules remain logically grouped across lines. Do not compress TypeScript logic or HTML templates as a proxy for this unit.

**Witness:** compare parsed CSS ASTs before and after (excluding source-location/formatting metadata only), run production build and relevant style/computed-style tests, and inspect the resulting diff for declaration reordering or dropped comments. Report actual line delta, not an estimated saving.

**Dependencies:** after the component/template restructuring units that touch the same styles.

### WU-21 — Static-finding adjudication and lower-priority dead-code cleanup

- [ ] WU-21 complete

**Scope:** findings from the preserved static-tooling reports, especially apparent unused files/exports, inert registries, package-boundary findings, and repeated source mechanisms that do not already belong to WU-01–WU-20.

**Priority rule:** do not turn this unit into a bulk deletion campaign. Hidden duplicated rules and ownership/lifecycle defects deserve attention before conspicuous dead code: duplicated behavior can diverge silently and is harder to discover than an orphan file. Resolve an obvious dead-code candidate when the historical and reference evidence is decisive and the removal is cheap to verify; otherwise record it without allowing it to displace substantive remediation.

**Design contract:** reachability is a typed graph question with explicit entrypoints. Account for runtime imports, Vue registrations, dynamic imports/globs, route/component registration, package scripts, TypeScript project inclusion, tests, generated code, and public exports. A reported unused symbol is a candidate, not proof. A retained artifact must have an explicit role, owner, and source of truth; an inert capability registry must not be presumed useless merely because it has no runtime reader.

**Known dispositions and required adjudication:**

**Behavioral-duplication candidates from the preserved census — adjudicate these before low-priority dead-code cleanup.** These are evidence-backed leads, not automatic permission to extract a helper. For each, read the current full call sites and their owners, apply the two defect-reflex questions in §5 before authoring a correction, and either consolidate under a typed contract with a behavioral witness or record why the apparent duplication is intentional.

1. **The qEUBO “pin current” workflow — `PboPopover.vue` and `QeuboBookmarks.vue`.** The preserved jscpd report identifies the same 11-line asynchronous workflow in `PboPopover.vue::onPin` and `QeuboBookmarks.vue::onNewFromCurrent`: request the same localized bookmark-name prompt; treat `null` as cancellation; call `q.pinCurrent(name)`; report success using `name.trim()`; and convert a thrown value to an error message. The two components have different presentation responsibilities, but this operation is the same qEUBO bookmark command. The domain mutation already has one home in `useQeubo.ts::pinCurrent`; the duplicated knowledge is the UI orchestration around it, not the underlying bookmark persistence operation.

   - **Type question:** what qEUBO-specific command/result contract gives the prompt-cancelled and pin-requested outcomes one owner, while keeping the input name and the domain's validation semantics explicit? A typed qEUBO action/composable may be appropriate; do not introduce a generic callback bag or make a utility that merely relocates the same duplicated logic.
   - **Operational question:** why was the same prompt → domain mutation → notification workflow authored in two view components instead of being routed through one qEUBO action owner? Inspect the history and existing composable responsibilities before concluding.
   - **Preserve exactly:** cancellation performs no mutation and emits no success/error message; the original prompt result is passed to `pinCurrent` (which owns trimming/validation); the success message continues to display the trimmed name; thrown failures retain the existing `Error.message` / `String(error)` fallback and localized message.
   - **Witness:** exercise cancellation, successful pin, and thrown failure through both surfaces; prove that both surfaces delegate to the same owner and retain the behaviors above. Do not merge this with rename/delete flows, whose prompt/result contracts differ.

2. **Engine-model mode interpretation — `EngineModelSelect.vue`, `EngineMatchModal.vue`, and `PlayEngineModal.vue`.** These three components independently derive SELECTOR mode from `store.engine.info.capabilities !== null && 'selector' in capabilities` and read `availableModels`. The two modals additionally duplicate the LEAF-mode label fallback `internalName ?? availableModels[0]?.label ?? '—'`. `EngineModelSelect.vue` also owns component-specific concerns—selected-model binding and the full probe-payload tooltip—which must not be swept into a shared abstraction merely because they sit beside the repeated derivation.

   - **Existing owner to inspect:** `useEngineModelSelection.ts` already owns the SELECTOR model-cycle and last-active-swap actions. It does **not** currently own this view-state projection. Review whether that is the coherent home for a typed read model, or whether the projection belongs in a pure engine-info derivation used by that composable and the UI. Do not create a parallel composable without first resolving this ownership question.
   - **Related policy sites:** `keybindings-catalog.ts::engineSelectorMode` and the connection/probe logic in `analysis-service.ts` also inspect selector capability, but add their own context (connected-state gating or probe-time routing). Include them in the reference review; do not erase those context-specific preconditions or force wire-probe logic into a UI helper.
   - **Type question:** consider a closed engine-model presentation union, e.g. a selector case carrying the typed model list/selected label and a single-engine case carrying its resolved display label. Derive it from `EngineInfo` / `EngineModelEntry`; do not duplicate a boolean mode flag beside data that can itself identify the mode. Keep capability detection's current semantics—property presence is the test, not truthiness—and keep selected-model mutation in its named owner.
   - **Operational question:** why did the UI re-interpret one `EngineInfo` value independently across three components after a model-selection action owner already existed? Check history and the current type/ownership boundaries rather than assuming that the action composable should automatically absorb every consumer.
   - **Witness:** cover absent capabilities, an explicitly empty capability advertisement, and a `selector` property; verify the single-engine label precedence (`internalName`, first model label, then em dash), model-list updates, and selected-model behavior. Prove all three UI consumers agree while the toolbar's tooltip and each modal's separate match/play policy remain local.

3. **Board overlay coordinate geometry — `BoardHeatmapOverlay.vue` and `BoardVariationsOverlay.vue`.** Both SFCs reproduce the same `pad` and `cell` arithmetic and bottom-origin-point to SVG-coordinate mapping. The existing `frontend/src/engine/board-geometry.ts::boardGeometry` already owns `pad`, `cell`, `stoneR`, and `toSVG(Point)`; it is consumed by `MiniBoardSvg.vue`, `MiniBoardCanvas.vue`, `board-renderer.ts`, and stencil-cover geometry. The overlays are therefore bypassing an existing geometry source of truth, not revealing a need for a new geometry abstraction.

   - **Type question:** the shared projection should accept the game's bottom-origin `Point` and a board-size value whose valid domain is established at its boundary. `Point` already names the coordinate convention, but `boardGeometry(size: number)` currently accepts a raw number and computes a denominator involving `size - 1`; inspect whether the producer contracts already guarantee a legal size or whether a validated/nominal board-size type is needed so an invalid size cannot produce non-finite geometry.
   - **Operational question:** why did these overlays implement local geometry after `boardGeometry` had become the shared renderer primitive? Inspect provenance and whether the existing shared module's intended consumer set or API documentation made the ownership boundary unclear.
   - **Preserve exactly:** inner-board coordinates remain bottom-origin; the SVG `LABEL_BAND` translation remains at the template boundary; heatmap shape/scale behavior remains local; variation ring/letter radii and rendering policy remain local. Share coordinate projection, not overlay styling or marker semantics.
   - **Witness:** compare both overlays' projected coordinates with `boardGeometry(size).toSVG(point)` over representative legal board sizes and edge/centre points; verify heatmap disc/square extents and variation stone/ring/letter sizing; retain a regression for the label-band offset. Invalid board sizes must be rejected at the correct boundary or proven unrepresentable, not silently mapped to `NaN`/infinite coordinates.

- **`filters.ts` — probable abandoned scaffold; deletion is the expected disposition if re-confirmed.** Its only recorded path commit is the repository's initial commit `e5c857bc1402d9de987980fc7598a4131dab8150` on 2026-04-26; no later path commit was found. Its exported predicate vocabulary has no apparent consumers in the inspected source, and no `FILES.md` entry was found. On the work-bearing branch, repeat `git log --follow` and an exact reference search for the file and its exports, inspect the initial version, then remove it if no importer/public contract exists. Verify typecheck, lint, and build. This is low-risk cleanup, not a reason to defer higher-priority work.
- **`contract.ts` — probable obsolete frontend interface; deletion is the expected disposition after a final source/history check.** It is *not* the KataGo wire protocol, does not encode `Analysis_Engine.md`, and is not the machine-readable home of the frontend wire schema; those concerns are represented separately by the upstream protocol documentation and frontend `types.ts`. `contract.ts` declares an unused `IKataGoClient` API interface. GitHub code search found no consumers outside the file itself and its historical worklog. Its only later path change is `48cf78b423bac313772bcd09e5477edefa562853` (2026-06-12), which updated `subscribe` to resemble the concrete client's typed API, but the adjacent worklog still calls the interface orphaned and records that `connect()` drifts from `KataGoClient.connect(url, callbacks)`; `subscribe` also has a wider query constraint than the implementation. This is a stale parallel sketch, not an SSOT. On the work-bearing branch, repeat an exact `IKataGoClient`/path reference search and `git log --follow`; if that confirms no importer, implementation, generated consumer, or external public contract, delete `contract.ts` and any file-map entry (if present), then run typecheck, lint, and build. Do not repair the interface merely to justify its continued existence.
- **Compile-time type-test modules** under `src/` — retain when they are included by `vue-tsc` and their negative assertions are build gates. Their lack of runtime import is intentional.
- **Manually invoked scripts and generated LYT files** — establish package-script, documentation, generator, and conformance consumers before removal. A script need not be imported by application code to be a real entrypoint.
- **`useActivePath.ts`, `lyt-capability-registry.ts`, and the remaining Knip candidates** — adjudicate individually against source references, history, file-map descriptions, and intended design. A typed data-only registry may be a deliberately preserved model, not dead runtime code.
- **Direct dependency finding:** `@codemirror/view` is imported by `CardSetEditor.vue` and `PaletteEditor.vue` but is absent from the root dependency declarations. Resolve this package-graph defect with WU-18 (or a separately reviewable dependency change if the editor work is not the right owner); preserve the direct import's actual runtime dependency semantics.
- **Request-animation-frame batching clone:** `analysis-ledger.ts` and `stability-trajectory-store.ts` contain a similar scheduler. Record a separate typed-mechanism proposal if consolidation is warranted. Any shared primitive must preserve the ledger's synchronous first-packet and purge behavior and its change-set notifications; the trajectory store's current semantics are not interchangeable. Do not abstract from the clone match alone.

**Do:** review each candidate against the whole-tree reports and direct source references. For each one, record one of: live; intentionally retained with its owner/reason; obsolete and deleted with appropriate verification; package/contract defect corrected; or unresolved and escalated to the maintainer under §3. Reconcile stale comments rather than preserving contradictory claims. Do not let a large number of obvious unused exports become a substitute for resolving hidden duplicate behavior or resource ownership.

**Witness:** a candidate-by-candidate disposition table with exact evidence, owner, status, and verification. No deletion based solely on a grep count or Knip report. The resulting tree must typecheck, lint, build, and pass the relevant tests.

**Dependencies:** maintainer execution of the static-tooling dispatch; no source deletion before its reports and the candidate's historical/reference evidence are reviewed.
## 7. Performance and behavior proof

The following units affect resource counts, rendering, layout, or chart processing and therefore require a reproducible before/after investigation when their hot-path behavior is structurally changed: WU-05, WU-06, WU-07, WU-08, WU-09, WU-10, WU-11, WU-12, and WU-15. Use the repository's existing performance capture surfaces where applicable. Record:

- exact source SHA for each side;
- clean/dirty state and command;
- browser/runtime, OS, and relevant dependency versions;
- scenario, cache/engine conditions, and workload;
- raw capture/report location and the metrics compared.

Preserve observer cardinality, callback timing, render locality, and layout-read timing unless the measured result justifies and proves a change. Do not assert “no regression” without the matched evidence. If a change has no hot-path/performance claim and is structurally trivial, explain that calibration rather than manufacturing a benchmark.

Modal shell, pure error conversion, signal factories, descriptor-only template changes, and formatting-only CSS do not automatically require a performance capture unless investigation shows they affect a measured hot path.

**Explicit WU-09 exception (maintainer veto, 2026-12-06):** although WU-09 is listed above because it structurally changes chart processing, the maintainer has vetoed the paired performance capture as inessential to this unit and has not observed a regression in real use. The capture is consequently a separate backlog item, not a merge or completion gate. Keep the `distribution-nav-range` fixture and its capture-only baseline ref, but do not treat them as measurement evidence: the scenario was observed to finish placing stones while the engine query was active, then end with no analysis visibly rendered or apparently received by the target board; the intended Distributions panel was not reliably selected. The cause is unknown, and the fixture may have been defective before its WU-09 addition; that suspicion is not yet established. The backlog must diagnose why analysis is not received/rendered during the move sequence and prove panel activation, board-specific analysis delivery, chart data updates, and ECharts rendering before any future capture is considered. See the WU-09 worklog entry. Do not use absent chart activity as a negative performance result or claim the fixture currently exercises the charts.

## 8. Final acceptance for the workstream

The workstream is complete only when:

- each WU has a merged, independently reviewable change or a documented evidence-backed disposition that the suspected issue is absent;
- every newly identified defect has been repaired or explicitly raised to the maintainer under §3, with no silent deferrals;
- typed contracts and their implementations agree, with no new unjustified casts or untyped escape hatches;
- each new source file is mapped in frontend/FILES.md;
- the session logs are committed with the changes and their evidence;
- all hot-path changes have the ADR-governed before/after evidence, or an explicit maintainer-authorized deferral recorded in §7;
- strict typecheck, lint, production build, targeted tests, and the full configured test suite have passing, inspectable results;
- the docs graph and any other documentation affected by structural changes are regenerated and validated.

A partial green result does not close a unit. The work order remains open until the unit inventory and its proof obligations reconcile.
