/// <reference types="vitest/config" />
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { parseBuildIdentityFromGitObservation } from './src/types/build-identity';
import type { GitHeadObservation } from './src/types/build-identity';
import vue from '@vitejs/plugin-vue';
import { VITEST_PROJECT_NAMES } from './scripts/vitest-project-names.ts';

// Capture the exact source identity once, when Vite starts building the SPA.
// A detached checkout remains detached; a source archive without Git metadata
// becomes explicitly unavailable. Dirty state is scoped to frontend/ because
// only that subtree contributes to this bundle.
const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));

function runGit(args: string[]) {
  return spawnSync('git', args, { cwd: repositoryRoot, encoding: 'utf8' });
}

function readFrontendGitStatus(): string | null {
  const result = runGit([
    'status',
    '--porcelain=v2',
    '--branch',
    '--untracked-files=normal',
    '--',
    'frontend',
  ]);
  return result.error === undefined && result.status === 0 ? result.stdout : null;
}

function readGitHeadObservation(): GitHeadObservation {
  const result = runGit(['symbolic-ref', '--quiet', 'HEAD']);
  if (result.error !== undefined) {
    return { kind: 'unavailable' };
  }
  // symbolic-ref --quiet exits 1 when HEAD is not symbolic (detached).
  // Other non-zero outcomes indicate an execution/repository failure.
  if (result.status === 1) {
    return { kind: 'detached' };
  }
  if (result.status !== 0) {
    return { kind: 'unavailable' };
  }

  // Git prints one terminating line ending; do not trim the ref itself.
  const symbolicRef = result.stdout.replace(/\r?\n$/, '');
  return { kind: 'attached', symbolicRef };
}

const buildIdentity = parseBuildIdentityFromGitObservation(
  readFrontendGitStatus(),
  readGitHeadObservation(),
);

// Tauri sets this env var when it invokes `beforeDevCommand` /
// `beforeBuildCommand` (see `src-tauri/tauri.conf.json`). Used below to
// keep the dev server's port matching `tauri.conf.json`'s `build.devUrl`
// (`http://localhost:5173`) and to stop Vite from watching the Rust
// build's own output directory.
const isTauri = !!process.env.TAURI_ENV_PLATFORM;

export default defineConfig({
  plugins: [vue()],
  // Vitest configuration. The `<reference types="vitest/config" />`
  // directive at the top of this file widens the typings on
  // `defineConfig` so the `test` field type-checks. Tests live under
  // `tests/`; the tree mirrors `backend/tests/` (unit / integration /
  // fakes) so contributors moving between subprojects find the same
  // shape.
  // clearScreen: false — Tauri's own CLI output interleaves with Vite's
  // dev-server logs in the same terminal; Vite clearing the screen would
  // hide Tauri/Rust compiler output that arrived just before it.
  clearScreen: false,
  server: {
    host: '0.0.0.0',
    // strictPort: fail rather than silently move to another port when
    // running under Tauri — `tauri.conf.json`'s `build.devUrl` is a
    // fixed URL the desktop shell navigates to, not a pattern it
    // searches for.
    strictPort: isTauri,
    watch: {
      // Never trigger a Vite HMR reload for changes under the Rust
      // project (its own `target/` build output churns constantly).
      ignored: ['**/src-tauri/**'],
    },
  },
  resolve: {
    alias: {
      // Alias Node's internal buffer to the npm package
      buffer: 'buffer/',
    }
  },
  define: {
    // Build provenance is captured at Vite startup, never inferred at runtime.
    __LENGYUE_BUILD_IDENTITY__: JSON.stringify(buildIdentity),
    // Provide a global window reference for Sabaki
    global: 'globalThis',
  },
  // Vitest configuration. The `<reference types="vitest/config" />`
  // directive at the top of this file widens the typings on
  // `defineConfig` so the `test` field type-checks. Tests live under
  // `tests/`; the tree mirrors `backend/tests/` (unit / integration /
  // fakes) so contributors moving between subprojects find the same
  // shape.
  // Test subject scope (unit vs integration vs E2E) and host environment
  // are separate axes. Unit tests default to Node; only DOM-dependent unit
  // contracts opt back into jsdom with a file directive. Integration tests
  // retain jsdom. Project include patterns are disjoint and exhaustive over
  // tests/**/*.test.ts.
  test: {
    // Pool choice changes worker mechanics, not the test isolation contract.
    pool: 'threads',
    isolate: true,
    globals: false,
    setupFiles: ['./tests/setup.ts'],
    css: false,
    projects: [
      {
        test: {
          name: VITEST_PROJECT_NAMES.unit,
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
          // Vitest Doctor (2026-12-03) measured 4.74s vs 9.63s with isolation
          // and passed both shuffled shared-state validation runs. Keep this
          // override scoped to unit-node; integration and E2E stay isolated.
          isolate: false,
        },
      },
      {
        test: {
          name: VITEST_PROJECT_NAMES.integration,
          include: ['tests/integration/**/*.test.ts'],
          environment: 'jsdom',
          // After the User Timing capability correction, integration Doctor
          // measured 11.93s for vmThreads vs 48.45s for isolated threads.
          // The focused DebugMenu reproducer is clean under both VM pools.
          // vmThreads supplies a fresh VM context per file; keep isolate=true.
          pool: 'vmThreads',
        },
      },
      {
        test: {
          name: VITEST_PROJECT_NAMES.e2e,
          include: ['tests/e2e/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  }
});
