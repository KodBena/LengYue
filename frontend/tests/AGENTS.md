# AGENTS.md — Frontend tests

You are working in `frontend/tests/`, the test tree for the Vue 3
+ TypeScript SPA. This note specializes the umbrella `AGENTS.md`
and `frontend/CLAUDE.md` for test-authoring work.

The frontend's architectural posture (Components are renderers,
Composables hold logic, Services are the effectful boundary, a
single ACL at `src/services/backend-service.ts`) determines how
tests compose. The test tree mirrors the layering, not the file
layout.

## Reading documentation (ADR-0002 corollary)

The umbrella `AGENTS.md` names ADR-0002 (fail loudly) as applying with
special force to documentation consumption: **the single gravest sin
against ADR-0002 is to fail to read a piece of documentation from
beginning to end, and then make any statement that references any part
within it, no matter how small.** Failing loudly means the user is
never in the dark about whether the collaborator has actually seen the
document. Documentation must never be consumed partially.

The local form for frontend test-authoring: this file, the umbrella
`CLAUDE.md`, `frontend/CLAUDE.md`, the existing fakes under
`tests/fakes/` when extending or mirroring them, the composable or
service under test in full, and any cited fixture or helper file are
read end to end before authoring — not skimmed for keywords, not
relied on through search-result fragments. If reading is deferred for
a budget reason, say so audibly — name what was read and what was
skipped — and ask the user how to proceed. Bluffing a citation is the
failure mode the umbrella section is shaped to prevent.

## Test subject scope and host environment

The directory/tier describes **what behavior is under test**. The Vitest
project and any per-file environment directive describe **which host APIs
the test may rely on**. These are separate axes; do not infer "pure Node" or
"jsdom" from the directory name alone.

### Subject-scope tiers

1. **Unit (tests/unit/).** Exercises one module's contract in relative
   isolation. This includes pure functions, state transitions, parsers,
   composable policy, Vue refs/computeds, and narrowly mocked collaborators.
   Vue reactivity does not itself require a browser DOM. A unit test may use
   vi.fn(), a targeted vi.mock(), or a small fixture when that is the
   clearest way to isolate the subject. Keep the substitute narrower than
   the production boundary and assert the behavior owned by the subject.

   Pure input/output tests remain the cheapest and clearest form where the
   contract is pure. Examples include logic.test.ts, the engine arithmetic
   tests, and policy modules under tests/unit/composables/.

2. **Integration (tests/integration/).** Exercises collaboration across
   real modules: composables, the global store, navigator/rules/engine logic,
   and real i18n catalogs. Replace effectful boundaries (backend, proxy,
   persistence, network) with spy-backed fakes when those effects are not
   the subject of the test. The internal state and orchestration path should
   remain real. Examples include useReviewSession.test.ts,
   useAnalysisProjection.test.ts, and the service lifecycle suites.

3. **Component-facing contract tests.** These live wherever their subject
   belongs in the current tree; directory placement does not make them a
   different host category. They are appropriate when the behavior being
   guaranteed is itself rendered output, accessible naming, focus/keyboard
   behavior, DOM event wiring, teleportation, or a component boundary that
   cannot be observed faithfully below the renderer. Mount only the surface
   needed for that contract. Do not expand this into indiscriminate snapshots
   or assertions on incidental serialization/CSS details.

   **Render-count regression guards (tests/integration/render-count/).**
   These pin component render frequency, not presentation. They witness the
   ADR-0010 render-locality invariant, which is not statically decidable and
   would otherwise be seen only in a profile. See the harness section below.

4. **E2E (tests/e2e/).** Exercises a complete application workflow across
   process or service boundaries. Keep external dependencies explicit and
   environment-gate tests that require a live proxy/backend; a skipped E2E
   test is not evidence that the underlying integration contract is covered.

The boundaries are about the **subject and collaborators**, not whether a
test imports Vue, uses a fake, or mounts a renderer. A test that isolates a
composable's policy may still be a unit test; a test that verifies how that
composable coordinates the real store and several services is integration.

### Host-environment matrix

The current Vitest configuration in frontend/vite.config.ts defines
disjoint projects for the three test directories. Their default host
environments are:

| Project | Test subject scope | Default host |
|---|---|---|
| unit-node | tests/unit/**/*.test.ts | Node |
| integration | tests/integration/**/*.test.ts | jsdom |
| e2e-node | tests/e2e/**/*.test.ts | Node |

A per-file // @vitest-environment node or
// @vitest-environment jsdom directive overrides the project default.
Use a directive only when the file's actual host requirements differ from
its project's default. Current examples:

- Eleven unit files opt into jsdom because they create/query DOM nodes,
  mount SFCs, exercise window events, or read DOM-backed theme values.
- Fifteen integration files opt into Node because they exercise composable
  and service lifecycle behavior without using browser APIs. They use
  tests/integration/with-setup.ts when a real Vue component instance is
  required for Composition API lifecycle hooks.
