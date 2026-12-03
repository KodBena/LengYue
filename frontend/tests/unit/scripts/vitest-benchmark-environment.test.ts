// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { environmentAttributionFromSource } from '../../../scripts/vitest-benchmark-reporter';

describe('benchmark environment attribution', () => {
  it('uses a Vitest per-file directive before the project default', () => {
    expect(
      environmentAttributionFromSource(
        '// @vitest-environment node\n',
        'jsdom',
      ),
    ).toEqual({ kind: 'file-directive', name: 'node' });
  });

  it('recognizes the Jest-compatible directive supported by Vitest', () => {
    expect(
      environmentAttributionFromSource(
        '/** @jest-environment happy-dom */\n',
        'jsdom',
      ),
    ).toEqual({ kind: 'file-directive', name: 'happy-dom' });
  });

  it('uses the project default when the file has no directive', () => {
    expect(
      environmentAttributionFromSource('import { test } from "vitest";\n', 'jsdom'),
    ).toEqual({ kind: 'project-default', name: 'jsdom' });
  });

  it('uses Node when neither the file nor project specifies an environment', () => {
    expect(
      environmentAttributionFromSource('export {};\n', undefined),
    ).toEqual({ kind: 'project-default', name: 'node' });
  });
});
