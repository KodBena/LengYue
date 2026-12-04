/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VITEST_PROJECT_NAMES } from './scripts/vitest-project-names.ts';

// Tauri sets this env var when it invokes `beforeDevCommand` /
// `beforeBuildCommand` (see `src-tauri/tauri.conf.json`). Used below to
// keep the dev server's port matching `tauri.conf.json`'s `build.devUrl`
// (`http://localhost:5173`) and to stop Vite from watching the Rust
// build's own output directory.
const isTauri = !!process.env.TAURI_ENV_PLATFORM;

export default defineConfig({
  plugins: [vue()],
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
    // Provide a global window reference for Sabaki
    global: 'globalThis',
  },
  // Vitest configuration. The `<reference types="vitest/config" />`
  // directive at the top of this file widens the typings on
  // `defineConfig` so the `test` field type-checks. Tests live under
  // `tests/`; the tree mirrors `backend/tests/` (unit / integration /
  // fakes) so contributors moving between subprojects find the same
  // shape.
  test: {
    // Pool choice changes worker mechanics, not the test isolation contract.
    pool: 'threads',
    isolate: true,
    globals: false,
    setupFiles: ['./tests/setup.ts'],
    css: false,
    // Test subject scope (unit vs integration vs E2E) and host environment
    // are separate axes. Unit tests default to Node; only DOM-dependent unit
    // contracts opt back into jsdom with a file directive. Integration tests
    // retain jsdom. Project include patterns are disjoint and exhaustive over
    // tests/**/*.test.ts.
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
