/**
 * scripts/vitest-project-names.ts
 *
 * Canonical closed vocabulary for the frontend's Vitest projects. Both the
 * Vite configuration and the benchmark selector consume these values so a
 * renamed or added project cannot silently diverge from benchmark selection.
 *
 * License: Public Domain (The Unlicense)
 */

function defineProjectName<const Name extends string>(name: Name): Name {
  return name;
}

export const VITEST_PROJECT_NAMES = {
  unit: defineProjectName('unit-node'),
  integration: defineProjectName('integration'),
  vmTeardown: defineProjectName('integration-vm-teardown'),
  e2e: defineProjectName('e2e-node'),
};

export type VitestProjectName =
  (typeof VITEST_PROJECT_NAMES)[keyof typeof VITEST_PROJECT_NAMES];