- The E2E project defaults to Node; retain explicit directives where a
  file documents a deliberate exception.

**Node means no browser DOM.** tests/setup.ts contains only guarded
compatibility aliases for a few APIs used by Node import paths (window
timers, localStorage, and animation-frame scheduling). It must not grow a
pretend document, layout implementation, or browser-event shim merely to
make a DOM-dependent test pass under Node.

**jsdom means a DOM-shaped test host, not a real browser.** jsdom does not
perform layout or paint. Do not use getBoundingClientRect(), offsetParent,
or computed layout as though they were browser-grounded measurements. Pin
source-level style contracts or injected geometry when that is the actual
contract; use real-browser evidence for claims about painted layout or hit
testing.

**Renderless composable lifecycle (withSetup).** The helper in
tests/integration/with-setup.ts uses Vue's public createRenderer API with
a typed in-memory host tree. This gives the composable a genuine Vue
component instance and preserves setup/mounted/unmounted hooks and scoped
effect disposal, without creating a DOM node. It is suitable only when the
test needs Vue lifecycle semantics and not DOM, layout, browser events, or
SFC rendering. Those tests must use jsdom and a DOM-backed harness instead.
The in-memory renderer is not a partial DOM implementation.

## Render-count regression harness (ADR-0010 / P4)

`tests/integration/render-count/` converts render-coupling — a
component whose entire render function re-runs on a per-nav /
per-packet read it should not hold — from a profile-only finding
into a CI-catchable one. Files:

- `render-count.ts` — `mountWithRenderCount(component, options)`.
  Wraps a counting shim around the component's compiled `render`
  option (a `<script setup>` SFC exposes one) on a shallow clone,
  so each render-function invocation increments a counter the test
  reads via `renderCount()`. The signal is the *render*, not the
  *patch*: it counts render-function executions, which is exactly
  what `v-memo` / element-extraction do NOT suppress and what
  render-coupling makes expensive. `onUpdated` or DOM-diff
  observation would measure the patch and miss the bug.
- `jsdom-stubs.ts` — `installRenderEnvStubs()` /
  `removeRenderEnvStubs()`. jsdom lacks the theme CSS custom
  properties `themeColor(…)` reads (it throws loudly per ADR-0002),
  `ResizeObserver`, and `Element.prototype.scrollTo`; the imperative-
  escape composables the green arc introduced need all three to
  mount. The stubs are no-ops / placeholders — render-count tests
  assert on render frequency, not on resolved colour or layout.
- `*.render-count.test.ts` — one per guarded component
  (`TreeWidget`, `BoardTab`). Each drives N synthetic nav / packet
  events through the *production* path (`mutateBoard(id,
  navigateNext)` for nav, `ledger.record(...)` for packets),
  awaits `nextTick()` after each, and asserts `renderCount()` stays
  at the meaningful bound (`0` for "this event must not re-render
  it"). A paired positive-control test changes a value the render
  *does* read (a tree-structure / chrome-state change) and asserts
  `renderCount() ≥ 1`, so a dead counter cannot pass silently.

**Authoring a new guard.** Pick the high-frequency event the
component must NOT re-render on and the structural event it must.
Watch out for legitimate re-render causes that ride the same event
(TreeWidget's `ensureVisible` expands the tree the first time a node
is visited — a real structure-visibility change); control for them
by warming that state before resetting the counter. Verify the guard
is live by temporarily injecting the coupling (a template read of the
high-frequency value) and confirming the test goes red — a
render-count test that cannot fail is worse than none.

## The fake pattern

When a test exercises orchestration above an effectful service boundary
without testing that service itself, use a narrow fake from tests/fakes/
rather than invoking the real network/proxy/persistence effect. The fakes
are vi-spy-bearing objects exposing only the subset of the real surface
the subject calls — not the full interface.

This is a boundary-testing choice, not a blanket rule that every unit test
must use fakes or that a service may never be tested directly. Tests whose
subject is the service/adapter contract should exercise that boundary with
controlled inputs (for example a fake fetch router or mock WebSocket), so
the service behavior itself is actually witnessed.

### Wiring a fake into a test

The test file registers the mock via `vi.mock(...)` at module
top, with a dynamic-import factory pulling the fake from
`tests/fakes/`. Vitest hoists the `vi.mock` call above the
module-level imports, so the fake is in place when the
production module under test loads its service singleton:

```ts
vi.mock('../../src/services/backend-service', async () => {
  const { fakeBackendService } = await import('../fakes/backend-service');
  return { backendService: fakeBackendService };
});

import { useReviewSession } from '../../src/composables/useReviewSession';
import { fakeBackendService, resetFakeBackendService } from '../fakes/backend-service';

beforeEach(() => {
  resetFakeBackendService();
  resetWorkspace();
});
```

### Partially mocking a module

When the unit under test does an `instanceof` check against a
class from a module, the class must come from the **real**
module — a freshly-defined fake class fails the check. Use
`vi.importActual` to spread the real exports and then override
just the function being faked:

```ts
vi.mock('../../src/composables/wait-for-analysis', async () => {
  const actual = await vi.importActual<
    typeof import('../../src/composables/wait-for-analysis')
  >('../../src/composables/wait-for-analysis');
  return {
    ...actual,
    waitForAnalysis: vi.fn(),
  };
});
```

This is the load-bearing pattern for `useReviewSession`'s
`processUserMove` — its catch block does
`err instanceof AnalysisWaitError`, and the error-class import
must be the real one for the check to pass.

## Common gotchas

**Resetting the store between tests.** `resetWorkspace()` from
`src/store` clears boards, the active board index, the profile,
and the per-board reviews map. Call it in `beforeEach` for
test isolation. The store's resource-ownership cleanup (which
fires `analysisService.stopAllBoardAnalyses`,
`analysisPersistenceService.forgetAll`, etc.) is absorbed by
the mocked services without touching the real network.

