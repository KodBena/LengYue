/**
 * Type/identity witnesses for TreeWidget's owner-scoped node/edge projections.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { GameNode, NodeId } from '../../../src/types';
import { TreeWidgetProjectionCache } from '../../../src/composables/forest/treeWidgetProjectionCache';

function id(value: string): NodeId {
  return value as NodeId;
}

const root = id('root');
const main = id('main');
const variation = id('variation');

function projectNode(
  cache: TreeWidgetProjectionCache,
  pass: ReturnType<TreeWidgetProjectionCache['beginNodePass']>,
  overrides: Partial<{
    id: NodeId;
    px: number;
    py: number;
    ix: number;
    iy: number;
    move: GameNode['move'];
    isBranching: boolean;
    isExpanded: boolean;
    parentIdForToggle: NodeId | '';
    isGameHead: boolean;
    isKnownPosition: boolean;
    isReviewStart: boolean;
    isSelectedForMint: boolean;
    isAnalyzing: boolean;
  }> = {},
) {
  return cache.projectNode(
    pass,
    overrides.id ?? main,
    overrides.px ?? 42,
    overrides.py ?? 66,
    overrides.ix ?? 54,
    overrides.iy ?? 66,
    overrides.move === undefined ? null : overrides.move,
    overrides.isBranching ?? false,
    overrides.isExpanded ?? false,
    overrides.parentIdForToggle ?? '',
    overrides.isGameHead ?? false,
    overrides.isKnownPosition ?? false,
    overrides.isReviewStart ?? false,
    overrides.isSelectedForMint ?? false,
    overrides.isAnalyzing ?? false,
  );
}

describe('TreeWidgetProjectionCache — node records', () => {
  it('reuses the record and entire list for identical complete inputs', () => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginNodePass();
    const first = projectNode(cache, firstPass);
    const firstList = cache.finishNodePass(firstPass, [first]);

    const secondPass = cache.beginNodePass();
    const second = projectNode(cache, secondPass);
    const secondList = cache.finishNodePass(secondPass, [second]);

    expect(second).toBe(first);
    expect(secondList).toBe(firstList);
  });

  it.each([
    ['identity', { id: variation }],
    ['x coordinate', { px: 43 }],
    ['y coordinate', { py: 67 }],
    ['indicator x', { ix: 55 }],
    ['indicator y', { iy: 67 }],
    ['move identity', { move: { x: 1, y: 2, color: 'B', type: 'place' as const } }],
    ['branching', { isBranching: true }],
    ['expanded', { isExpanded: true }],
    ['toggle parent', { parentIdForToggle: root }],
    ['game-head marker', { isGameHead: true }],
    ['known-position marker', { isKnownPosition: true }],
    ['review-start marker', { isReviewStart: true }],
    ['mint-selection marker', { isSelectedForMint: true }],
    ['analyzing marker', { isAnalyzing: true }],
  ] as const)('invalidates when the %s input changes', (_name, overrides) => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginNodePass();
    const first = projectNode(cache, firstPass);
    cache.finishNodePass(firstPass, [first]);

    const secondPass = cache.beginNodePass();
    const second = projectNode(cache, secondPass, overrides);
    cache.finishNodePass(secondPass, [second]);

    expect(second).not.toBe(first);
  });

  it('releases records absent from a completed projection generation', () => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginNodePass();
    const first = projectNode(cache, firstPass);
    const second = projectNode(cache, firstPass, { id: variation });
    cache.finishNodePass(firstPass, [first, second]);

    const nextPass = cache.beginNodePass();
    const retained = projectNode(cache, nextPass);
    cache.finishNodePass(nextPass, [retained]);

    expect(cache.nodeProjectionIdentity(variation)).toBeUndefined();
    expect(cache.nodeProjectionIdentity(main)).toBe(first);
  });

  it('does not prune the last complete generation when a pass aborts', () => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginNodePass();
    const first = projectNode(cache, firstPass);
    cache.finishNodePass(firstPass, [first]);

    const aborted = cache.beginNodePass();
    projectNode(cache, aborted, { id: variation });
    cache.abortNodePass(aborted);

    expect(cache.nodeProjectionIdentity(main)).toBe(first);
    expect(cache.nodeProjectionIdentity(variation)).toBeDefined();
    expect(() => cache.finishNodePass(aborted, [])).toThrow('cannot be finished out of order');
  });
});

describe('TreeWidgetProjectionCache — edge records', () => {
  it('reuses path records and the entire list for identical geometry', () => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginEdgePass();
    const first = cache.projectEdge(firstPass, root, main, 10, 10, 10, 40, 12, true, 'vertical');
    const firstList = cache.finishEdgePass(firstPass, [first]);

    const secondPass = cache.beginEdgePass();
    const second = cache.projectEdge(secondPass, root, main, 10, 10, 10, 40, 12, true, 'vertical');
    const secondList = cache.finishEdgePass(secondPass, [second]);

    expect(second).toBe(first);
    expect(secondList).toBe(firstList);
  });

  it.each([
    ['parent identity', id('other-root'), main, 10, 10, 10, 40, 12, true, 'vertical'],
    ['child identity', root, variation, 10, 10, 10, 40, 12, true, 'vertical'],
    ['start x', root, main, 11, 10, 10, 40, 12, true, 'vertical'],
    ['start y', root, main, 10, 11, 10, 40, 12, true, 'vertical'],
    ['end x', root, main, 10, 10, 11, 40, 12, true, 'vertical'],
    ['end y', root, main, 10, 10, 10, 42, 12, true, 'vertical'],
    ['elbow offset', root, main, 10, 10, 10, 40, 13, true, 'vertical'],
    ['orientation', root, main, 10, 10, 10, 40, 12, true, 'horizontal'],
    ['track relation', root, main, 10, 10, 10, 40, 12, false, 'vertical'],
  ] as const)('invalidates when %s changes', (_name, parentId, childId, startX, startY, endX, endY, elbowOffset, sameTrack, orientation) => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginEdgePass();
    const first = cache.projectEdge(firstPass, root, main, 10, 10, 10, 40, 12, true, 'vertical');
    cache.finishEdgePass(firstPass, [first]);

    const secondPass = cache.beginEdgePass();
    const second = cache.projectEdge(
      secondPass, parentId, childId, startX, startY, endX, endY, elbowOffset, sameTrack, orientation,
    );
    cache.finishEdgePass(secondPass, [second]);

    expect(second).not.toBe(first);
  });

  it('prunes deleted edges and empty parent entries', () => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginEdgePass();
    const first = cache.projectEdge(firstPass, root, main, 10, 10, 10, 40, 12, true, 'vertical');
    const removed = cache.projectEdge(firstPass, root, variation, 10, 10, 20, 40, 12, false, 'vertical');
    cache.finishEdgePass(firstPass, [first, removed]);

    const nextPass = cache.beginEdgePass();
    const retained = cache.projectEdge(nextPass, root, main, 10, 10, 10, 40, 12, true, 'vertical');
    cache.finishEdgePass(nextPass, [retained]);

    expect(cache.edgeProjectionIdentity(root, variation)).toBeUndefined();
    expect(cache.edgeProjectionIdentity(root, main)).toBe(first);
  });

  it('clears records and stable arrays at an owner change', () => {
    const cache = new TreeWidgetProjectionCache();
    const nodePass = cache.beginNodePass();
    const node = projectNode(cache, nodePass);
    cache.finishNodePass(nodePass, [node]);
    const edgePass = cache.beginEdgePass();
    const edge = cache.projectEdge(edgePass, root, main, 10, 10, 10, 40, 12, true, 'vertical');
    cache.finishEdgePass(edgePass, [edge]);

    cache.clear();

    expect(cache.nodeProjectionIdentity(main)).toBeUndefined();
    expect(cache.edgeProjectionIdentity(root, main)).toBeUndefined();
  });
});
