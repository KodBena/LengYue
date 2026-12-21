# Issue #646 — frontend test diagnostic ownership

- **Status:** investigation and implementation in progress; local execution delegated to the maintainer.
- **Branch:** fix/646-diagnostic-ownership
- **Base:** main at d72b3965a7433ea791fd7f3c9760c7c3f226bc80 (2026-12-21; includes #663 / #645).
- **Canonical trigger:** [#646](https://github.com/KodBena/LengYue/issues/646).

## Disposition before implementation

This is not a request to reduce output by globally weakening diagnostics. The goal is to make the owner of each expected test diagnostic explicit and asserted, while unexpected warnings and errors remain visible.

### ADR-0000 Rule 2(a): type / contract

The observed output contains several different semantic states that must not share one undifferentiated console path:

- A **required catalogue translation** is a key the source maps to a known registry.label.* entry. If the catalogue lacks it, Vue I18n must continue to warn.
- An **intentional raw registry label** is not a translation lookup at all. The current RegistryEditor fallback sends the raw key through $t, falsely representing an expected raw label as a required translation.
- A **runtime-generated knob label or tooltip** may or may not have an optional catalogue entry. Its contract is optional lookup followed by the declared label / empty-tooltip fallback, not a required translation lookup.
- A **normal no-parent prewarm disposition** is already explicitly represented by PrewarmOutcome (skipped/no-parent); it is not an operational anomaly and does not warrant an INFO log on every root-card transition.
- A **negative-path runtime diagnostic** is an outcome the owning test must capture and assert, not output left unowned in a successful test.
- A **browser geometry capability** absent from jsdom must be represented by a narrow test-host capability in suites that mount CodeMirror, not by swallowing CodeMirror errors.
- A **component-lifecycle composable** must be constructed in a Vue component scope so its lifecycle ownership and cleanup are real, not a bare call that emits a warning and leaks watchers.
- A **Node host storage shim** must inspect/replace the host property descriptor without evaluating Node's experimental localStorage getter.

### ADR-0000 Rule 2(b): operational lapse

The operational gaps visible so far are: the RegistryEditor and KnobSlider translation boundaries do not distinguish required keys from intentional optional/raw fallbacks; several tests directly construct lifecycle-bound composables outside withSetup; one readonly-proxy regression intentionally writes through Reflect.set without owning the warning assertion; CodeMirror-mounting tests do not install the narrow Range geometry capability they require; a Node test setup guard reads an experimental global getter; and App startup fixtures intentionally reject fetches without asserting the resulting API/suggestion-calibration diagnostics. The registry geometry test also mounts a recursive branch it does not need for its measure-cap assertion, causing Vue to instantiate an incomplete recursive stub.

## CI evidence

The issue identifies successful frontend-static-ci run [#483](https://github.com/KodBena/LengYue/actions/runs/50737869994), originally on 8298ff935e2b0aef6acde110bcb206c7e33a64a8. Its Full configured Vitest suite step reported 348 passed / 3 skipped files and 4,250 passed / 8 skipped tests in 19.80 seconds. The downloaded job log confirms:

- 3,540 Vue I18n missing-key warnings across 111 distinct keys. The two dominant owners are settings-live-opening.test.ts (2,391) and App-library-cards-promotion.test.ts (1,098); these include intentionally unmapped registry fields. Smaller clusters come from optional KnobSlider translation keys and the arbitrary sample labels in settings-registry-geometry.test.ts.
- Six onUnmounted-without-active-component warnings, all from useContainerAspectOrientation.test.ts.
- Two readonly-ref mutation warnings from request-counter-signal.test.ts, where runtime readonly behavior is deliberately exercised.
- Fifty CodeMirror textRange(...).getClientRects is not a function errors from four suites mounting editor components under jsdom: App-library-cards-promotion.test.ts, settings-live-opening.test.ts, PaletteEditor-first-symbol-select.test.ts, and CardSetEditor-name-and-destructive-style.test.ts.
- One missing-template/render-function warning from the nested recursive RegistryEditor mount in settings-registry-geometry.test.ts.
- Twenty Node experimental localStorage warnings (plus their twenty trace-hint lines), caused by reading globalThis.localStorage in tests/setup.ts.
- Sixty-three [nncache-session] parent prewarm skipped: no-parent INFO messages. The no-parent case is an explicit ordinary disposition.
- Network-refusal / suggestion-calibration output from App-mounting tests that replace fetch with a rejected promise. This requires owner-level handling; it must not be hidden globally.

The run's test summary is evidence that the suite passed, not evidence that these emissions are harmless.

## Scope constraints

- Keep Vue I18n missingWarn and fallbackWarn enabled. Do not blanket-mute console methods, use global reporter filters, or add regex allowlists.
- Preserve real API/network error surfacing in production. Test fixtures should either provide successful typed dependencies when testing unrelated boot/layout behavior or explicitly capture and assert a negative-path diagnostic when testing offline behavior.
- Keep the existing runtime-readonly proxy witness; capture its exact warning and assert the rejected write.
- Install jsdom geometry support only in the suites that mount CodeMirror. Do not claim or fabricate real browser layout measurements.
- Retain all useful cache lifecycle diagnostics; remove only the ordinary no-parent INFO event (or otherwise make that normal disposition non-emitting while preserving other skip/failure outcomes).
- No tests, typecheck, lint, or production build have been run by the authoring environment. The maintainer will run the commands below after pulling the branch.

## Maintainer verification commands

From frontend/:

```sh
npm run test:run
npx vue-tsc -b
npx eslint .
npm run build
```

The complete configured Vitest suite is the direct acceptance oracle for output ownership. Compare the resulting successful run's diagnostics against the baseline classifications above; unexpected output is still a failure to investigate, not an allowlist candidate.

## Resume here

Complete source attribution for the remaining application/network output and the entire configured Vitest project graph, implement each semantic distinction at its owning boundary, inspect the full diff, then open a PR against main. Do not claim clean output until the full suite's captured logs have been re-audited.

## 2026-12-21 investigation opened

- Created this branch from the then-current main head d72b3965a7433ea791fd7f3c9760c7c3f226bc80; no history was rewritten.
- Fetched and inspected issue #646, its CI run #483, the full frontend-static-checks job log, tests/CLAUDE.md, tests/setup.ts, the affected test owners, and the RegistryEditor / KnobSlider / API / NN-cache source boundaries.
- Confirmed the source-level distinctions documented above. Further implementation and outward attribution are appended below as they are discharged.
