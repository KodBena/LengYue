// @vitest-environment node
import { effectScope, nextTick, reactive, shallowRef, toRaw } from 'vue';
import { describe, expect, it } from 'vitest';
import { computeLayout } from '../../../src/engine/tree';
import { parseAndLoadSgf } from '../../../src/engine/sgf-load';
import {
  useTreeLayout,
  type TreeLayoutAlgorithm,
} from '../../../src/composables/forest/useTreeLayout';
import { useTreeExpansion } from '../../../src/composables/forest/useTreeExpansion';
import type { SgfLoadObserver, SgfLoadPhase } from '../../../src/engine/sgf-load-observer';

function recordingObserver(phases: SgfLoadPhase[]): SgfLoadObserver {
  return {
    measure<T>(phase: SgfLoadPhase, operation: () => T): T {
      phases.push(phase);
      return operation();
    },
    async measureAsync<T>(
      phase: SgfLoadPhase,
      operation: () => Promise<T>,
    ): Promise<T> {
      phases.push(phase);
      return operation();
    },
    record(phase: SgfLoadPhase): void {
      phases.push(phase);
    },
  };
}

describe('tree layout observer lookup', () => {
  it('does not make reactive board identity an invalidation dependency', async () => {
    const board = parseAndLoadSgf(
      '(;FF[4]GM[1]SZ[9];B[aa](;W[bb])(;W[cc]))',
    ).board;
    const otherBoard = parseAndLoadSgf('(;FF[4]GM[1]SZ[9];B[dd])').board;
    const nodesRef = shallowRef(board.nodes);
    const expansion = useTreeExpansion();
    const props = reactive({ boardId: board.id });
    const observers = new Map<typeof board.id, SgfLoadObserver>();
    const firstPhases: SgfLoadPhase[] = [];
    const secondPhases: SgfLoadPhase[] = [];
    observers.set(board.id, recordingObserver(firstPhases));
    observers.set(otherBoard.id, recordingObserver(secondPhases));

    let layoutRunCount = 0;
    const algorithm: TreeLayoutAlgorithm = (nodes, rootId) => {
      layoutRunCount += 1;
      return computeLayout(nodes, rootId);
    };
    const scope = effectScope();
    try {
      const state = scope.run(() =>
        useTreeLayout(
          nodesRef,
          algorithm,
          expansion,
          () => observers.get(toRaw(props).boardId),
        ),
      );
      if (!state) throw new Error('Tree layout composable did not initialize.');

      expect(layoutRunCount).toBe(1);
      expect(firstPhases).toContain('tree-layout');

      // TreeWidget's board identity is reactive, but it is not an input to
      // the layout algorithm. Changing it only changes which observer a
      // subsequent genuine graph/visibility run should use.
      props.boardId = otherBoard.id;
      await nextTick();
      expect(layoutRunCount).toBe(1);

      const branchingNode = Object.values(board.nodes)
        .find(node => node.children.length > 1);
      if (!branchingNode) throw new Error('The test SGF must contain a branching node.');

      expansion.toggle(board.nodes, branchingNode.id, null);
      await nextTick();

      expect(layoutRunCount).toBe(2);
      expect(secondPhases).toContain('visible-subtree-filter');
      expect(secondPhases).toContain('tree-layout');
    } finally {
      scope.stop();
    }
  });
});
