// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { summarizeAllocationProfile } from '../../../scripts/sgf-load-allocation-profile.mjs';

describe('SGF benchmark allocation profile summary', () => {
  it('counts every sampled frame while limiting only the displayed hot-frame list', () => {
    const head = {
      callFrame: { functionName: '(root)' },
      selfSize: 0,
      children: Array.from({ length: 35 }, (_, index) => ({
        callFrame: {
          functionName: `frame-${index}`,
          url: 'fixture.js',
          lineNumber: index,
          columnNumber: 0,
        },
        selfSize: index + 1,
        children: [],
      })),
    };

    const summary = summarizeAllocationProfile({ head });

    expect(summary.sampledBytes).toBe(630);
    expect(summary.hotFrames).toHaveLength(30);
    expect(summary.hotFrames[0]?.functionName).toBe('frame-34');
    expect(summary.hotFrames.some(frame => frame.functionName === 'frame-0')).toBe(false);
  });

  it('reports an unavailable empty profile as zero bytes and no frames', () => {
    expect(summarizeAllocationProfile({})).toEqual({
      sampledBytes: 0,
      hotFrames: [],
    });
  });
});
