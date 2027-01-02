/**
 * Type/identity witnesses for TreeWidget's owner-scoped node/edge projections.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type {
  TreeEdgeProjectionInput,
  TreeEdgeProjectionScratch,
  TreeNodeProjectionInput,
  TreeNodeProjectionScratch,
} from '../../../src/composables/forest/treeWidgetProjectionCache';
import { TreeWidgetProjectionCache } from '../../../src/composables/forest/treeWidgetProjectionCache';
import type { NodeId } from '../../../src/types';

function id(value: string): NodeId {
  return value as NodeId;
}

const root = id('root');
const main = id('main');
const variation = id('variation');

function projectNode(
  cache: TreeWidgetProjectionCache,
  pass: ReturnType<TreeWidgetProjectionCache['beginNodePass']>,
  overrides: Partial<TreeNodeProjectionInput> = {},
) {
  return cache.projectNode(pass, {
    id: overrides.id ?? main,
    px: overrides.px ?? 42,
    py: overrides.py ?? 66,
    ix: overrides.ix ?? 54,
    iy: overrides.iy ?? 66,
    move: overrides.move === undefined ? null : overrides.move,
    isBranching: overrides.isBranching ?? false,
    isExpanded: overrides.isExpanded ?? false,
    parentIdForToggle: overrides.parentIdForToggle ?? '',
    isGameHead: overrides.isGameHead ?? false,
    isKnownPosition: overrides.isKnownPosition ?? false,
    isReviewStart: overrides.isReviewStart ?? false,
    isSelectedForMint: overrides.isSelectedForMint ?? false,
    isAnalyzing: overrides.isAnalyzing ?? false,
  });
}

function projectEdge(
  cache: TreeWidgetProjectionCache,
  pass: ReturnType<TreeWidgetProjectionCache['beginEdgePass']>,
  overrides: Partial<TreeEdgeProjectionInput> = {},
) {
  return cache.projectEdge(pass, {
    parentId: overrides.parentId ?? root,
    childId: overrides.childId ?? main,
    startX: overrides.startX ?? 10,
    startY: overrides.startY ?? 10,
    endX: overrides.endX ?? 10,
    endY: overrides.endY ?? 40,
    elbowOffset: overrides.elbowOffset ?? 12,
    sameTrack: overrides.sameTrack ?? true,
    orientation: overrides.orientation ?? 'vertical',
  });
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

  it('snapshots a producer-owned mutable scratch record through its readonly input view', () => {
    const cache = new TreeWidgetProjectionCache();
    const scratch: TreeNodeProjectionScratch = {
      id: main,
      px: 42,
      py: 66,
      ix: 54,
      iy: 66,
      move: null,
      isBranching: false,
      isExpanded: false,
      parentIdForToggle: '',
      isGameHead: false,
      isKnownPosition: false,
      isReviewStart: false,
      isSelectedForMint: false,
      isAnalyzing: false,
    };
    const input: TreeNodeProjectionInput = scratch;

    const firstPass = cache.beginNodePass();
    const first = cache.projectNode(firstPass, input);
    cache.finishNodePass(firstPass, [first]);

    // Reusing the producer's record cannot mutate an already-published
    // projection: the cache consumes the readonly view and snapshots fields.
    scratch.px = 43;
    expect(first.px).toBe(42);

    const secondPass = cache.beginNodePass();
    const second = cache.projectNode(secondPass, scratch);
    cache.finishNodePass(secondPass, [second]);

    expect(second).not.toBe(first);
    expect(second.px).toBe(43);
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
    const first = projectEdge(cache, firstPass);
    const firstList = cache.finishEdgePass(firstPass, [first]);

    const secondPass = cache.beginEdgePass();
    const second = projectEdge(cache, secondPass);
    const secondList = cache.finishEdgePass(secondPass, [second]);

    expect(second).toBe(first);
    expect(secondList).toBe(firstList);
  });

  it.each([
    ['parent identity', { parentId: id('other-root') }],
    ['child identity', { childId: variation }],
    ['start x', { startX: 11 }],
    ['start y', { startY: 11 }],
    ['end x', { endX: 11 }],
    ['end y', { endY: 42 }],
    ['elbow offset', { elbowOffset: 13 }],
    ['orientation', { orientation: 'horizontal' as const }],
    ['track relation', { sameTrack: false }],
  ] as const)('invalidates when %s changes', (_name, overrides) => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginEdgePass();
    const first = projectEdge(cache, firstPass);
    cache.finishEdgePass(firstPass, [first]);

    const secondPass = cache.beginEdgePass();
    const second = projectEdge(cache, secondPass, overrides);
    cache.finishEdgePass(secondPass, [second]);

    expect(second).not.toBe(first);
  });

  it('snapshots producer-owned edge geometry before the scratch record is reused', () => {
    const cache = new TreeWidgetProjectionCache();
    const scratch: TreeEdgeProjectionScratch = {
      parentId: root,
      childId: main,
      startX: 10,
      startY: 10,
      endX: 10,
      endY: 40,
      elbowOffset: 12,
      sameTrack: true,
      orientation: 'vertical',
    };
    const input: TreeEdgeProjectionInput = scratch;

    const firstPass = cache.beginEdgePass();
    const first = cache.projectEdge(firstPass, input);
    cache.finishEdgePass(firstPass, [first]);

    scratch.startX = 20;
    expect(first.d).toBe('M10,10 L10,40');

    const secondPass = cache.beginEdgePass();
    const second = cache.projectEdge(secondPass, scratch);
    cache.finishEdgePass(secondPass, [second]);

    expect(second).not.toBe(first);
    expect(second.d).toBe('M20,10 L10,40');
  });

  it('prunes deleted edges and empty parent entries', () => {
    const cache = new TreeWidgetProjectionCache();
    const firstPass = cache.beginEdgePass();
    const first = projectEdge(cache, firstPass);
    const removed = projectEdge(cache, firstPass, {
      childId: variation,
      endX: 20,
      sameTrack: false,
    });
    cache.finishEdgePass(firstPass, [first, removed]);

    const nextPass = cache.beginEdgePass();
    const retained = projectEdge(cache, nextPass);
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
    const edge = projectEdge(cache, edgePass);
    cache.finishEdgePass(edgePass, [edge]);

    cache.clear();

    expect(cache.nodeProjectionIdentity(main)).toBeUndefined();
    expect(cache.edgeProjectionIdentity(root, main)).toBeUndefined();
  });
});
