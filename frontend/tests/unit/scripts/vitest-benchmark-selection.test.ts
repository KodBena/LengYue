// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_PROJECT_NAMES,
  parseBenchmarkSelectionArgs,
} from '../../../scripts/vitest-benchmark-selection';

describe('benchmark project selection', () => {
  it('uses the exact configured project-name vocabulary', () => {
    expect(BENCHMARK_PROJECT_NAMES).toEqual([
      'unit-node',
      'integration',
      'integration-vm-teardown',
      'e2e-node',
    ]);
  });

  it('defaults to the complete configured suite', () => {
    expect(parseBenchmarkSelectionArgs([])).toEqual({
      kind: 'accepted',
      selection: {
        kind: 'full-suite',
        selectedProjects: BENCHMARK_PROJECT_NAMES,
      },
    });
  });

  it('selects one known project using the separated CLI form', () => {
    expect(parseBenchmarkSelectionArgs(['--project', 'integration'])).toEqual({
      kind: 'accepted',
      selection: {
        kind: 'single-project',
        project: 'integration',
        selectedProjects: ['integration'],
      },
    });
  });

  it('accepts the equals form of the project selector', () => {
    expect(parseBenchmarkSelectionArgs(['--project=unit-node'])).toEqual({
      kind: 'accepted',
      selection: {
        kind: 'single-project',
        project: 'unit-node',
        selectedProjects: ['unit-node'],
      },
    });
  });

  it('selects the dedicated VM teardown witness project', () => {
    expect(parseBenchmarkSelectionArgs(['--project', 'integration-vm-teardown'])).toEqual({
      kind: 'accepted',
      selection: {
        kind: 'single-project',
        project: 'integration-vm-teardown',
        selectedProjects: ['integration-vm-teardown'],
      },
    });
  });

  it('rejects project names outside the configured closed vocabulary', () => {
    const result = parseBenchmarkSelectionArgs(['--project', 'unit']);

    expect(result.kind).toBe('rejected');
    if (result.kind === 'rejected') {
      expect(result.message).toContain('Unknown benchmark project: unit.');
    }
  });

  it('rejects multiple project selectors rather than timing them as one project', () => {
    const result = parseBenchmarkSelectionArgs([
      '--project',
      'unit-node',
      '--project',
      'integration',
    ]);

    expect(result.kind).toBe('rejected');
    if (result.kind === 'rejected') {
      expect(result.message).toContain('Select at most one project');
    }
  });

  it('rejects unrelated or malformed arguments', () => {
    expect(parseBenchmarkSelectionArgs(['--help']).kind).toBe('rejected');
    expect(parseBenchmarkSelectionArgs(['--project']).kind).toBe('rejected');
    expect(parseBenchmarkSelectionArgs(['--project=']).kind).toBe('rejected');
  });
});
