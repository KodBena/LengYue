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

After installing the root frontend dependencies, install this isolated
compiler once with:

```sh
npm run typecheck:install
npm run typecheck
```

The two lockfiles are independent so the stable integrations can retain their
declared compiler API while the RC is evaluated on the TypeScript projects it
can currently check without the Vue mapper.
