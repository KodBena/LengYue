# Issue #645 — Intlify dependency binding across VM teardown

- **Status:** implementation in progress; local execution delegated to the maintainer.
- **Branch:** `bugfix/645-intlify-vm-teardown`
- **Base:** `main` at `f50423a009cfcf59802ffd7c5e01820788acb8de` (2026-12-21).
- **Canonical trigger:** [#645](https://github.com/KodBena/LengYue/issues/645).
- **Generalized dependency-binding record:** [#657](https://github.com/KodBena/LengYue/issues/657).

## Disposition before implementation

### Rule 2(a): type / contract

The dependency feature flags must be compile-time boolean literals in every relevant build/test module. The @intlify/core-base runtime module must belong to Vite's transformed module graph in the integration VM project; a define that never reaches an externalized native module does not satisfy the contract. The regression witness must exercise a late continuation after a prior file's VM has been torn down.

### Rule 2(b): operational lapse

The build/test boundary had no verified owner for Vue I18n's compiler feature-flag contract. Vitest externalization could leave the dependency module outside Vite's define transform, and no retained cross-file VM teardown witness forced deferred translation to execute after the per-file global strip.

### Structural scope

This change targets the #645 dependency-binding instance and the #657 environment-binding class: explicit compile-time flags, explicit inlining of the relevant Intlify modules in the VM integration test project, and a deterministic two-file vmThreads witness. The other defects linked from #645 remain separate and are not absorbed here:

- #658 — application-owned deferred-effect lifetime authority.
- #659 — exception-closed failure paths for detached asynchronous effects.
- #660 — workspace-reset invalidation of pending hash fills.
- #661 — review-session translated failure after VM teardown.

The outward-survey boundary follows the named candidate table in #657. This work does not claim a new full-repository dependency-flag census; candidates that #657 records as unexamined remain unexamined.

## Evidence and implementation constraints

- The trigger is the bare read of __INTLIFY_DROP_MESSAGE_COMPILER__ in @intlify/core-base after Vue I18n has installed a realm-global property.
- Vitest v5.1.2's vmThreads worker captures the context's initial keys before test-module execution and calls stripDisposedContext in per-file teardown. The pinned implementation is in https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/runtime/workers/vm.ts and https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/runtime/vm/utils.ts.
- server.deps.inline is the Vitest 5.1.2 module-runner boundary that causes selected dependency modules to be transformed by Vite; externalized dependencies bypass the transforms. The implementation must prove this with the retained witness, not assume the setting is effective.
- The frontend's real i18n configuration uses Vue I18n Composition API mode (legacy: false). The compiler must remain available (__INTLIFY_DROP_MESSAGE_COMPILER__ = false) because catalog message strings are compiled at runtime.

## Verification ownership

The authoring environment can edit repository files and inspect diffs, but does not have a local checkout or a runnable frontend dependency installation. The maintainer will run the branch's focused witness, complete configured Vitest suite, typecheck, lint, and production build. No test result will be represented as passed until the maintainer supplies it.

## Maintainer verification commands

From `frontend/` after installing the locked dependencies:

```sh
npm run test:run -- --project integration-vm-teardown
npm run test:run
npx vue-tsc -b
npx eslint .
npm run build
```

The focused command is the direct reproducer; the full suite includes the
project as well. The production build repeats the TypeScript build step; the
separate `vue-tsc -b` command matches the standalone CI check. These commands
have not been run by the authoring environment.

## Resume here

Implement the Vite compile-time flags and test dependency transformation, add the deterministic two-file witness under a dedicated VM integration project with enforced file order and one worker, update the project-name/benchmark/docs SSOT, then create a reviewable PR against main. Do not modify the hash-fill lifetime or detached-promise implementation here; those belong to #658/#659/#660.


## 2026-12-21 implementation authored

### Runtime/build contract

- `frontend/vite.config.ts` now owns the Vue I18n / Intlify feature flags as boolean literals: full install enabled, legacy API disabled to match `src/i18n/index.ts`, message compiler retained, production devtools disabled.
- The existing `integration` project and new `integration-vm-teardown` project inline `vue-i18n` and `@intlify/core-base` through Vitest's `server.deps.inline`. This is the boundary that ensures those dependency modules reach Vite's transforms instead of being executed as native externalized dependencies.
- The dedicated project uses `vmThreads`, a root custom sequencer that changes only the relative order of the two named witness files, and `fileParallelism: false`.

### Deterministic witness

- `01-arm-deferred-translation.test.ts` creates a pending rejected-request promise. Its rejection continuation records whether a sentinel added to that file's VM global has been stripped, then translates through a real `vue-i18n` Composer with a string message.
- `02-reject-after-vm-teardown.test.ts` starts a host-realm Node timer in the subsequent file and rejects the first file's pending promise. The test expects the old continuation to observe the stripped sentinel and still produce the translated message.
- The witness uses no random delay or backend request. The teardown boundary is established by the runner's file order and the actual per-file VM teardown; the host timer merely triggers the already-pending continuation from the next file.

### Scope and current verification state

- No changes were made to `useNodePositionHashes.ts`, workspace-reset invalidation, or detached async failure handling. Those are the separately tracked #658/#659/#660 classes, not prerequisites for proving the #645 dependency-binding correction.
- Updated the canonical Vitest project vocabulary, benchmark selection contract/test, frontend contributor docs, and test-authoring guidance so the special project is discoverable and its ordering requirements are explicit.
- Authoring-time review only. The repository checkout and test runtime are not available in this execution environment; the maintainer must run the commands listed in the PR before the change can be considered verified.


## 2026-12-21 CI finding and correction

The first hosted run executed the two-file witness in the intended order. File 1 passed; file 2 resumed its continuation after teardown and reproduced the original
`ReferenceError: __INTLIFY_DROP_MESSAGE_COMPILER__ is not defined`. The existing
VM-pool controls earlier in the workflow passed.

The failure identified a mistaken assumption in the first implementation:
Vitest 5.1.2's `deleteDefineConfig` consumes simple Vite `define` entries as
per-file runtime globals, assigning them to `globalThis` rather than leaving
them as compile-time substitutions. Its VM teardown then removes those
properties. That is the same lifetime hazard as the original runtime-installed
Intlify global, so a Vite `define` map alone cannot prove the required
contract in Vitest.

The branch now adds a pre-transform Vite plugin for the `vue-i18n` and
`@intlify/core-base` modules. It uses Vite's exported
`transformWithOxc` with the feature-flag values rendered as boolean
expressions, so matching identifiers are replaced in the dependency source
before it enters the VM module runner. The normal Vite `define` values remain
the production-build contract. The two packages remain explicitly inlined so
the transform is not bypassed by native externalization.

The corrected branch has not yet been verified by a subsequent CI run.


## 2026-12-21 full-suite scheduling constraint

After the Oxc change, the focused witness passed under CI: both files ran in the
required order, the second file observed the first VM's sentinel had been
stripped, and translation completed without the Intlify ReferenceError.

The full configured suite then found a project-level Vitest scheduling
constraint before running tests: projects with different resolved
`maxWorkers` cannot share the same `sequence.groupOrder`. The dedicated
witness has `fileParallelism: false` (therefore one worker), while the ordinary
integration project retains its existing concurrency. The witness now has
`sequence.groupOrder: 1`, separating its single-worker scheduling group
without changing the existing integration pool or worker policy. A subsequent
full-suite run is required to verify this correction.


## 2026-12-21 hosted verification complete

**GitHub Actions:** `frontend-static-ci`, run [#512](https://github.com/KodBena/LengYue/actions/runs/50770002546), head
`af936b3cf9e3419cc8bf7fd5a75f5b3185c8af74`, completed successfully.

All steps passed:

- VM User Timing regression — vmThreads.
- VM User Timing regression — vmForks.
- Request-counter signal contract.
- Focused Intlify VM teardown witness: 2 files, 2 tests passed.
- Full configured Vitest suite.
- Typecheck.
- Lint.
- Production build.

The focused witness verifies both sides of the contract: the continuation resumes after Vitest has stripped the first file's VM sentinel, and the message compiler still translates successfully because the Intlify dependency source contains compile-time boolean literals rather than reads from teardown-sensitive globals.

The full-suite run also verifies the dedicated project's distinct `sequence.groupOrder` is compatible with the existing multi-project worker configuration.

**Maintainer-local verification remains outstanding by design.** The authoring environment did not execute a local checkout. The maintainer should pull the branch and run the commands above before merging; the hosted CI result is not being represented as a substitute for that local review.
