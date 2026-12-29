/**
 * src/composables/perf/treeExpandCollapseScenario.ts
 *
 * The #734 rendered fork-expansion workload. DOM coordinate calibration and
 * engine-vs-DOM witnesses live in treeScreenWitness.ts; shared fixture and
 * timing lifecycle live in keyboardTreeScenarioSupport.ts.
 *
 * License: Public Domain (The Unlicense)
 */
import { nextTick } from 'vue';
import { getPath } from '../../../engine/navigator';
import { computeLayout, filterToExpandedSubtree } from '../../../engine/tree';
import { useTreeExpansion } from '../../forest/useTreeExpansion';
import type { BoardState, NodeId } from '../../../types';
import type { PerfScenario, ScenarioContext } from '../types';
import { Issue734ScenarioError } from './issue734Failure';
import {
  assertActiveBenchmarkBoard,
  browserEnvironment,
  frame,
  mainlinePath,
  requireInteger,
  resolveCommonOptions,
  settleTwoFrames,
  summarize,
  withFixture,
  type KeyboardTreeScenarioOptions,
  type TreePhaseObserver,
} from './keyboardTreeScenarioSupport';
import {
  assertDomWitness,
  calibrationFor,
  findForkToggle,
  readDomWitness,
  visibleTreeSvg,
} from './treeScreenWitness';
import {
  getTreeLayoutWitness,
  type TreeLayoutWitness,
  type TreeScreenCalibration,
} from './tree-layout-witness';

const DEFAULT_EXPANSION_CYCLES = 10;

interface ClickMeasurement {
  readonly dispatchMs: number;
  readonly vueFlushMs: number;
  readonly twoFrameMs: number;
  readonly nodeEdgeProjectionMs: readonly number[];
  readonly vueRenderPatchMs: readonly number[];
}

interface ExpansionCycleSample {
  readonly expandDispatchMs: number;
  readonly expandVueFlushMs: number;
  readonly expandTwoFrameMs: number;
  readonly expandNodeEdgeProjectionMs: readonly number[];
  readonly expandVueRenderPatchMs: readonly number[];
  readonly collapseDispatchMs: number;
  readonly collapseVueFlushMs: number;
  readonly collapseTwoFrameMs: number;
  readonly collapseNodeEdgeProjectionMs: readonly number[];
  readonly collapseVueRenderPatchMs: readonly number[];
}

async function clickAndMeasure(
  ctx: ScenarioContext,
  target: SVGGElement,
  expanded: boolean,
  observer: TreePhaseObserver,
): Promise<ClickMeasurement> {
  if (!target.isConnected) {
    throw new Error('#734 fork toggle was replaced; the benchmark must exercise one stable DOM target.');
  }
  const dispatchStartedAt = performance.now();
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const dispatchMs = performance.now() - dispatchStartedAt;

  const flushStartedAt = performance.now();
  await nextTick();
  const vueFlushMs = performance.now() - flushStartedAt;
  const frameStartedAt = performance.now();
  await frame();
  await frame();
  const twoFrameMs = performance.now() - frameStartedAt;

  const nodeEdgeProjectionMs = observer.take('node-edge-projection');
  const vueRenderPatchMs = observer.take('vue-render-patch');
  if (nodeEdgeProjectionMs.length === 0 || vueRenderPatchMs.length === 0) {
    throw new Issue734ScenarioError(
      'tree-expand-collapse',
      'The registered TreeWidget observer did not record projection and render/patch work for the toggle.',
      {
        expanded,
        nodeEdgeProjectionSamples: nodeEdgeProjectionMs.length,
        vueRenderPatchSamples: vueRenderPatchMs.length,
      },
    );
  }

  const markerCount = target.querySelectorAll('.toggle-mark').length;
  const expectedMarkers = expanded ? 1 : 2;
  if (markerCount !== expectedMarkers) {
    throw new Issue734ScenarioError(
      'tree-expand-collapse',
      `#734 fork toggle did not reach ${expanded ? 'expanded' : 'collapsed'} state; ` +
        `expected ${expectedMarkers} marks, found ${markerCount}.`,
      { expanded, expectedMarkers, actualMarkers: markerCount },
    );
  }
  ctx.mark(expanded ? 'fork-expanded' : 'fork-collapsed', {
    dispatchMs,
    vueFlushMs,
    twoFrameMs,
    nodeEdgeProjectionMs,
    vueRenderPatchMs,
  });
  return {
    dispatchMs,
    vueFlushMs,
    twoFrameMs,
    nodeEdgeProjectionMs,
    vueRenderPatchMs,
  };
}

