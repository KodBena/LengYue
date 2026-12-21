/// <reference types="vitest/config" />
import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, transformWithOxc, type Plugin } from 'vite';
import { BaseSequencer } from 'vitest/node';
import { parseBuildIdentityFromGitObservation } from './src/types/build-identity.ts';
import type { GitHeadObservation } from './src/types/build-identity';
import vue from '@vitejs/plugin-vue';
import { VITEST_PROJECT_NAMES } from './scripts/vitest-project-names.ts';

const intlifyVmDependencies = ['vue-i18n', '@intlify/core-base'];

const intlifyFeatureFlags = {
  __VUE_I18N_FULL_INSTALL__: true,
  __VUE_I18N_LEGACY_API__: false,
  __INTLIFY_DROP_MESSAGE_COMPILER__: false,
  __INTLIFY_PROD_DEVTOOLS__: false,
} as const satisfies Record<string, boolean>;

const intlifyTransformDefines = Object.fromEntries(
  Object.entries(intlifyFeatureFlags).map(([name, value]) => [name, String(value)]),
);

const intlifyFeatureFlagPlugin: Plugin = {
  name: 'lengyue:intlify-feature-flags',
  enforce: 'pre',
  async transform(code, id) {
    const normalizedId = id.replaceAll('\\', '/');
    const isIntlifyDependency =
      normalizedId.includes('/node_modules/vue-i18n/') ||
      normalizedId.includes('/node_modules/@intlify/core-base/');

    if (!isIntlifyDependency) return null;

    // Vitest turns top-level Vite define values into globals assigned per VM
    // file. Those globals are stripped at teardown, so deferred continuations
    // cannot safely read them. Replace the flags in dependency source itself
    // with boolean literals; retain Vite's normal define for production builds.
    const transformed = await transformWithOxc(code, id, {
      define: intlifyTransformDefines,
    });
    return { code: transformed.code, map: transformed.map };
  },
};

type TestSpecification = Parameters<BaseSequencer['sort']>[0][number];

const vmTeardownWitnessRanks = new Map<string, number>([
  ['01-arm-deferred-translation.test.ts', 0],
  ['02-reject-after-vm-teardown.test.ts', 1],
]);

function vmTeardownWitnessRank(specification: TestSpecification): number | undefined {
  return vmTeardownWitnessRanks.get(basename(specification.moduleId));
}

class VmTeardownWitnessSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const sorted = await super.sort(files);
    const selectedWitnessFiles = sorted.filter(
      specification => vmTeardownWitnessRank(specification) !== undefined,
    );
    if (selectedWitnessFiles.length === 0) return sorted;
    if (selectedWitnessFiles.length !== vmTeardownWitnessRanks.size) {
      throw new Error(
        `Expected ${vmTeardownWitnessRanks.size} VM teardown witness files, ` +
          `but Vitest selected ${selectedWitnessFiles.length}. Run the complete project.`,
      );
    }

    const orderedWitnessFiles = selectedWitnessFiles.sort((left, right) => {
      const leftRank = vmTeardownWitnessRank(left);
      const rightRank = vmTeardownWitnessRank(right);
      if (leftRank === undefined || rightRank === undefined) {
        throw new Error('VM teardown witness rank disappeared during sorting.');
      }
      return leftRank - rightRank;
    });

    let witnessIndex = 0;
    return sorted.map(specification => {
      if (vmTeardownWitnessRank(specification) === undefined) return specification;
      const ordered = orderedWitnessFiles[witnessIndex];
      if (ordered === undefined) {
        throw new Error('VM teardown witness ordering produced an incomplete file set.');
      }
      witnessIndex += 1;
      return ordered;
    });
  }
}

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
  plugins: [vue(), intlifyFeatureFlagPlugin],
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
    // Intlify's runtime modules read these names as bare identifiers. Own the
    // feature-flag contract as compile-time boolean literals so it survives
    // Vitest's per-file VM-global cleanup. Keep the message compiler enabled:
    // this application ships string catalogs and compiles them at runtime.
    ...intlifyFeatureFlags,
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
  // tests/**/*.test.ts. The VM teardown witness is a separate project because
  // its cross-file order and single-worker execution are part of the proof.
  test: {
    sequence: {
      sequencer: VmTeardownWitnessSequencer,
    },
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
          server: {
            deps: { inline: intlifyVmDependencies },
          },
        },
      },
      {
        test: {
          name: VITEST_PROJECT_NAMES.vmTeardown,
          include: [
            'tests/vm-teardown-witness/01-arm-deferred-translation.test.ts',
            'tests/vm-teardown-witness/02-reject-after-vm-teardown.test.ts',
          ],
          environment: 'jsdom',
          pool: 'vmThreads',
          // This pair must stay in one worker: file one leaves a continuation
          // pending, and file two rejects it only after file one's VM teardown.
          fileParallelism: false,
          // A single-worker project forms a separate scheduling group from
          // integration, whose worker count is intentionally left unconstrained.
          sequence: { groupOrder: 1 },
          server: {
            deps: { inline: intlifyVmDependencies },
          },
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
