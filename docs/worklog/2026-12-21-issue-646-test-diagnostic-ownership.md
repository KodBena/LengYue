# Issue #646 — frontend test diagnostic ownership

- **Status:** implementation and final shared-fixture simplification verified by GitHub Actions on 2026-12-21.
- **Branch:** `fix/646-diagnostic-ownership`
- **Base:** `main` at `d72b3965a7433ea791fd7f3c9760c7c3f226bc80`.
- **Issue:** [#646 — Audit and clean up noisy frontend test output without suppressing diagnostics](https://github.com/KodBena/LengYue/issues/646).

## ADR-0000 classification

### Rule 2(a): type / contract

The output contained several semantically different states that must not share one console policy:

- A **catalogued registry label** is a closed key mapped to a `registry.label.*` message. A **raw registry label** is an intentional storage-key fallback and is not a translation lookup. `RegistryLabelResolution` is a discriminated union between those states.
- A **runtime-generated knob label or tooltip** has an optional catalogue entry. Its contract is lookup-if-present, then the declared label / empty-tooltip fallback; it is not a required translation.
- A **normal no-parent prewarm disposition** is already represented by `PrewarmOutcome` as `skipped/no-parent`; it is not an operational anomaly.
- An **expected negative-path diagnostic** is owned by a named test and asserted as an exact event (including multiplicity), rather than being hidden by a shared reporter filter.
- A **browser geometry capability** absent from jsdom is supplied by a narrow, reversible host adapter in suites that mount CodeMirror. It returns empty geometry and does not claim to emulate browser layout.
- A **lifecycle-bound composable** is constructed inside a temporary Vue component scope; its unmount hook is thereby registered and disposed.
- A **Node storage capability** is an explicitly installed ephemeral `Storage` instance, not a read of Node's experimental global accessor.

### Rule 2(b): operational lapse

The operational gaps were the raw/optional lookup paths calling required translation APIs; lifecycle-bound composables constructed outside component setup; a deliberate readonly-proxy write without owning its warning; editor mounts missing jsdom Range geometry; a no-op WebSocket mock that never delivered its close event; an incomplete thumbnail-cache fake; App layout tests simulating offline auth/resource failures unrelated to their subject; test setup probing `globalThis.localStorage`; and expected negative-path logs lacking assertions.

## Baseline evidence

The source census uses the successful [frontend-static-ci run #483](https://github.com/KodBena/LengYue/actions/runs/50737869994), job `156566102645`, from 2026-12-21. Its full configured Vitest run reported 348 passed / 3 skipped files and 4,250 passed / 8 skipped tests in 19.80 seconds. The downloaded job log was approximately 858 KB / 6,861 lines.

| Baseline signature | CI evidence | Disposition |
|---|---:|---|
| Vue I18n missing-key lookups | 3,540 lines; 111 distinct keys | Remove the false lookups at the owner boundaries; keep `missingWarn` and `fallbackWarn` enabled. |
| Registry raw-field keys | Dominant keys `id`, `label`, `domain`, `inputs`, `outputs`, `priority`; the two largest test owners were `settings-live-opening.test.ts` (2,391) and `App-library-cards-promotion.test.ts` (1,098) | Resolve mapped keys through i18n and render unmapped identifiers as raw labels. |
| Optional KnobSlider catalogue entries | `knobRegistry.label.display.ownership-delta-threshold` (27 occurrences in the downloaded log), plus other optional runtime knob keys | Use `te` before `t`; fall back to the declaration's label/id or an empty tooltip. |
| Vue lifecycle warning | 6 `onUnmounted`-without-active-component warnings, all in `useContainerAspectOrientation.test.ts` | Run each composable construction through `withSetup`; its host component is unmounted through `onTestFinished`. |
| Vue readonly-ref warning | 1 deliberate mutation witness | Capture the exact Vue warning locally and assert the ref remains unchanged; do not treat the Proxy set trap's boolean as mutation success. |
| CodeMirror Range geometry | Issue regex census: 51; downloaded job-log payloads: 50 `getClientRects` failures, in four editor-mounting suites | Install on the owning jsdom Window's Range prototype; keep the capability through editor unmount and queued CodeMirror measurements, then restore it after the suite. |
| App theme-color resolution | A remediation-run RootErrorBoundary event showed `--player-black` missing from the CSS-disabled jsdom host | Supply `--player-black` and `--player-white` in the shared reversible theme-token fixture, using the default theme values; production `themeColor` remains fail-loud. |
| Vue missing-template warning | 1, from the recursive RegistryEditor mount in `settings-registry-geometry.test.ts` | Remove the unnecessary recursive fixture branch; the test concerns the root measure cap, not recursive rendering. |
| Node experimental localStorage warning | 20 warnings plus 20 trace-hint lines | Install the Node-only in-memory storage descriptor without evaluating the experimental getter. |
| NN-cache session messages | 63 reached the shared CI log: 47 ordinary `no-parent` skips, 13 visible attaches, 1 discard-detach, 2 visible dump-detaches. The original test-local `console.info` spy also swallowed one attach and one dump-detach event, so the complete event multiset is 65. | Make ordinary `no-parent` non-emitting; remove the local blind spy and assert all 14 attaches, 1 discard-detach, and 3 dump-detaches with their full arguments in `nncache-session.test.ts`. |
| App startup network failures | Synthetic auth / visit-distribution failures in three App-mounting suites, with repeated API and suggestion-calibration output | Fake the unrelated typed service boundaries; keep raw fetch fail-fast and assert zero calls. |
| API / Sync negative paths | 25 API status diagnostics (401/500) and 6 Sync diagnostics (2 hydration failures, 4 save failures) | Capture exact method/path/status and Sync event multisets in the four owning tests. |
| KataGo error-packet paths | 5 client error-packet events and 4 analysis-service query-routing warnings | Capture exact error messages in the two owning integration suites. |
| Minting negative paths | 3 deliberately exercised failures | Capture the exact batch/calibration failure messages in their owning tests. |
| Proxy discovery failure | 1 deliberately exercised failure | Capture the exact discovery error in `useProxyUpstreamSetting.test.ts`. |
| App root error boundary | 1 `getSnapshot is not a function` error due to an incomplete `useThumbnailCache` test double | Complete the fake to implement the composable's returned port. |
| KataGo not-connected warning | 10 `Cannot send. WebSocket is waiting to connect.` warnings in the mid-tree-setup harness | Make mock `close()` set CLOSED and invoke `onclose`, matching the transport lifecycle between tests. |
| SGF normalization | 6 normalization INFO events | Retain: these communicate actual normalization of imported SGF data. |
| Geometry evidence reports | Explicit census / allotment output from `feasible-layout-geometry-sweep.test.ts` | Retain: this is deliberate acceptance evidence, not incidental debug output. |

The initial issue table's 293 Vitest captured stdout/stderr records are stream wrappers, not 293 separate defects. The table above attributes the substantive payloads. Empty captured stream headers have no diagnostic payload. SGF normalization and geometry-report output remain intentionally visible.

## Implementation

- `registry-labels.ts` now models catalogued and raw-fallback labels as a discriminated union; `RegistryEditor` translates only catalogued paths.
- `KnobSlider` uses optional translation existence checks for runtime labels and tooltips.
- Lifecycle tests use `withSetup`; the readonly write witness owns its warning assertion.
- The CodeMirror test adapter patches the owning jsdom Window's `Range` prototype (which also repairs CodeMirror's module-level cached `scratchRange`) and restores the original descriptors after queued measurements drain. `installCodeMirrorJSDOMRangeGeometryForSuite()` now owns the common beforeAll install, two-frame drain, and afterAll restoration protocol for all four editor suites; the timing heuristic has one home.
- The shared jsdom theme fixture supplies the two chart player-role colors used by `MergedDeltaPanel`; the App-library suite no longer carries a second local copy of those test tokens.
- The Node-only test host installs an ephemeral `Storage` property without reading Node's experimental getter.
- The registry geometry test no longer creates an irrelevant recursive child that exercised an incomplete stub.
- App boot/layout tests provide deterministic auth/resource dependencies and assert the raw fetch boundary remains unused. The thumbnail-cache test doubles now implement the actual composable port.
- The mid-tree setup WebSocket mock now implements close state and callback delivery.
- The NN-cache `no-parent` disposition is deliberately non-emitting. This removes one frontend `console.info` line from an expected normal path, not the typed `PrewarmOutcome` or its returned `skipped/no-parent` state. The remaining attach/detach/dump transitions are asserted in their owner test; other skip/failure reasons retain their existing typed outcomes and diagnostic emissions.

  **Explicit telemetry disposition:** we accept the loss of this per-request console line because `no-parent` is a normal absence of an upstream cache and the console entry had no structured consumer contract. A future need to measure its frequency should use a defined structured signal with an owner, rather than treating ordinary control flow as an operator-facing console diagnostic.
- `expected-console-diagnostics.ts` provides test-file-scoped typed capture for the deliberately exercised API, Sync, KataGo, minting, proxy, and analysis-service diagnostics. Only declared signatures are captured; all other console errors/warnings continue to the original console, and the complete expected multiset is compared after the test file. There is no global console suppression, reporter filter, or broad allowlist.

## Review follow-up

- Consolidated the CodeMirror editor-suite setup/drain/restore sequence after review comment 5; the two-frame timing policy now has one owner.
- Documented that diagnostic capture is file-scoped and count-based, unknown diagnostics remain visible but are not automatically test failures, and the API signature parser follows the localized `api.errorResponse` formatter.
- Clarified that optional KnobSlider lookups intentionally do not traverse `fallbackLocale`.
- Explicitly recorded the maintainer disposition for making normal NN-cache `skipped/no-parent` console output non-emitting while retaining the typed outcome.

### Review comments not adopted

- **Comment 1:** per-test attribution is a stronger contract than issue #646 requires. The current manifest deliberately owns the complete file-level multiset; the limitation is now explicit, and per-test collection remains the appropriate follow-up if an event needs test-level ownership.
- **Comment 7:** commit count is not a reason to rewrite history. No squash, rebase, or force update is performed; cosmetic blank-line cleanup is not worth unrelated churn.

## Pre-review follow-up GitHub Actions verification

The latest pre-review-follow-up [frontend-static-ci run #537](https://github.com/KodBena/LengYue/actions/runs/50781870819), job `156710004066`, completed successfully on 2026-12-21 at branch head `22f95551ff6a7be6ea4462da8f886373fa645e4a`.

- **Full configured Vitest:** 350 passed / 3 skipped files; 4,255 passed / 8 skipped tests; 22.70 seconds.
- **Typecheck:** passed.
- **Lint:** passed.
- **Production build:** passed.

The completed Vitest job log was **104,992 bytes / 804 lines**, compared with the issue baseline of approximately **858 KB / 6,861 lines** — about an 88% reduction in both bytes and lines.

The final log was re-parsed by stream and diagnostic signature:

| Final signature | Count | Disposition |
|---|---:|---|
| Vue I18n missing-key warnings | 0 | Required warnings remain enabled; raw/optional lookup paths no longer make false required lookups. |
| Vue lifecycle warnings | 0 | Composable tests now own and dispose their setup scope. |
| Vue readonly-ref mutation warnings | 0 printed | The intentional witness captures and asserts the exact warning locally. |
| CodeMirror Range geometry errors | 0 | The owning jsdom Window's Range prototype remains adapted through editor teardown and queued measurement frames, including CodeMirror's module-level cached `scratchRange`. |
| Node experimental localStorage warnings | 0 | The Node test host installs its own ephemeral storage property without evaluating the experimental accessor. |
| NN-cache `no-parent` skips | 0 | Ordinary disposition is non-emitting; all 18 attach/detach/dump transitions are asserted in their owner test. |
| App unexpected raw fetches / auth bootstrap noise | 0 | Auth/resource dependencies are faked; the raw fetch boundary remains fail-fast. |
| RootErrorBoundary exceptions | 0 | The shared jsdom host fixture supplies the two theme role tokens required by the mounted Analysis route. |
| Unowned API / Sync / KataGo / minting / proxy failure output | 0 printed | Expected negative paths are captured and compared to their owning test manifests; unexpected console errors/warnings remain forwarded. |
| SGF normalization messages | 6 | Retained as useful import-normalization evidence. |
| Geometry evidence output blocks | 3 | Retained as deliberate layout acceptance reports. |

There were **7** remaining Vitest captured-output records, all intentional `stdout`: three geometry-census reports and four SGF-normalization records (six normalization messages). **No stderr diagnostic blocks remained.** The expected API/Sync/KataGo/minting/proxy diagnostics were not printed because their owners captured and asserted them; they were not globally suppressed.

The authoring environment did not execute local tests/typecheck/lint/build; the results above are from the repository's authoritative GitHub Actions workflow.

## Review follow-up GitHub Actions verification

The shared CodeMirror suite-lifecycle helper and review clarifications were verified by [frontend-static-ci run #538](https://github.com/KodBena/LengYue/actions/runs/50786385835), job `156725427795`, on commit `9c0b3911b601b6b4897c83db81d71ba06b4c0f35`.

- **Full configured Vitest:** 350 passed / 3 skipped files; 4,255 passed / 8 skipped tests; 26.05 seconds.
- **Typecheck:** passed.
- **Lint:** passed.
- **Production build:** passed.

The completed Vitest job log was **106,071 bytes / 811 lines**. The post-change signature audit found zero Intlify missing-key warnings, Vue lifecycle/readonly warnings, CodeMirror Range errors, Node localStorage warnings, NN-cache `no-parent` lines, unexpected App raw-fetch calls, or unowned TypeErrors. The 7 remaining output records were all stdout (3 geometry evidence reports and 4 SGF normalization records); stderr records: **0**.

## Maintainer commands

For local reproduction from `frontend/`:

```sh
npm run test:run
npx vue-tsc -b
npx eslint .
npm run build
```

The acceptance condition is the same full-log re-audit: expected diagnostic manifests must match; SGF normalization and geometry evidence remain visible; every unowned warning/error remains conspicuous for investigation rather than being allowlisted.
