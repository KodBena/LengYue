# TypeScript 7 toolchain readiness

**Assessment date:** 2026-12-02  
**Disposition:** Defer the TypeScript 7 migration; retain the current TypeScript 5.9 toolchain until the TypeScript 7.1 integrations have stable, compatible releases. Revisit as a coordinated migration, not as an isolated compiler-version bump.

## Current LengYue baseline

The frontend currently declares:

- `typescript ~5.9.3`
- `vue-tsc ^3.2.5`, with the production build invoking `vue-tsc -b && vite build`
- `@typescript-eslint/parser` and `@typescript-eslint/eslint-plugin ^8.74.0`

The Dependabot update in [PR #510](https://github.com/KodBena/LengYue/pull/510) changes the compiler directly to TypeScript 7.0.2 without migrating either compiler consumer.

On the rebased PR head (`124f19b19e94336dd9f476618490a4830a7aabcd`), `frontend-static-ci` fails during `npm ci`. The current `@typescript-eslint/eslint-plugin@8.74.0` peer contract is `typescript >=4.8.4 <6.1.0`; TypeScript 7.0.2 is outside it. The current Volar/`vue-tsc` path also depends on the legacy compiler API and does not become TypeScript-7-compatible merely by getting past npm's first peer-dependency error. Typecheck, lint and build do not run in that CI attempt.

This is a dependency-contract mismatch, not a reason to bypass peer resolution. Do not use `--force`, `--legacy-peer-deps`, or an override to make this proposed graph install: doing so would remove the resolver's warning without establishing that the tools can operate correctly.

## Vue Language Tools v4 alpha reviewed

The upstream proposal considered is [vuejs/language-tools#6170 — feat: content mapper (v4 alpha)](https://github.com/vuejs/language-tools/pull/6170).

Snapshot on 2026-12-02:

- The pull request is still open and marked **Draft**.
- Its automated release comment reports `4.0.0-alpha.7` published to npm under the `alpha` dist-tag on 2026-12-02.
- The proposed v4 line requires TypeScript 7.1; its quick start uses `typescript@beta`, `@vue/content-mapper`, and `tsc --runExternalCode`.
- The PR states that its repository builds, lints and runs the content-mapper tests against TypeScript 7.1 beta without installing classic TypeScript. This is meaningful evidence that the native integration is being exercised, but it is evidence about the alpha branch and its own test workspace, not a stable LengYue migration.

### Architectural significance

This is not a drop-in `vue-tsc` upgrade. The proposal moves Vue's type-checking integration into TypeScript's native Content Mapper mechanism:

- `vue-tsc` is removed; the proposed CLI path is `tsc --runExternalCode`.
- Projects declare `contentMappers` in tsconfig, with Vue compiler options under each mapper's `options`; the former top-level `vueCompilerOptions` configuration is no longer read.
- The Vue language server consumes the TypeScript 7.1 language-server API and its span maps instead of the previous generated-virtual-file/classic-compiler arrangement.
- Editor clients must forward the TypeScript API session to the TypeScript 7.1 language server. There is no fallback in the proposal, and the old `@vue/typescript-plugin` is removed.
- `vue-component-meta` and Vue language-plugin extension points also undergo substantial API changes.

The proposal records known regressions or unfinished work, including unavailable formatting/folding/selection/outline features for embedded Vue TypeScript, rename behaviour for same-name shorthands, path-mapped definition resolution, and other TypeScript API gaps. It also lists remaining work in the language-tools submodules and CSS Content Mapper ecosystem. The alpha's tests passing therefore must not be interpreted as feature parity or production readiness.

### Relevance to LengYue

LengYue's current build contract explicitly calls `vue-tsc -b`. Adopting this v4 direction would require a deliberate migration of the build command, tsconfig shape, and potentially editor integration—not merely changing the TypeScript package version. The fact that the alpha can run without classic TypeScript is encouraging: it demonstrates a credible native TypeScript 7.1 path rather than indefinite dependence on the old compiler API. It does not make TypeScript 7.0.2, the current stable Vue toolchain, and this v4 alpha interchangeable.

## Migration gates

Revisit TypeScript 7 when all of the following are true:

1. TypeScript 7.1 is available as a stable release with the Content Mapper / language-server APIs the integrations require.
2. Vue Language Tools publishes stable packages for the v4 architecture, with migration guidance and a sufficiently complete feature set for the project. Confirm specifically that the `vue-tsc -b` replacement preserves the build/type-check contract LengYue needs.
3. The TypeScript-aware ESLint integration has a stable, documented TypeScript 7 backend compatible with the project's ESLint configuration. Do not infer this from an optional peer dependency or experimental backend alone.
4. The complete dependency graph installs under ordinary `npm ci`, and the project's typecheck, lint, production build and normal tests pass. Review behavioural/editor regressions separately; green installation is not compatibility proof.

When these gates are met, perform the compiler, Vue language-tools, and TypeScript-ESLint changes together on a dedicated branch and validate the resulting toolchain as one system.

TypeScript 6.0 is a possible interim upgrade because it is within the current TypeScript-ESLint peer range, but it is a separate migration decision and has not been evaluated by this note. No TypeScript 7 alpha or beta dependency is approved for the current frontend baseline.


## Addendum: isolated TS 7.1 RC experiment (2026-12-14)

The migration disposition above is unchanged: **do not move the production
frontend toolchain to TypeScript 7 yet**. This branch is a deliberately
narrow experiment with the native compiler, not a declaration that the Vue
and ESLint integrations have passed the migration gates.

### Compatibility snapshot

- TypeScript 7.1 was announced as a Release Candidate on 2026-12-04; it is
  not yet the stable release required by gate 1.
- Vue's content-mapper v4 proposal
  ([#6170](https://github.com/vuejs/language-tools/pull/6170)) remains open
  and in Draft state as of 2026-12-14 (last updated 2026-12-10). The npm
  package remains an alpha; it is not a stable replacement for the existing
  `vue-tsc` build contract.
- typescript-eslint's native `tsgo` project-service backend remains explicitly
  experimental. Its hardening follow-up
  ([#13151](https://github.com/typescript-eslint/typescript-eslint/issues/13151))
  remained open as of 2026-12-14. The recent `runExternalCode` support
  ([#13174](https://github.com/typescript-eslint/typescript-eslint/pull/13174))
  is useful groundwork for content mappers, not evidence that the full
  LengYue ESLint configuration has a stable TypeScript 7 backend.

Consequently, migration gates 1–3 remain unmet. Gate 4 must also be satisfied
by an actual full-toolchain verification; this experiment does not satisfy it.

### Experiment boundary and changes

Branch: `experiment/typescript-7.1.1-rc`.

The isolated checker evaluates TypeScript 7.1.1 RC over the ordinary
`.ts` / `.tsx` application and Node/tooling projects. It deliberately
does not type-check Vue SFCs or templates. The root TypeScript 5.9.3 install
remains in place for `vue-tsc` and the existing TypeScript-aware ESLint
integration. No peer-dependency bypass or package override is used.

The checker project configs now set `rootDir: ".."` explicitly because
TypeScript 7 changes the default root directory to the directory containing
the config. The isolated TS 7 projects use `target: "ES2026"` and matching
`lib` declarations (plus DOM libraries for the app project). This changes
the compiler's target assumptions and available declarations only; Vite's
emission target is not changed, and no browser or Tauri-webview polyfills are
introduced.

The checker invokes its own nested `typescript/bin/tsc` directly, so a
missing isolated install cannot silently fall back to the root TypeScript
5.9 executable. The frontend static CI workflow now installs both lockfiles,
runs the aggregate `npm run typecheck` (native TS 7 plus Vue's TS 5.9
checker), and invokes the Vite-only build phase separately to avoid
duplicating typechecking. Contributor documentation describes this split.

### Measurement and verification status

No LengYue-specific compiler performance claim is made. Microsoft's TypeScript
7.0 and 7.1 benchmark figures are upstream evidence only; they are not a
substitute for measurements on this repository and its CI hardware.

For a valid comparison, capture baseline and branch typecheck wall time and
peak RSS on the same Node 26 host, separating the TS 7 `.ts` / `.tsx`
check from the `vue-tsc` SFC check. Compare clean and warm incremental runs,
repeat enough times to report medians, and test the native checker worker
counts (including `--checkers 1` and the default) without changing the
project's source set. Keep the aggregate build and Vite build timings
separate. Any performance conclusion must follow ADR-0009 and retain its
measurement artefacts.

For this session, the changed JSON files were parsed and the branch changes
were read back from GitHub after commit. The typecheck, lint, Vitest suite,
and production build were **not** run locally. No CI status is recorded for
the branch head; the workflow is configured for pull requests and pushes to
`main`, not arbitrary feature-branch pushes.

### Revisit

Keep this branch experimental until TypeScript 7.1 is stable, Vue Language
Tools publishes stable content-mapper packages with sufficient SFC/template
feature parity, and typescript-eslint provides a stable native backend
compatible with the project's configuration. Then perform the coordinated
compiler + Vue + ESLint migration as one toolchain change and verify the
complete dependency graph and contributor workflow. Do not treat the
isolated checker passing as approval to remove TypeScript 5.9 from the
production dependency tree.


### TypeScript source overlap in this experiment

The root `frontend/tsconfig.app.json` includes `src/**/*.ts`,
`src/**/*.tsx`, and `src/**/*.vue`. Therefore the experiment's
`npm run typecheck` runs the isolated TypeScript 7 check over `.ts` /
`.tsx`, then the existing TypeScript 5.9 `vue-tsc -b` project checks those
files again as part of the complete app project. This is intentional
cross-version validation while the Vue mapper is not stable. It preserves
the old acceptance surface, but the aggregate typecheck wall time cannot be
read as the native compiler speedup. Measure the isolated TS 7 step and the
Vue/typecheck step separately; only a later unified content-mapper migration
can remove this duplicated compiler pass without reducing coverage.
