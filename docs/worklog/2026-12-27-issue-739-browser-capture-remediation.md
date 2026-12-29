# Issue #739 — browser capture remediation attempt 1

**Issue:** [#739](https://github.com/KodBena/LengYue/issues/739)  
**Parent:** [#734](https://github.com/KodBena/LengYue/issues/734)  
**Branch:** `fix/739-browser-capture-remediation-attempt-1`  
**Base:** `feat/734-browser-js-rendering-discrimination` at `7717d8a88062abd49e72351f65b7a15b037dc396`

## Objective

Repair capture validity and failure observability without changing the production
keyboard dispatch policy, weakening workload assertions, or allowing the
benchmark page external network access. The PR target remains
`feat/734-browser-js-rendering-discrimination`; the later merge from that
branch to `docs/607-performance` remains a separate maintainer action.

## Generalized defect and corrective design

**(a) Type/contract question.** The generalized defect is an observation lease
whose lifetime ends before the asynchronous operation it is obligated to
witness has settled. The lease's disposer is callable while work is still
pending, so an incomplete observation can be mistaken for a completed one.
The corrective shape keeps the watcher and invocation observer alive through
the frame barriers that drain the final rAF callback, and gives each actual
handler invocation an identity-preserving reference to the source keydown.
The sample now distinguishes delivered keydowns, claimed keydowns, actual
`nav.next` handler invocations, cursor transitions, and the resulting path.
A coalesced keydown is not silently reclassified as a command.

**(b) Operational lapse.** The harness's observer was stopped in a synchronous
`finally` immediately after the final `dispatchEvent`, while the production
dispatcher intentionally deferred repeat-key handling through requestAnimationFrame.
The two frame waits were outside the observer's lifetime. The test only compared
the incomplete observer sequence with final cursor state; no independent handler
invocation observation or capture regression test existed.

Firefox had two related evidence-boundary failures. The driver wrote its sidecar
before the browser was closed and before any raw profile file existed, and it
read only a status enum rather than preserving the in-SPA error payload. The
Profiler viewer's own HTTP origin was blocked by the application context's
closed route policy. The chosen design avoids adding that origin to the allow
list: Gecko's native startup/shutdown variables export the raw profile locally,
and the sidecar is written only after process shutdown and file inspection.

## Changes committed

- Added an opt-in, single-owner keybinding invocation observer. The real
  dispatcher reports only immediately before an actual handler call; for
  coalesced events it carries the originating KeyboardEvent through the
  latest-wins rAF slot. Dispatcher reporting call sites are guarded by
  `import.meta.env.DEV`.
- Kept the keyboard cursor watcher and handler observer alive until the final
  scheduled rAF and the subsequent frame barrier have completed.
- Replaced the non-independent `handledEventCount` field with separate
  delivered, claimed, invoked, transitioned and coalesced counts, plus the
  source event indices, dispatch-to-cursor latency, and handler-to-cursor
  latency. `navigationWorkloadEquivalent` still reports false when browser
  cadence produces different command sequences; no count is forced or
  normalized to manufacture equivalence.
- Added a typed, versioned #734 failure payload with a strict decoder. In-SPA
  controls preserve scenario, kind, message, error name and an optional
  machine-readable workload witness.
- Replaced Firefox's manual Profiler-viewer dependency with direct Gecko
  startup/shutdown JSON export. The app context's external-network policy is
  unchanged. Firefox sidecars are written after browser shutdown and profile
  file checks.
- Updated the operational performance instructions. The historical first-run
  evidence table remains as a record of the 2026-12-26 attempt; the active
  Firefox procedure now describes the local export route.

## Verification

- Added an integration regression exercising the real variation-rich fixture,
  production keyboard registry, dispatcher, navigation and observer.
- Added a dispatcher test proving only the most-recent rAF source event is
  observed as an actual handler invocation.
- Added unit coverage for typed failure decoding and the Firefox profiler
  environment builder.
- No local `npm run test:run`, `npm run build`, or real-browser capture is
  claimed in this connector-only execution environment. The Gecko environment
  variables are documented by Mozilla, but this Playwright Firefox build has
  not been executed here. Hosted PR CI and an operator smoke run remain
  required before treating the captures as verified.

## Chronological record

### 2026-12-27 — implementation

- Created the isolated attempt branch from the verified #734 branch head
  `7717d8a88062abd49e72351f65b7a15b037dc396`; no existing branch history was
  rewritten.
- Landed the keyboard evidence contract and its regression tests.
- Landed typed failure propagation and the local Gecko profile-export path.
- Next: verify the source diff and PR CI; then run the Chromium and Firefox
  keyboard/tree smoke captures on a Node 26 host and inspect both raw profiles
  and their sidecars before the full ABBA campaign.


### 2026-12-27 — final source review

- Kept the deferred source event in a separate DEV-only slot. The production
  rAF pending value remains the original action declaration; the source event
  is assigned, read, and cleared only behind Vite's compile-time DEV branch.
- Corrected the Chromium sidecar to require an installed isolation audit,
  a completed scenario, and a successfully written trace; browser/setup/
  finalization and sidecar-write failures now remain non-zero outcomes after
  the owner is closed.
- The performance guide now enumerates the dispatcher, observer, scenario
  registry, and DEBUG status instrumentation sites and states the production
  bundle proof still required. No zero-overhead or bundle-elimination claim
  is made before inspecting the generated artifact.


### 2026-12-27 — capture completion is fail-closed

- The Chromium runner evaluates the aggregate capture result after the
  browser/context owner is closed. A trace, isolation, scenario, finalization,
  or sidecar failure cannot leave a zero exit status merely because the
  primary scenario promise resolved.
- The capture-tool summary now names the automated Gecko export path rather
  than the retired manual Firefox DevTools recording.


### 2026-12-27 — script boundary and sidecar truthfulness

- The shared typed failure module now uses an explicit `.ts` relative specifier,
  because the Firefox driver imports it through Node ESM with native TypeScript
  stripping; bundler-only extensionless resolution would not satisfy that
  boundary.
- Both browser sidecars now distinguish policy installation from an application
  page actually reaching `page.goto` completion. The Firefox sidecar also
  distinguishes profiler environment configuration from an observed file
  written at shutdown; a launch failure no longer implies that shutdown export
  occurred.


### 2026-12-27 — hosted-suite findings and direct registry-claim evidence

- The first hosted Vitest run reported three failures: the jsdom scenario test
  resolved its fixture using a transformed non-`file:` `import.meta.url`,
  and two capture-driver assertions still required the removed manual Firefox
  workflow / previous Chromium audit function signature. Replaced those
  expectations with the current finalization and native-export contracts.
- Refined "claimed keydown" to be an event emitted from the registry's own
  `preventDefault()` call. The event's final `defaultPrevented` state remains
  an independent cross-check; it no longer supplies the claim count.
- Added a process-unique component to Firefox profile and sidecar filenames,
  preventing a stale artefact from satisfying the current run's file-existence
  check. The sidecar only states storage cleared when the isolation policy was
  installed; app page loading is reported separately.


### 2026-12-27 — profile artefact and isolation-sidecar integrity

- Firefox capture now rejects a missing, empty, malformed, or non-object JSON
  profile before it can mark the sidecar valid. The check deliberately validates
  JSON integrity without freezing a Firefox-version-specific profile schema.
- The Chromium sidecar's `persistentStorageClearedBeforeBootstrap` now depends
  on successful installation of the isolation policy; whether the SPA page
  subsequently loaded remains a separate observation.


### 2026-12-27 — hosted Vitest parse failure

- The next hosted suite reached 370 passing test files / 4,408 passing tests,
  then failed to parse the new failure-contract test: its single-quoted test
  description contained the unescaped apostrophe in `invariant's`.
- Generalized source defect: a delimiter-bearing character in a quoted source
  literal terminates the lexical token and makes the enclosing module
  unparseable. No runtime type can repair a malformed source token; choosing
  a delimiter that does not occur in the literal (double quotes here) gives a
  valid source representation.
- Operational lapse: this test file was not parsed/executed before the branch
  update. Hosted Vitest caught the error before test collection; corrected the
  literal and will rerun the suite.

### 2026-12-27 — split independent #734 scenario owners

- ADR-0007's file budget was triggered by the substantive change to the original
  1,000-line `keyboardTreeInteraction.ts`. ADR-0012 P3 also rejects one object
  owning two orthogonal workload axes. The module combined keyboard input and
  rendered tree expansion, with only fixture/timing infrastructure genuinely
  shared.
- Split it into shared fixture/timing/lease support, a keyboard dispatch pass,
  keyboard scenario orchestration, tree expansion orchestration, and DOM
  screen-witness geometry. The original module remains a narrow compatibility
  barrel so the scenario registry and existing test imports preserve their
  contract.
- No workload behavior was changed by this extraction; both scenarios still
  consume the same variation-rich fixture and existing scenario registry.


### 2026-12-27 — extracted tree layout witness type dependency

- The split made the expansion runner's existing `TreeLayoutWitness` parameter
  explicit in its new module. Added the type-only import at the new owner
  boundary; no runtime behavior or witness semantics changed.


### 2026-12-27 — extracted module dependency omissions caught by typecheck

- Generalized defect: a module extraction can leave dependencies as unresolved
  lexical references or stale imports rather than making the module's actual
  dependency set explicit. The module boundary is its import contract; every
  value and type used by the module must resolve there. The existing
  `vue-tsc -b` project check makes unresolved names and stale imports
  unrepresentable at the checked boundary.
- Operational lapse: hosted PR run 818 at head
  `145520bdc2ac987557d3fcae933f8fcd40aceea1` failed at the typecheck step.
  I did not inspect and honor that red result before telling the operator to
  proceed with browser captures. The operator's subsequent Chromium smoke run
  exposed the same missing `settleTwoFrames` binding at runtime.
- The complete CI diagnostic set also identified missing `ScenarioContext`
  and `getTreeLayoutWitness` imports in the expansion owner, and a missing
  `Issue734ScenarioError` import plus an unused `getTreeLayoutWitness`
  import in the screen-witness module. The keyboard scenario owner also
  retained an unused `settleTwoFrames` import after the pass implementation
  moved.
- Corrective change: reconcile those imports at their owning module
  boundaries. No workload, event cadence, witness predicate, production
  dispatcher, or capture policy is changed.
- The operator's 2026-12-27 keyboard run failed before scenario completion and
  emitted no Chrome trace; its isolation sidecar is a failure record only.
  It is not benchmark evidence and must not enter the #734 comparison set.


### 2026-12-27 — replace assertion with canonical scenario type guard

- Generalized defect: a boolean classification result discards the identity of
  the discriminated string-union member, after which a type assertion attempts
  to recover a relationship the compiler can no longer prove. Preserve the
  narrowed union member itself across the control flow; do not reconstruct it
  with a cast.
- The existing #734 scenario-name predicate is now exported from the failure
  contract module and used by the registry. The registry retains the narrowed
  `Issue734ScenarioName | null` value and passes that value to the serializer.
  This removes the assertion and keeps the accepted scenario set canonical.
- Operational finding: the previous hosted run reached lint only after
  typecheck and all configured tests passed. ESLint correctly rejected the
  unjustified assertion, so the PR remains blocked until this is removed and
  the remaining lint/build gates pass.
