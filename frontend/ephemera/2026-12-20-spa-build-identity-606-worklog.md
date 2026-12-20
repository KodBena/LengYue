# SPA build identity — resumable worklog (#606)

## Resume here

- **Repository:** `KodBena/LengYue`.
- **Branch:** `feat/606-spa-build-identity`.
- **Base:** `main` at merge commit `5aeb2eea108fd5d3d13a08712801fe0739008390` (PR #625 / #619 merge).
- **Implementation commit:** `3f186c4a4c7c0a2544dcd1239bd20062cd7c67c6`.
- **PR:** [#627 — expose exact SPA build identity](https://github.com/KodBena/LengYue/pull/627), open, base `main`; issue [#606](https://github.com/KodBena/LengYue/issues/606) remains open until merge.
- **Related, separate scope:** [#592](https://github.com/KodBena/LengYue/issues/592) proposes a replayable structured operational event log across frontend/backend lifecycles. This change only supplies build provenance so a running SPA can be mapped to source identity; it does not implement #592's event vocabulary, correlation model, sinks, retention, or replay.
- **User-visible surface:** build identity is shown within the production-visible System Diagnostics panel, not the dev-only DebugMenu.
- **Contract:** `BuildIdentity` is a discriminated union: attached branch, detached HEAD, or unavailable metadata. Attached/detached cases carry a validated branded full Git object ID and a `clean | dirty` frontend source-tree state. The parser also requires a separate `GitHeadObservation` (attached full symbolic ref, detached, or unavailable); porcelain marker text is not an attachment discriminant.
- **Capture boundary:** Vite configuration captures `git status --porcelain=v2 --branch --untracked-files=normal -- frontend` and `git symbolic-ref --quiet HEAD` separately at startup, then injects the parsed result into the SPA bundle. The status is deliberately scoped to the frontend source that contributes to this bundle. A symbolic-ref exit status of 1 represents detached HEAD; spawn failures and other non-zero outcomes remain unavailable. The browser does no Git lookup.
- **Changed source:** `frontend/vite.config.ts`, `frontend/src/types/build-identity.ts`, `frontend/src/config/build-identity.ts`, `frontend/src/types.ts`, `frontend/src/components/chrome/BuildIdentityReadout.vue`, `frontend/src/components/chrome/SystemLogPanel.vue`, `frontend/tests/unit/config/build-identity.test.ts`, four locale catalogs, `frontend/FILES.md`, and `FEATURES.md`.
- **Current verification:** locale JSON syntax was parsed during authoring. The pure parser tests now combine porcelain-v2 fixtures with independent symbolic-HEAD observations, including valid `(detached)`, `(initial)`, and `(unknown)` branch names, unresolved/mismatched `(unknown)`, detached agreement, non-branch symbolic refs, malformed inputs, unavailable command results, and 40-/64-hex object IDs. Hosted frontend CI is pending on the final remediation head; no local typecheck, lint, test, or production build is claimed.
- **Remaining:** inspect the exact final-head Actions result, address any CI failures by correcting the underlying contract, update PR verification text, and keep #606 open until PR #627 is merged. This worklog commit itself advances the branch head and must be included in the CI-verified head.
- **Administrative limitation:** this GitHub-only tool surface does not expose a repository shell or `./autoharn led`; therefore no local execution or work-status ledger mutation is claimed.

## ADR-0000 defect-class disposition

**(a) Generalized class.** A runnable frontend artifact has no self-describing, machine-readable source identity. The deployment/runtime can therefore be detached from a trustworthy source revision or working-tree condition, and a user/operator cannot map observed behavior or a captured trace to the code that produced it. The issue's concrete omission (branch and commit are not visible in the SPA) is one instance of the broader build-provenance absence class.

**Type/typing answer.** `BuildIdentity` makes the epistemically distinct cases non-interchangeable:
- `{ kind: 'branch'; branch; commit; workingTree }` for a named branch;
- `{ kind: 'detached'; commit; workingTree }` for detached HEAD;
- `{ kind: 'unavailable'; reason }` when Git metadata cannot be obtained or is incomplete.

`GitCommitSha` is branded and minted only after validating a full SHA-1 or SHA-256 object ID. Callers must discriminate on `kind`; an unavailable build cannot accidentally render an empty/guessed branch or a fabricated hash. The parser is the single boundary from Git's porcelain-v2 output into the domain union. Vite captures the result at build/dev-server startup and embeds it as a static value; runtime UI consumes that value and never attempts to infer Git state itself.

**(b) Operational lapse.** Vite's build configuration did not inject repository identity into the SPA. The normal-user diagnostics surface consequently had no provenance to display. The existing DebugMenu was not suitable because it is explicitly development-only; the existing System Diagnostics/System Log surface is production-visible and user-toggleable, so the readout belongs there.

## Source survey and boundary decisions

Surveyed base `main` at `5aeb2eea108fd5d3d13a08712801fe0739008390`:

- `frontend/src/config/env.ts` centralizes Vite `VITE_*` environment variables. No new environment variable is introduced: the source of truth is the Git checkout at Vite startup, not a user-configurable string.
- `frontend/vite.config.ts` is the build configuration boundary and already runs in Node; it is the only module that executes Git for this feature.
- `frontend/src/components/chrome/DebugMenu.vue` is development-build-only and explicitly unsuitable for a normal-user identity affordance.
- `frontend/src/components/chrome/SystemLogPanel.vue` is the production-visible diagnostics surface, paired with `SystemLogToggle.vue`; the readout is mounted within that panel.
- Existing frontend source uses branded types and discriminated unions. The new `BuildIdentity` follows that type vocabulary; no generic string sentinel is introduced for detached/unavailable cases.
- `frontend/.env.example` has no build-identity override. No environment override was needed or added; an override would risk presenting a value not attested by the actual source tree.
- Search results for `import.meta.env`, Vite `define`, `DebugMenu`, `SystemLog`, and build/version symbols showed no existing SPA Git branch/commit identity provider or display surface.
- #592 was read and explicitly kept separate. Its broader operational event log should consume build identity as context in its own design, not be conflated with this UI capability.

## Chronological record

- **2026-12-20 — predecessor closure.** Merged PR #625 into `main` with a merge commit (no squash/rebase/force update); merge commit `5aeb2eea108fd5d3d13a08712801fe0739008390`. GitHub automatically closed #619. This exact merge commit is the base of #606's branch.
- **2026-12-20 — issue selection and investigation.** Read #606 and its relationship to #592. Inspected Vite configuration, the centralized env boundary, System Diagnostics/System Log, the dev-only DebugMenu, locale catalogs, source-file map, feature tour, and test guidance.
- **2026-12-20 — branch creation.** Created `feat/606-spa-build-identity` from `main` at `5aeb2eea108fd5d3d13a08712801fe0739008390`.
- **2026-12-20 — implementation.** Commit `3f186c4a4c7c0a2544dcd1239bd20062cd7c67c6` added the typed build-identity contract/parser, Vite metadata capture/injection, normal-user diagnostics readout, six parser tests, locale entries, file-map entry, and feature-tour update.
- **2026-12-20 — PR opened.** [PR #627](https://github.com/KodBena/LengYue/pull/627) opened against `main`; it explicitly says #592 remains separate.
- **2026-12-20 — worklog checkpoint.** This retrospective worklog is being added after the implementation commit because the cost/reconstruction requirement was identified after substantive code work. It records that ordering honestly rather than claiming the log preceded implementation. The worklog's own commit must be included in final-head CI verification.

## Documentation disposition

- `FEATURES.md` updated because the diagnostics surface now exposes an additional user-visible capability.
- `frontend/FILES.md` updated for the two new TypeScript modules and the new Vue component.
- `frontend/src/types.ts` re-exports the new build identity types from the leaf type module.
- All four existing locale catalogs received the same eight keys; English is complete and translations were added for Japanese, Korean, and Simplified Chinese.
- No backend or proxy files were touched. No cross-project dispatch was required.
- The worklog is under `frontend/ephemera/`; this directory is not a doc-graph node set member in the current repository, so it adds no documentation-graph node.

## Verification record

- **Authored tests:** `frontend/tests/unit/config/build-identity.test.ts` uses representative porcelain-v2 payloads paired with typed symbolic-HEAD observations. Tests do not invoke Git or depend on a working repository; they exercise the pure validating parser and its requirement that independent observations agree.
- **Locale validation:** all four modified locale files parsed successfully as JSON during authoring.
- **Not run locally:** no repository checkout, package runtime, or shell is available in this execution. Do not claim a local `npm run test:run`, `npx vue-tsc -b`, `npx eslint .`, or `npm run build`.
- **Hosted gate:** report the exact workflow URL and final head SHA after `frontend-static-ci` has completed. It runs both VM regressions, request-counter contract, full configured Vitest suite, typecheck, lint, and production build.
- **Work-status ledger:** `./autoharn led` could not be invoked through the connected tool surface; no ledger update is claimed.

## Review remediation — 2026-12-20

PR review identified that porcelain `branch.head` marker strings are not a sound HEAD-state discriminator because legal branch names can equal them. The implementation now obtains `git symbolic-ref --quiet HEAD` independently and translates its result into the closed `GitHeadObservation` union: attached with the full symbolic ref, detached, or unavailable.

The parser accepts an attached identity only when the symbolic ref is under `refs/heads/` and its branch suffix exactly matches porcelain's reported head. It accepts detached only when the independent observation is detached and porcelain reports `(detached)`. Every disagreement, malformed ref, non-branch symbolic target, or unresolved marker is unavailable; there is no porcelain-only compatibility parser.

Regression cases prove that attached branches literally named `(detached)`, `(initial)`, and `(unknown)` remain identifiable from their symbolic refs, while `(unknown)` without corroborating identity remains unavailable.

The full hosted frontend gate must pass on the final branch head; its exact run and head are recorded in PR #627. No local execution is claimed.

License: Public Domain (The Unlicense).
