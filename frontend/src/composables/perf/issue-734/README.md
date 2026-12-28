# Issue #734 runtime scenarios

This directory contains the Issue #734-only SPA workload implementation and its opt-in observation support:

- `keyboardAutorepeatScenario.ts` / `keyboardAutorepeatPass.ts`: synthetic keyboard stimulus and separate delivered, claimed, invoked and cursor-path witnesses.
- `treeExpandCollapseScenario.ts`: repeated rendered fork expansion/collapse workload.
- `keyboardTreeScenarioSupport.ts`: shared fixture, board lease, timing and cleanup contract.
- `treeScreenWitness.ts` / `tree-layout-witness.ts`: read-only DOM/engine structural and visibility witnesses.
- `keybinding-dispatch-observation.ts`: opt-in registry claim / handler invocation observer.
- `issue734Failure.ts`: typed scenario failure boundary.
- `keyboardTreeInteraction.ts`: registry-facing exports.

The dev-only scenario registry imports this directory. The modules remain under `src/` because the browser workloads execute in the SPA, but their installation is gated by `import.meta.env.DEV`. Shared production seams such as `useUserIORegistry`, `store/index.ts`, SGF board publication and close-board guarding remain in their normal owner modules; each is listed in `docs/worklog/2026-12-28-issue-734-production-instrumentation-removal-register.md`.

Do not reuse this as a general-purpose performance framework without a separate design and ownership decision. Once the #734 evidence has been archived and this investigation no longer needs to be reproducible, retire this directory together with its registry wiring and the documented shared seams.
