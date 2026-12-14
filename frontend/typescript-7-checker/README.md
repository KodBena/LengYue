# TypeScript 7.1 RC checker

This isolated toolchain installs the TypeScript 7.1.1 Release Candidate and runs
its native compiler over the frontend's ordinary TypeScript application and
Node/tooling projects.

The `.vue` SFCs are deliberately excluded from this RC project. The current
`@vue/content-mapper@4.0.0-alpha.0` declares a TypeScript peer range of
`>=7.1.0-beta`, but npm's prerelease-aware peer resolution rejects
`7.1.1-rc`. This branch does not bypass or rewrite that peer contract.
Vue SFC/template checking therefore remains on the existing `vue-tsc`
toolchain (TypeScript 5.9.3) until Vue's mapper publishes a peer range that
accepts the RC.

Both TS 7 project configurations set `rootDir` to the parent frontend
directory explicitly. TypeScript 7 defaults `rootDir` to the directory
containing each config; without the override, the included parent-directory
source files would be outside the configured root.

The TS 7 projects target `ES2026` and use the matching `ES2026` library
definitions. The application project retains the DOM and DOM.Iterable
libraries. This affects compiler checking and available declarations only:
Vite still controls emitted browser JavaScript, and this does not add
polyfills or guarantee that the deployed browser or Tauri webview implements
every ES2026 API.

After installing the root frontend dependencies, install this isolated
compiler once with:

```sh
npm run typecheck:install
npm run typecheck
```

The checker invokes its own `node_modules/typescript/bin/tsc` path directly.
A missing nested install therefore fails loudly instead of resolving the
root TypeScript 5.9 compiler through npm's inherited executable search path.
CI installs this nested lockfile and runs the same aggregate typecheck.
The root `vue-tsc` project still includes `.ts` / `.tsx` sources alongside
`.vue` files, so the aggregate deliberately checks ordinary TypeScript with
both compilers. Time the isolated TS 7 command separately when evaluating
native compiler performance.

The two lockfiles are independent so the stable integrations can retain their
declared compiler API while the RC is evaluated on the TypeScript projects it
can currently check without the Vue mapper.

This is an isolated compiler experiment only. The production migration
disposition and the coordinated Vue / ESLint migration gates are recorded in
[`docs/notes/typescript-7-toolchain-readiness-2026-12-02.md`](../../docs/notes/typescript-7-toolchain-readiness-2026-12-02.md);
they remain in force.