function forkWitnesses(board: BoardState, forkId: NodeId) {
  const collapsedNodes = filterToExpandedSubtree(
    board.nodes,
    () => false,
    board.rootNodeId,
  );
  const collapsedLayout = computeLayout(collapsedNodes, board.rootNodeId);
  const collapsedWitness = getTreeLayoutWitness(collapsedNodes, collapsedLayout);

  const expansion = useTreeExpansion();
  const currentPath = getPath(board.nodes, board.rootNodeId);
  const opened = expansion.toggle(board.nodes, forkId, currentPath);
  if (opened.kind !== 'expanded') {
    throw new Error(`#734 pure expansion witness did not expand: ${opened.kind}.`);
  }
  const expandedNodes = filterToExpandedSubtree(
    board.nodes,
    expansion.isBranchRevealed,
    board.rootNodeId,
  );
  const expandedLayout = computeLayout(expandedNodes, board.rootNodeId);
  const expandedWitness = getTreeLayoutWitness(expandedNodes, expandedLayout);
  if (expandedWitness.visibleNodeCount <= collapsedWitness.visibleNodeCount) {
    throw new Error('#734 selected fork does not increase the visible tree.');
  }

  // Witness calculation is observational: restore the shared expansion
  // owner to the original collapsed state before the real DOM workload starts.
  const closed = expansion.toggle(board.nodes, forkId, currentPath);
  if (closed.kind !== 'collapsed') {
    throw new Error(`#734 pure expansion witness did not restore collapse: ${closed.kind}.`);
  }
  const restoredNodes = filterToExpandedSubtree(
    board.nodes,
    expansion.isBranchRevealed,
    board.rootNodeId,
  );
  const restoredLayout = computeLayout(restoredNodes, board.rootNodeId);
  const restoredWitness = getTreeLayoutWitness(restoredNodes, restoredLayout);
  if (
    restoredWitness.visibleNodeCount !== collapsedWitness.visibleNodeCount ||
    restoredWitness.visibleEdgeCount !== collapsedWitness.visibleEdgeCount ||
    restoredWitness.layoutChecksum !== collapsedWitness.layoutChecksum
  ) {
    throw new Error('#734 pure expansion witness did not restore the initial collapsed layout.');
  }
  return {
    collapsedLayout,
    collapsedWitness,
    expandedWitness,
    forkChildCount: board.nodes[forkId]?.children.length ?? 0,
  };
}

async function runExpansionCycles(
  ctx: ScenarioContext,
  svg: SVGSVGElement,
  target: SVGGElement,
  calibration: TreeScreenCalibration,
  collapsedWitness: TreeLayoutWitness,
  expandedWitness: TreeLayoutWitness,
  cycles: number,
  sampleIndex: number,
  board: BoardState,
  observer: TreePhaseObserver,
): Promise<ExpansionCycleSample[]> {
  const samples: ExpansionCycleSample[] = [];
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    assertActiveBenchmarkBoard(board, `tree expansion cycle ${cycle}`);
    if (target.querySelectorAll('.toggle-mark').length !== 2) {
      throw new Error('#734 expansion cycle did not begin collapsed.');
    }
    const expanded = await clickAndMeasure(ctx, target, true, observer);
    const expandedDom = readDomWitness(svg, calibration);
    assertDomWitness('expanded', expandedDom, expandedWitness);

    assertActiveBenchmarkBoard(board, `tree expansion cycle ${cycle} collapse`);
    const collapsed = await clickAndMeasure(ctx, target, false, observer);
    const collapsedDom = readDomWitness(svg, calibration);
    assertDomWitness('collapsed', collapsedDom, collapsedWitness);

    samples.push({
      expandDispatchMs: expanded.dispatchMs,
      expandVueFlushMs: expanded.vueFlushMs,
      expandTwoFrameMs: expanded.twoFrameMs,
      expandNodeEdgeProjectionMs: expanded.nodeEdgeProjectionMs,
      expandVueRenderPatchMs: expanded.vueRenderPatchMs,
      collapseDispatchMs: collapsed.dispatchMs,
      collapseVueFlushMs: collapsed.vueFlushMs,
      collapseTwoFrameMs: collapsed.twoFrameMs,
      collapseNodeEdgeProjectionMs: collapsed.nodeEdgeProjectionMs,
      collapseVueRenderPatchMs: collapsed.vueRenderPatchMs,
    });
    ctx.mark('fork-cycle-complete', {
      sampleIndex,
      cycle,
      visibleNodeCountDelta: expandedWitness.visibleNodeCount - collapsedWitness.visibleNodeCount,
      expandedDom,
      collapsedDom,
    });
  }
  return samples;
}

