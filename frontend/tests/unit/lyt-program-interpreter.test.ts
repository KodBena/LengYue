/**
 * tests/unit/lyt-program-interpreter.test.ts
 *
 * Pure interpretation of validated LYT programs into widget indexes and
 * the App's explicit path/track/DOM/presence intent.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { LYT_LANDSCAPE } from '../../src/state/lyt-layout.gen';
import { LYT_PORTRAIT } from '../../src/state/lyt-layout-portrait.gen';
import type { LytProgram } from '../../src/state/lyt-layout-types';
import { interpretLytProgram, lytOrientationToProp, lytParentPath } from '../../src/composables/chrome/lyt-program-interpreter';
import { interpretAppLytProgram } from '../../src/composables/chrome/lyt-app-program-intent';
import { validateLytProgram } from '../../src/composables/chrome/lyt-program-validation';

function validated(program: LytProgram) {
  const result = validateLytProgram(program);
  if (result.kind === 'failure') {
    throw new Error(result.error.map((issue) => issue.message).join('; '));
  }
  return result.value;
}

function appIntent(program: LytProgram) {
  const result = interpretAppLytProgram(program);
  if (result.kind === 'failure') {
    throw new Error(result.error.map((issue) => issue.message).join('; '));
  }
  return result.value;
}

describe('LYT path and axis helpers', () => {
  it('derives a parent from a child path and leaves the root address stable', () => {
    expect(lytParentPath('')).toBe('');
    expect(lytParentPath('0')).toBe('');
    expect(lytParentPath('2.3.1')).toBe('2.3');
  });

  it('maps every member of the closed axis vocabulary exhaustively', () => {
    expect(lytOrientationToProp('h')).toBe('horizontal');
    expect(lytOrientationToProp('v')).toBe('vertical');
  });
});

describe('interpretLytProgram — validated source to pure index', () => {
  it('indexes node identity, leaf facts, split-child presence and tracks', () => {
    const intent = interpretLytProgram(validated(LYT_LANDSCAPE));

    expect(intent.widgetPaths.get('tree')).toBeDefined();
    expect(intent.widgetNodes.get('controlPanel')?.kind).toBe('exclusive');
    expect(intent.leafNodes.get('tree')?.orientation).toBe('v');
    expect(intent.trackByWidget.get('controlPanel')).toEqual({
      kind: 'fixed',
      px: 664,
    });
    expect(intent.widgetDefaultVisible.get('boardRail')).toBe(false);
    expect('set' in intent.widgetPaths).toBe(false);
  });

  it('does not invent Split-child presence/track facts for a direct Exclusive tab payload', () => {
    const intent = interpretLytProgram(validated(LYT_LANDSCAPE));

    expect(intent.widgetPaths.get('CP-analysis')).toBeDefined();
    expect(intent.widgetDefaultVisible.has('CP-analysis')).toBe(false);
    expect(intent.trackByWidget.has('CP-analysis')).toBe(false);
  });
});

describe('interpretAppLytProgram — complete App consumption contract', () => {
  it.each([
    ['landscape', LYT_LANDSCAPE, 'vertical'],
    ['portrait', LYT_PORTRAIT, 'horizontal'],
  ] as const)('resolves %s anchors and geometry without hand-copied paths', (classId, program, orientation) => {
    const intent = appIntent(program);
    const { board, tree, controlPanel } = intent.widgetPaths;

    expect(intent.program.program.classId).toBe(classId);
    expect(intent.domIdsByPath['']).toBe('split-workspace');
    expect(intent.domIdsByPath[lytParentPath(board)]).toBe('board-area');
    expect(intent.domIdsByPath[board]).toBe('board-square');
    expect(intent.domIdsByPath[lytParentPath(tree)]).toBe('tree-control-wrapper');
    expect(intent.domIdsByPath[tree]).toBe('vue-tree-panel');
    expect(intent.domIdsByPath[controlPanel]).toBe('control-panel');
    expect(intent.widgetPaths.treeParent).toBe(lytParentPath(tree));
    expect(intent.widgetPaths.treeGrandparent).toBe(lytParentPath(lytParentPath(tree)));
    if (classId === 'landscape') {
      expect(intent.rootSplit.kind).toBe('landscape');
      if (intent.rootSplit.kind === 'landscape') {
        expect(intent.rootSplit.sideColumnPath).toBe(intent.widgetPaths.treeGrandparent);
        expect(intent.program.program.root.children.find(
          (child) => child.path === intent.rootSplit.sideColumnPath,
        )?.track).toEqual(intent.rootSplit.sideColumnTrack);
        expect(intent.rootSplit.sideColumnTrack.kind).toBe('board-priority-clamp');
      }
    } else {
      expect(intent.rootSplit).toEqual({ kind: 'portrait' });
    }
    expect(intent.treeOrientation).toBe(orientation);
    expect(intent.tracks.tree).toBeDefined();
    expect(intent.tracks.boardRail).toBeDefined();
    expect(intent.tracks.controlPanel).toBeDefined();
    expect(intent.tracks.previewBoard).toBeDefined();
    expect(Object.keys(intent.presenceClassDefaults).sort()).toEqual([
      'A_setup',
      'boardRail',
      'controlPanel',
      'previewBoard',
    ]);
  });

  it('refuses a structurally valid generic program that lacks App-required anchors', () => {
    const minimal = {
      classId: 'other-consumer',
      root: {
        kind: 'split' as const,
        axis: 'h' as const,
        gapPx: 4,
        children: [{
          path: '0',
          presenceDefaultVisible: true,
          track: { kind: 'fixed' as const, px: 100 },
          node: {
            kind: 'leaf' as const,
            widget: 'other',
            domain: 'board' as const,
            facets: [],
            aspect: null,
            scrollAxes: [],
            content: null,
            elasticAxes: [],
            ceilingAxes: [],
            floorAxes: [],
            edgeAxes: [],
            orientation: 'v' as const,
            activity: null,
            demote: null,
            envelopeStates: null,
          },
        }],
      },
    };
    const result = interpretAppLytProgram(minimal);

    expect(result.kind).toBe('failure');
    if (result.kind === 'failure') {
      expect(result.error.some((issue) => issue.code === 'missing-required-widget')).toBe(true);
      expect(result.error.some((issue) => issue.code === 'missing-required-track')).toBe(true);
    }
  });
});
