/**
 * tests/unit/lyt-program-validation.test.ts
 *
 * Semantic validation boundary between generated LYT candidates and the
 * branded program accepted by the pure interpreter.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { LYT_LANDSCAPE } from '../../src/state/lyt-layout.gen';
import { LYT_PORTRAIT } from '../../src/state/lyt-layout-portrait.gen';
import type {
  LytChild,
  LytExclusiveNode,
  LytLeafNode,
  LytProgram,
  LytTrackShape,
} from '../../src/state/lyt-layout-types';
import { validateLytProgram } from '../../src/composables/chrome/lyt-program-validation';

function leaf(widget: string): LytLeafNode {
  return {
    kind: 'leaf',
    widget,
    domain: 'board',
    facets: [],
    aspect: null,
    scrollAxes: [],
    content: null,
    elasticAxes: [],
    ceilingAxes: [],
    floorAxes: [],
    edgeAxes: [],
    orientation: 'v',
    activity: null,
    demote: null,
    envelopeStates: null,
  };
}

function child(path: string, node: LytChild['node'], track: LytTrackShape = {
  kind: 'fixed',
  px: 100,
}): LytChild {
  return {
    path,
    presenceDefaultVisible: true,
    track,
    node,
  };
}

function program(children: readonly LytChild[], gapPx = 4): LytProgram {
  return {
    classId: 'test',
    root: { kind: 'split', axis: 'h', gapPx, children },
  };
}

describe('validateLytProgram — generated candidate boundary', () => {
  it('accepts both compiler-emitted screen-class programs', () => {
    expect(validateLytProgram(LYT_LANDSCAPE).kind).toBe('success');
    expect(validateLytProgram(LYT_PORTRAIT).kind).toBe('success');
  });

  it('allows non-contiguous source indices retained by pruning/promotion', () => {
    const result = validateLytProgram(
      program([child('0', leaf('first')), child('2', leaf('third'))]),
    );

    expect(result.kind).toBe('success');
  });

  it('returns an immutable snapshot without freezing or retaining the caller candidate', () => {
    const candidate = program([child('0', leaf('first'))]);
    const result = validateLytProgram(candidate);

    expect(result.kind).toBe('success');
    if (result.kind === 'success') {
      Reflect.set(candidate.root, 'gapPx', 99);
      expect(candidate.root.gapPx).toBe(99);
      expect(result.value.program.root.gapPx).toBe(4);
      expect(Object.isFrozen(result.value.program.root)).toBe(true);
    }
  });

  it('refuses duplicate widget identities instead of permitting map overwrite', () => {
    const result = validateLytProgram(
      program([child('0', leaf('same')), child('1', leaf('same'))]),
    );

    expect(result.kind).toBe('failure');
    if (result.kind === 'failure') {
      expect(result.error).toContainEqual(
        expect.objectContaining({ code: 'duplicate-widget-id', at: '1' }),
      );
    }
  });

  it('refuses duplicate and structurally unrelated child paths', () => {
    const duplicate = validateLytProgram(
      program([child('0', leaf('first')), child('0', leaf('second'))]),
    );
    const unrelated = validateLytProgram(
      program([child('0.1', leaf('nested-at-root'))]),
    );

    expect(duplicate.kind).toBe('failure');
    expect(unrelated.kind).toBe('failure');
    if (duplicate.kind === 'failure') {
      expect(duplicate.error.some((issue) => issue.code === 'duplicate-path')).toBe(true);
    }
    if (unrelated.kind === 'failure') {
      expect(unrelated.error.some((issue) => issue.code === 'invalid-path')).toBe(true);
    }
  });

  it.each([
    ['non-finite root gap', () => program([child('0', leaf('first'))], Number.NaN), 'invalid-gap'],
    ['negative fixed track', () => program([child('0', leaf('first'), { kind: 'fixed', px: -1 })]), 'invalid-track'],
    ['non-positive flex weight', () => program([child('0', leaf('first'), { kind: 'elastic', minPx: 0, frWeight: 0 })]), 'invalid-track'],
    ['inverted elastic cap', () => program([child('0', leaf('first'), { kind: 'elastic-capped', minPx: 10, maxPx: 9 })]), 'invalid-track'],
  ] as const)('refuses %s', (_label, build, expectedCode) => {
    const result = validateLytProgram(build());

    expect(result.kind).toBe('failure');
    if (result.kind === 'failure') {
      expect(result.error.some((issue) => issue.code === expectedCode)).toBe(true);
    }
  });

  it('refuses an Exclusive whose default does not name one of its tabs', () => {
    const exclusive: LytExclusiveNode = {
      kind: 'exclusive',
      widget: 'panel',
      tag: null,
      defaultTabId: 'missing',
      children: [
        {
          path: '0.0',
          tabId: 'settings',
          tabLabelKey: 'app.tabs.settings',
          content: null,
          scrollAxes: [],
          node: leaf('settings'),
        },
      ],
      demote: null,
    };
    const result = validateLytProgram(program([child('0', exclusive)]));

    expect(result.kind).toBe('failure');
    if (result.kind === 'failure') {
      expect(result.error.some((issue) => issue.code === 'invalid-default-tab')).toBe(true);
    }
  });

  it('refuses duplicate Exclusive tab identities', () => {
    const exclusive: LytExclusiveNode = {
      kind: 'exclusive',
      widget: 'panel',
      tag: null,
      defaultTabId: 'settings',
      children: [
        {
          path: '0.0',
          tabId: 'settings',
          tabLabelKey: 'app.tabs.settings',
          content: null,
          scrollAxes: [],
          node: leaf('settings'),
        },
        {
          path: '0.1',
          tabId: 'settings',
          tabLabelKey: 'app.tabs.other',
          content: null,
          scrollAxes: [],
          node: leaf('other'),
        },
      ],
      demote: null,
    };
    const result = validateLytProgram(program([child('0', exclusive)]));

    expect(result.kind).toBe('failure');
    if (result.kind === 'failure') {
      expect(result.error.some((issue) => issue.code === 'duplicate-tab-id')).toBe(true);
    }
  });
});