function summarizeExpansion(samples: readonly ExpansionCycleSample[]) {
  const numericFields: ReadonlyArray<keyof Pick<
    ExpansionCycleSample,
    | 'expandDispatchMs'
    | 'expandVueFlushMs'
    | 'expandTwoFrameMs'
    | 'collapseDispatchMs'
    | 'collapseVueFlushMs'
    | 'collapseTwoFrameMs'
  >> = [
    'expandDispatchMs',
    'expandVueFlushMs',
    'expandTwoFrameMs',
    'collapseDispatchMs',
    'collapseVueFlushMs',
    'collapseTwoFrameMs',
  ];
  const numeric = Object.fromEntries(numericFields.map(field => [
    field,
    summarize(samples.map(sample => sample[field])),
  ]));
  const expandProjection = samples.flatMap(sample => sample.expandNodeEdgeProjectionMs);
  const collapseProjection = samples.flatMap(sample => sample.collapseNodeEdgeProjectionMs);
  const expandRender = samples.flatMap(sample => sample.expandVueRenderPatchMs);
  const collapseRender = samples.flatMap(sample => sample.collapseVueRenderPatchMs);
  return {
    ...numeric,
    instrumentedPhases: {
      nodeEdgeProjection: {
        expand: { ...summarize(expandProjection), samplesMs: expandProjection },
        collapse: { ...summarize(collapseProjection), samplesMs: collapseProjection },
        combined: { ...summarize([...expandProjection, ...collapseProjection]), samplesMs: [...expandProjection, ...collapseProjection] },
      },
      vueRenderPatch: {
        expand: { ...summarize(expandRender), samplesMs: expandRender },
        collapse: { ...summarize(collapseRender), samplesMs: collapseRender },
        combined: { ...summarize([...expandRender, ...collapseRender]), samplesMs: [...expandRender, ...collapseRender] },
      },
    },
  };
}

function resolveExpansionOptions(options: KeyboardTreeScenarioOptions) {
  return {
    ...resolveCommonOptions(options),
    expansionCycles: requireInteger(
      options.expansionCycles ?? DEFAULT_EXPANSION_CYCLES,
      'expansionCycles',
      1,
    ),
  };
}