**Async settling.** Use `flushPromises()` from `@vue/test-utils`
when an action triggers async work that the assertion needs to
observe. Vue's reactivity is microtask-batched; a state-change
assertion immediately after an async call may run before the
microtask queue drains.

**i18n catalogs.** The real `vue-i18n` instance is loaded with
bundled JSON catalogs at module import time and works in
jsdom without setup. `pushSystemMessage` calls
`i18n.global.t(key, params)` directly; tests asserting against
system-message text should pin the key behaviour, not the exact
translated string.

**Reactive state on the global store.** The store is a single
reactive object, not a per-test instance. Tests that mutate it
must reset in `beforeEach`. Composables called from tests
return refs/computeds; access via `.value` for the current
snapshot.

**Module-scope state in composables.** `useReviewSession`'s
`pendingAnalysisAborts` Map is module-scope (one per app, not
per composable instance). It persists across tests within the
same file unless explicitly cleared. The exported
`abortAllReviews()` clears every entry; `abortBoardReview(id)`
clears one.

**Failure-safe teardown.** A test that creates a resource needing
cleanup — a composable handle, a mounted watcher, a registered
listener — must tear it down in a way that runs even when the test
*fails*. End-of-body cleanup (`const h = useX(); … ; h.stop();` as the
last statement) is skipped the moment an earlier assertion throws,
leaking the resource into the next test. That cascade is **its own
bug**, not a side-effect of the triggering failure: a leaked failure
*falsifies* the suite's diagnostic signal — one real failure
metastasises into several false ones that point away from the cause,
strictly worse than a single honest red. Register teardown at creation
with `onTestFinished(() => h.stop())` (or an `afterEach`), which runs
on pass *and* fail. Worked example: the 2026-06-01 `useAutoSaveAnalyses`
diagnosis, where a stale-timing failure in one test skipped its
end-of-body `stop()` and silently broke the next, masking the real
cause — the fix added a `mountAutoSave()` helper that wraps the
composable with `onTestFinished` teardown.

**Composable lifecycle (withSetup).** A bare
const x = useComposable() in a test runs the composable with **no active
component instance**. If the composable (or anything in its dependency
chain) registers onUnmounted or creates a component-scoped watch, cleanup
does not run and effects can leak into later tests. effectScope alone is
insufficient when the composable uses onUnmounted: that hook needs a
component instance.

Use withSetup (tests/integration/with-setup.ts) when the test needs a real
component instance only for Vue lifecycle semantics. Its in-memory renderer
runs setup and lifecycle hooks and registers unmount through
onTestFinished, but provides no DOM. A test that needs an element, layout,
event dispatch, or rendered SFC must instead use jsdom and a DOM-backed
mount harness.

```ts
import { withSetup } from './with-setup';
const projection = withSetup(() => useAnalysisProjection(boardId));
```

Worked example: useAnalysisProjection.test.ts — its chain transits
useEnrichedData (onUnmounted(stopFlush) + a watch), so seven bare calls
leaked seven flush-watchers and emitted the warning; the helper provides
the component scope and reclaims those watchers after the test. Apply it
to lifecycle-dependent composables only when no DOM host is part of the
behavior being asserted.

## Run modes

- `npm test` — Vitest watch mode. Use during local development.
- `npm run test:run` — one-shot local verification of the full
  unit/integration suite.
- `npm run test:coverage` — one-shot with v8 coverage report.
  Report lands in `coverage/`.

The local build (`npm run build`, `vue-tsc -b && vite build`)
does not gate on the test suite locally. GitHub Actions
(`.github/workflows/frontend-static-ci.yml`) runs dependency installation,
`vue-tsc -b`, `eslint .`, and the production build on frontend
PRs and pushes to `main`; it intentionally does **not** run the
unit/integration suite. Run `npm run test:run` locally before
merging. Keep tests only where they pin a supported behavioural,
accessibility, or domain contract; incidental CSS values and
serialized presentation details are not useful regression oracles.

License: Public Domain (The Unlicense)