export function createTreeExpandCollapseScenario(
  options: KeyboardTreeScenarioOptions = {},
): PerfScenario {
  const cfg = resolveExpansionOptions(options);
  return {
    name: 'tree-expand-collapse',
    async run(ctx) {
      await withFixture(ctx, async fixture => {
        const observer = fixture.treePhaseObserver;
        if (!observer) {
          throw new Error('#746 expansion timing requires the board-scoped TreeWidget observer.');
        }
        await observer.waitFor('delayed-node-position-hash-fill', 1);
        const path = mainlinePath(fixture.board);
        const forkId = path.find(nodeId => fixture.board.nodes[nodeId]?.children.length > 1);
        if (!forkId) throw new Error('#734 variation-rich fixture has no fork on the mainline.');
        const fork = fixture.board.nodes[forkId];
        if (!fork || fork.children.length < 3) {
          throw new Issue734ScenarioError(
            'tree-expand-collapse',
            `#734 selected fork must have at least two variation children; found ${fork?.children.length ?? 0}.`,
            { forkId, childCount: fork?.children.length ?? 0, graphWitness: fixture.graphWitness },
          );
        }

        const witnesses = forkWitnesses(fixture.board, forkId);
        assertActiveBenchmarkBoard(fixture.board, 'tree expansion setup');
        await ctx.nav.home();
        await settleTwoFrames();
        const svg = visibleTreeSvg();
        const calibration = calibrationFor(
          svg,
          fixture.board,
          witnesses.collapsedLayout,
          path,
        );
        const forkPathIndex = path.indexOf(forkId);
        const mainlineChildId = path[forkPathIndex + 1];
        if (!mainlineChildId || !fork.children.includes(mainlineChildId)) {
          throw new Error('#734 selected fork has no active mainline child.');
        }
        const childPosition = witnesses.collapsedLayout.positions.get(mainlineChildId);
        if (!childPosition) {
          throw new Error('#734 selected fork mainline child is absent from the collapsed layout.');
        }
        const target = findForkToggle(svg, childPosition, calibration);
        if (target.querySelectorAll('.toggle-mark').length !== 2) {
          throw new Error('#734 selected fork did not begin collapsed.');
        }
        assertDomWitness(
          'initial collapsed',
          readDomWitness(svg, calibration),
          witnesses.collapsedWitness,
        );

        // Prime this exact fork once. Expansion introduces variation nodes to
        // nodeList; wait for their existing debounced hash-fill request to
        // settle before clearing the observer so the measured repetitions
        // report only projection/render work, not the one-time fill lifecycle.
        const hashFillCountBeforePrime = observer.count('delayed-node-position-hash-fill');
        await runExpansionCycles(
          ctx, svg, target, calibration,
          witnesses.collapsedWitness, witnesses.expandedWitness,
          1, -cfg.warmups - 2, fixture.board, observer,
        );
        await observer.waitFor(
          'delayed-node-position-hash-fill',
          hashFillCountBeforePrime + 1,
        );
        observer.clear();

        const warmups: ExpansionCycleSample[][] = [];
        for (let index = 0; index < cfg.warmups; index += 1) {
          warmups.push(await runExpansionCycles(
            ctx, svg, target, calibration,
            witnesses.collapsedWitness, witnesses.expandedWitness,
            cfg.expansionCycles, -index - 1, fixture.board, observer,
          ));
        }

        const measured: ExpansionCycleSample[][] = [];
        for (let index = 0; index < cfg.repetitions; index += 1) {
          let sample: ExpansionCycleSample[] | undefined;
          await ctx.measure(`sample-${index + 1}`, async () => {
            sample = await runExpansionCycles(
              ctx, svg, target, calibration,
              witnesses.collapsedWitness, witnesses.expandedWitness,
              cfg.expansionCycles, index, fixture.board, observer,
            );
          });
          if (!sample) throw new Error('#734 tree expansion benchmark sample did not return.');
          measured.push(sample);
        }

        const flatMeasured = measured.flat();
        const summary = {
          scenario: 'tree-expand-collapse',
          environment: browserEnvironment(),
          graphWitness: fixture.graphWitness,
          forkId,
          forkChildCount: fork.children.length,
          variationChildCount: fork.children.length - 1,
          warmupCount: warmups.length,
          repetitionCount: measured.length,
          cyclesPerRepetition: cfg.expansionCycles,
          collapsedWitness: witnesses.collapsedWitness,
          expandedWitness: witnesses.expandedWitness,
          screen: {
            orientation: calibration.orientation,
            cellSizePx: calibration.cellSize,
          },
          aggregate: summarizeExpansion(flatMeasured),
        };
        ctx.mark('tree-expansion-summary', summary);
        console.info('[perf:#734] tree-expand-collapse', summary);
      }, { observeTreePhases: true });
    },
  };
}
