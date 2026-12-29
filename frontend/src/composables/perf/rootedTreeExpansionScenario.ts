/**
 * Fixed-workload rooted-tree expansion measurement for #782.
 *
 * Reuses the admitted variation-rich fixture and c5 expand/collapse workload
 * shape. It records interaction flush/settling times and the two synchronous
 * useTreeLayout phases; it does not measure projection, keyboard cadence, GC,
 * or unrelated work.
 *
 * License: Public Domain (The Unlicense)
 */

import { nextTick } from 'vue';
import variationRichSgf from '../../../performance/sgf-load/fixtures/shared/variation-rich.sgf?raw';
import {
  computeLayout,
  filterToExpandedSubtree,
  type LayoutResult,
} from '../../engine/tree';
import { getActiveVariationPath } from '../../engine/util';
import { loadSgfIntoBoard } from '../sgf/loadIntoBoard';
import { createRootedGameTree } from '../../types/game';
import { boardsById } from '../../store';
import type { BoardId, BoardState, NodeId, RootedGameTree } from '../../types';
import { monotonicDeadlineAfter, monotonicNow } from '../../lib/timing';
import { tryUserTimingNow } from '../../utils/user-timing';
import type { PerfScenario, ScenarioContext } from './types';
import {
  registerTreeLayoutObserver,
  unregisterTreeLayoutObserver,
} from './treeLayoutObserverRegistry';
import type {
  TreeLayoutMeasurementObserver,
  TreeLayoutMeasurementPhase,
} from '../../engine/tree-layout-observer';

const SCENARIO_NAME = 'tree-expand-collapse';
const EXPECTED_ENGINE_NODE_COUNT = 9302;
const FIXTURE_SOURCE_GIT_BLOB_SHA = '5df74e5b0674d8b602b77c922bbe7391162c814e';
const EXPECTED_COLLAPSED_NODES = 302;
const EXPECTED_COLLAPSED_EDGES = 301;
const EXPECTED_EXPANDED_NODES = 332;
const EXPECTED_EXPANDED_EDGES = 331;
const WARMUP_REPETITIONS = 1;
const MEASURED_REPETITIONS = 5;
const CYCLES_PER_REPETITION = 10;

interface ToggleMeasurement {
  readonly dispatchMs: number;
  readonly vueFlushMs: number;
  readonly twoFrameMs: number;
  readonly filterMs: number;
  readonly layoutMs: number;
}

interface CycleMeasurement {
  readonly expand: ToggleMeasurement;
  readonly collapse: ToggleMeasurement;
}

interface NumericSummary {
  readonly sampleCount: number;
  readonly median: number | null;
  readonly p90: number | null;
}

interface LayoutWitness {
  readonly visibleNodeCount: number;
  readonly visibleEdgeCount: number;
  readonly layoutChecksum: string;
}

function diagnosticTimestamp() {
  const timestamp = tryUserTimingNow();
  if (timestamp === undefined) {
    throw new Error('The host monotonic clock is unavailable; refusing to emit an unmeasured sample.');
  }
  return timestamp;
}

class TreePhaseObserver implements TreeLayoutMeasurementObserver {
  private readonly samples = new Map<TreeLayoutMeasurementPhase, number[]>();

  private recordDuration(phase: TreeLayoutMeasurementPhase, startedAt: number): void {
    const durationMs = diagnosticTimestamp() - startedAt;
    if (!Number.isFinite(durationMs) || durationMs < 0) {
      throw new Error('Tree-layout observer produced an invalid duration.');
    }
    const values = this.samples.get(phase) ?? [];
    values.push(durationMs);
    this.samples.set(phase, values);
  }

  measure<T>(phase: TreeLayoutMeasurementPhase, operation: () => T): T {
    const startedAt = diagnosticTimestamp();
    try {
      return operation();
    } finally {
      this.recordDuration(phase, startedAt);
    }
  }

  async measureAsync<T>(
    phase: TreeLayoutMeasurementPhase,
    operation: () => Promise<T>,
  ): Promise<T> {
    const startedAt = diagnosticTimestamp();
    try {
      return await operation();
    } finally {
      this.recordDuration(phase, startedAt);
    }
  }

  count(phase: TreeLayoutMeasurementPhase): number {
    return this.samples.get(phase)?.length ?? 0;
  }

  async waitForCount(phase: TreeLayoutMeasurementPhase, minimum: number, timeoutMs = 30_000): Promise<void> {
    const deadline = monotonicDeadlineAfter(monotonicNow(), timeoutMs);
    while (this.count(phase) < minimum && monotonicNow() < deadline) {
      await sleep(16);
    }
    if (this.count(phase) < minimum) {
      throw new Error(
        'Timed out waiting for ' + phase + ': observed ' + this.count(phase) + ', expected at least ' + minimum + '.',
      );
    }
  }

  takeExactlyOne(phase: TreeLayoutMeasurementPhase): number {
    const values = this.samples.get(phase) ?? [];
    this.samples.delete(phase);
    if (values.length !== 1) {
      throw new Error(
        `Expected exactly one ${phase} observation for one tree toggle; observed ${values.length}.`,
      );
    }
    const value = values[0];
    if (value === undefined) throw new Error(`Missing ${phase} observation.`);
    return value;
  }

  async waitForInitialLayout(timeoutMs = 10_000): Promise<void> {
    const deadline = monotonicDeadlineAfter(monotonicNow(), timeoutMs);
    while (
      (this.count('visible-subtree-filter') === 0 || this.count('tree-layout') === 0) &&
      monotonicNow() < deadline
    ) {
      await sleep(16);
    }
    if (this.count('visible-subtree-filter') === 0 || this.count('tree-layout') === 0) {
      throw new Error('TreeWidget did not publish its initial filter and layout observations.');
    }
  }

  clear(): void {
    this.samples.clear();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

function frame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

async function settleTwoFrames(): Promise<void> {
  await nextTick();
  await frame();
  await frame();
}

function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

function summarize(values: readonly number[]): NumericSummary {
  return {
    sampleCount: values.length,
    median: percentile(values, 0.5),
    p90: percentile(values, 0.9),
  };
}

function summarizeCycles(
  samples: readonly CycleMeasurement[],
  selector: (sample: CycleMeasurement) => number,
): NumericSummary {
  return summarize(samples.map(selector));
}

function fnv1a64(value: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return hash.toString(16).padStart(16, '0');
}

function witnessFor(tree: RootedGameTree, layout: LayoutResult): LayoutWitness {
  const coordinates: string[] = [];
  let visibleEdgeCount = 0;

  for (const [nodeId, position] of layout.positions) {
    const node = tree.nodes[nodeId];
    if (!node) throw new Error(`Layout references absent node ${nodeId}.`);
    coordinates.push(`${position.gx},${position.gy}\n`);
    for (const childId of node.children) {
      if (layout.positions.has(childId)) visibleEdgeCount += 1;
    }
  }

  coordinates.sort();
  return {
    visibleNodeCount: layout.positions.size,
    visibleEdgeCount,
    layoutChecksum: fnv1a64(coordinates.join('')),
  };
}

function assertExpectedFixture(board: BoardState, path: readonly NodeId[]): void {
  const engineNodeCount = Object.keys(board.nodes).length;
  if (engineNodeCount !== EXPECTED_ENGINE_NODE_COUNT) {
    throw new Error(
      `The #782 fixture drifted: expected ${EXPECTED_ENGINE_NODE_COUNT} engine nodes, found ${engineNodeCount}.`,
    );
  }
  if (path[0] !== board.rootNodeId || path.length < 2) {
    throw new Error('The active SGF path is not a rooted, navigable path.');
  }
}

function visibleTreeSvg(): SVGSVGElement {
  const visible = [...document.querySelectorAll<SVGSVGElement>('.tree-svg')]
    .filter(svg => {
      const bounds = svg.getBoundingClientRect();
      return bounds.width > 0 && bounds.height > 0;
    });
  if (visible.length !== 1) {
    throw new Error(
      `#782 requires exactly one visible TreeWidget; found ${visible.length}.`,
    );
  }
  const svg = visible[0];
  if (!svg) throw new Error('#782 TreeWidget disappeared during lookup.');
  return svg;
}

function findForkToggle(svg: SVGSVGElement, forkId: NodeId): SVGGElement {
  const matches = [...svg.querySelectorAll<SVGGElement>('.toggle-group')]
    .filter(group => group.dataset.treeParentId === forkId);
  if (matches.length !== 1) {
    throw new Error(
      `#782 expected one rendered toggle for fork ${forkId}; found ${matches.length}.`,
    );
  }
  const target = matches[0];
  if (!target) throw new Error('#782 selected fork toggle disappeared.');
  return target;
}

function circleCenter(
  group: SVGGElement,
  nodeId: NodeId,
): { readonly x: number; readonly y: number } {
  const circle = group.querySelector<SVGCircleElement>('.node-circle');
  const xAttribute = circle?.getAttribute('cx');
  const yAttribute = circle?.getAttribute('cy');
  if (xAttribute === null || xAttribute === undefined || yAttribute === null || yAttribute === undefined) {
    throw new Error('#782 node ' + nodeId + ' is missing rendered circle coordinates.');
  }
  const x = Number(xAttribute);
  const y = Number(yAttribute);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error('#782 node ' + nodeId + ' has non-finite rendered circle coordinates.');
  }
  return { x, y };
}

function assertDomWitness(
  svg: SVGSVGElement,
  expectedTree: RootedGameTree,
  expectedLayout: LayoutResult,
  expected: LayoutWitness,
  stage: string,
): void {
  const groups = [...svg.querySelectorAll<SVGGElement>('[data-tree-node-id]')];
  const groupsByNodeId = new Map<string, SVGGElement>();
  for (const group of groups) {
    const nodeId = group.dataset.treeNodeId;
    if (nodeId === undefined || nodeId.length === 0 || groupsByNodeId.has(nodeId)) {
      throw new Error('#782 ' + stage + ' DOM witness contains a missing or duplicated node identity.');
    }
    groupsByNodeId.set(nodeId, group);
  }

  if (
    groupsByNodeId.size !== expectedLayout.positions.size ||
    groupsByNodeId.size !== Object.keys(expectedTree.nodes).length
  ) {
    throw new Error(
      '#782 ' + stage + ' DOM witness node count mismatch: actual=' +
      groupsByNodeId.size + ', layout=' + expectedLayout.positions.size + '.',
    );
  }

  const rootId = expectedTree.rootNodeId;
  const firstChildId = expectedTree.nodes[rootId]?.children[0];
  if (firstChildId === undefined) {
    throw new Error('#782 ' + stage + ' expected tree has no mainline child for geometry calibration.');
  }
  const rootGroup = groupsByNodeId.get(rootId);
  const firstChildGroup = groupsByNodeId.get(firstChildId);
  const rootPosition = expectedLayout.positions.get(rootId);
  const firstChildPosition = expectedLayout.positions.get(firstChildId);
  if (!rootGroup || !firstChildGroup || !rootPosition || !firstChildPosition) {
    throw new Error('#782 ' + stage + ' DOM witness could not calibrate the rooted layout.');
  }

  const origin = circleCenter(rootGroup, rootId);
  const firstChild = circleCenter(firstChildGroup, firstChildId);
  const dx = Math.abs(firstChild.x - origin.x);
  const dy = Math.abs(firstChild.y - origin.y);
  const cellSize = dx + dy;
  if (!Number.isFinite(cellSize) || cellSize <= 0) {
    throw new Error('#782 ' + stage + ' root and mainline child have degenerate rendered geometry.');
  }
  const horizontal = dx > 0;
  const coordinates: string[] = [];

  for (const [nodeId, expectedPosition] of expectedLayout.positions) {
    const group = groupsByNodeId.get(nodeId);
    if (!group) {
      throw new Error('#782 ' + stage + ' DOM witness is missing layout node ' + nodeId + '.');
    }
    const actual = circleCenter(group, nodeId);
    const gridX = horizontal
      ? (actual.y - origin.y) / cellSize
      : (actual.x - origin.x) / cellSize;
    const gridY = horizontal
      ? (actual.x - origin.x) / cellSize
      : (actual.y - origin.y) / cellSize;
    const roundedGridX = Math.round(gridX);
    const roundedGridY = Math.round(gridY);
    if (
      Math.abs(gridX - roundedGridX) > 0.001 ||
      Math.abs(gridY - roundedGridY) > 0.001 ||
      roundedGridX !== expectedPosition.gx ||
      roundedGridY !== expectedPosition.gy
    ) {
      throw new Error(
        '#782 ' + stage + ' DOM geometry differs from engine layout at node ' + nodeId + '.',
      );
    }
    coordinates.push(String(roundedGridX) + ',' + String(roundedGridY) + '\n');
  }

  const actualEdges = svg.querySelectorAll('.tree-edges path').length;
  const actualChecksum = fnv1a64(coordinates.sort().join(''));
  if (
    actualEdges !== expected.visibleEdgeCount ||
    expected.visibleNodeCount !== expectedLayout.positions.size ||
    actualChecksum !== expected.layoutChecksum
  ) {
    throw new Error(
      '#782 ' + stage + ' DOM witness mismatch: nodes=' + groupsByNodeId.size +
      ', edges=' + actualEdges + '/' + expected.visibleEdgeCount +
      ', layout checksum=' + actualChecksum + '/' + expected.layoutChecksum + '.',
    );
  }
}

function assertToggleState(target: SVGGElement, expanded: boolean): void {
  const actual = target.querySelectorAll('.toggle-mark').length;
  const expected = expanded ? 1 : 2;
  if (actual !== expected) {
    throw new Error(
      `#782 fork toggle state mismatch: expected ${expected} marks, found ${actual}.`,
    );
  }
}

async function clickAndMeasure(
  svg: SVGSVGElement,
  forkId: NodeId,
  expanded: boolean,
  tree: RootedGameTree,
  layout: LayoutResult,
  witness: LayoutWitness,
  observer: TreePhaseObserver,
): Promise<ToggleMeasurement> {
  const target = findForkToggle(svg, forkId);
  if (!target.isConnected) throw new Error('#782 fork toggle was detached before dispatch.');

  const dispatchStartedAt = diagnosticTimestamp();
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  const dispatchMs = diagnosticTimestamp() - dispatchStartedAt;

  const flushStartedAt = diagnosticTimestamp();
  await nextTick();
  const vueFlushMs = diagnosticTimestamp() - flushStartedAt;

  const frameStartedAt = diagnosticTimestamp();
  await frame();
  await frame();
  const twoFrameMs = diagnosticTimestamp() - frameStartedAt;

  const afterRenderTarget = findForkToggle(svg, forkId);
  assertToggleState(afterRenderTarget, expanded);
  assertDomWitness(svg, tree, layout, witness, expanded ? 'expanded' : 'collapsed');

  return {
    dispatchMs,
    vueFlushMs,
    twoFrameMs,
    filterMs: observer.takeExactlyOne('visible-subtree-filter'),
    layoutMs: observer.takeExactlyOne('tree-layout'),
  };
}

async function runExpansionCycles(
  ctx: ScenarioContext,
  svg: SVGSVGElement,
  forkId: NodeId,
  collapsedTree: RootedGameTree,
  collapsedLayout: LayoutResult,
  collapsedWitness: LayoutWitness,
  expandedTree: RootedGameTree,
  expandedLayout: LayoutResult,
  expandedWitness: LayoutWitness,
  observer: TreePhaseObserver,
  cycles: number,
  repetition: number,
): Promise<CycleMeasurement[]> {
  const samples: CycleMeasurement[] = [];
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    assertToggleState(findForkToggle(svg, forkId), false);
    const expand = await clickAndMeasure(
      svg, forkId, true,
      expandedTree, expandedLayout, expandedWitness, observer,
    );
    const collapse = await clickAndMeasure(
      svg, forkId, false,
      collapsedTree, collapsedLayout, collapsedWitness, observer,
    );
    samples.push({ expand, collapse });
    ctx.mark('fork-cycle-complete', { repetition, cycle });
  }
  return samples;
}

function browserEnvironment() {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    hardwareConcurrency: navigator.hardwareConcurrency || null,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    deviceScaleFactor: window.devicePixelRatio,
  };
}

async function waitForWorkspace(ctx: ScenarioContext, timeoutMs = 60_000): Promise<void> {
  const deadline = monotonicDeadlineAfter(monotonicNow(), timeoutMs);
  while (ctx.store.workspaceLoadState.kind !== 'loaded') {
    if (monotonicNow() >= deadline) {
      throw new Error(
        `Workspace hydration did not reach loaded state within ${timeoutMs} ms (state=${ctx.store.workspaceLoadState.kind}). Check the configured backend/API service.`,
      );
    }
    await sleep(100);
  }
}

export function rootedTreeExpansionScenario(): PerfScenario {
  return {
    name: SCENARIO_NAME,
    async run(ctx) {
      await waitForWorkspace(ctx);

      const observer = new TreePhaseObserver();
      const boardId: BoardId = ctx.createBoard();
      registerTreeLayoutObserver(boardId, observer);
      try {
        // Publish the observer before replacing the blank board's rooted graph.
        // TreeWidget and its hash-fill owner therefore see the observer on the
        // first fixture render, rather than missing the initial debounce window.
        loadSgfIntoBoard(boardId, variationRichSgf);
        const board = boardsById.value[boardId];
        if (!board) throw new Error('#782 fixture load did not publish its board.');

        const mainlinePath = getActiveVariationPath(board);
        assertExpectedFixture(board, mainlinePath);
  
        const forkId = mainlinePath.find(
          nodeId => (board.nodes[nodeId]?.children.length ?? 0) >= 3,
        );
        if (!forkId) throw new Error('#782 fixture has no variation-rich fork on its active path.');
        const fork = board.nodes[forkId];
        if (!fork || fork.children.length < 3) {
          throw new Error('#782 selected fork does not have at least two variation children.');
        }
  
        const tree = createRootedGameTree(board);
        const collapsedTree = filterToExpandedSubtree(tree, () => false);
        const collapsedLayout = computeLayout(collapsedTree);
        const collapsedWitness = witnessFor(collapsedTree, collapsedLayout);
  
        const variationChildIds = new Set(fork.children.slice(1));
        const expandedTree = filterToExpandedSubtree(
          tree,
          (parentId, childId) => parentId === forkId && variationChildIds.has(childId),
        );
        const expandedLayout = computeLayout(expandedTree);
        const expandedWitness = witnessFor(expandedTree, expandedLayout);
  
        if (
          collapsedWitness.visibleNodeCount !== EXPECTED_COLLAPSED_NODES ||
          collapsedWitness.visibleEdgeCount !== EXPECTED_COLLAPSED_EDGES ||
          expandedWitness.visibleNodeCount !== EXPECTED_EXPANDED_NODES ||
          expandedWitness.visibleEdgeCount !== EXPECTED_EXPANDED_EDGES
        ) {
          throw new Error(
            '#782 fixed-workload witness drifted: ' +
            `collapsed=${collapsedWitness.visibleNodeCount}/${collapsedWitness.visibleEdgeCount}, ` +
            `expanded=${expandedWitness.visibleNodeCount}/${expandedWitness.visibleEdgeCount}.`,
          );
        }
  
          ctx.nav.home();
          await observer.waitForInitialLayout();
          await settleTwoFrames();
  
          const svg = visibleTreeSvg();
          const target = findForkToggle(svg, forkId);
          assertToggleState(target, false);
          assertDomWitness(svg, collapsedTree, collapsedLayout, collapsedWitness, 'initial collapsed');
  
          // Wait for the initial collapsed-tree fill to finish before priming
          // variation-only ids. The observer records the whole owner-held flush,
          // including every sequential backend chunk, not an individual request.
          await observer.waitForCount('node-position-hash-fill', 1);
          observer.clear();
          await clickAndMeasure(
            svg, forkId, true,
            expandedTree, expandedLayout, expandedWitness, observer,
          );
          await clickAndMeasure(
            svg, forkId, false,
            collapsedTree, collapsedLayout, collapsedWitness, observer,
          );
          await observer.waitForCount('node-position-hash-fill', 1);
          await settleTwoFrames();
          observer.clear();
  
          for (let index = 0; index < WARMUP_REPETITIONS; index += 1) {
            await runExpansionCycles(
              ctx, svg, forkId,
              collapsedTree, collapsedLayout, collapsedWitness,
              expandedTree, expandedLayout, expandedWitness,
              observer, CYCLES_PER_REPETITION, -index - 1,
            );
          }
  
          observer.clear();
          const measuredByRepetition: CycleMeasurement[][] = [];
          for (let index = 0; index < MEASURED_REPETITIONS; index += 1) {
            let sample: CycleMeasurement[] | undefined;
            await ctx.measure(`sample-${index + 1}`, async () => {
              sample = await runExpansionCycles(
                ctx, svg, forkId,
                collapsedTree, collapsedLayout, collapsedWitness,
                expandedTree, expandedLayout, expandedWitness,
                observer, CYCLES_PER_REPETITION, index,
              );
            });
            if (!sample) throw new Error('#782 measured repetition returned no samples.');
            measuredByRepetition.push(sample);
          }
  
          const measured = measuredByRepetition.flat();
          if (measured.length !== MEASURED_REPETITIONS * CYCLES_PER_REPETITION) {
            throw new Error('#782 produced an incomplete measured cycle set.');
          }
  
          const expandFilter = measured.map(sample => sample.expand.filterMs);
          const collapseFilter = measured.map(sample => sample.collapse.filterMs);
          const expandLayout = measured.map(sample => sample.expand.layoutMs);
          const collapseLayout = measured.map(sample => sample.collapse.layoutMs);
  
          const summary = {
            schemaVersion: 1,
            scenario: SCENARIO_NAME,
            environment: browserEnvironment(),
            fixture: {
              engineNodeCount: EXPECTED_ENGINE_NODE_COUNT,
              sourceGitBlobSha: FIXTURE_SOURCE_GIT_BLOB_SHA,
              rootNodeId: board.rootNodeId,
              activePathLength: mainlinePath.length,
              forkChildCount: fork.children.length,
              variationChildCount: fork.children.length - 1,
            },
            workload: {
              warmupRepetitions: WARMUP_REPETITIONS,
              measuredRepetitions: MEASURED_REPETITIONS,
              cyclesPerRepetition: CYCLES_PER_REPETITION,
              measuredExpandCollapseCycles: measured.length,
              viewport: { width: 1280, height: 720 },
            },
            visibleTreeWitness: {
              collapsed: collapsedWitness,
              expanded: expandedWitness,
            },
            rawSamples: measured,
            aggregate: {
              expandDispatchMs: summarizeCycles(measured, sample => sample.expand.dispatchMs),
              expandVueFlushMs: summarizeCycles(measured, sample => sample.expand.vueFlushMs),
              expandTwoFrameMs: summarizeCycles(measured, sample => sample.expand.twoFrameMs),
              collapseDispatchMs: summarizeCycles(measured, sample => sample.collapse.dispatchMs),
              collapseVueFlushMs: summarizeCycles(measured, sample => sample.collapse.vueFlushMs),
              collapseTwoFrameMs: summarizeCycles(measured, sample => sample.collapse.twoFrameMs),
              treeLayoutPhases: {
                visibleSubtreeFilter: {
                  expand: summarize(expandFilter),
                  collapse: summarize(collapseFilter),
                  combined: summarize([...expandFilter, ...collapseFilter]),
                },
                treeLayout: {
                  expand: summarize(expandLayout),
                  collapse: summarize(collapseLayout),
                  combined: summarize([...expandLayout, ...collapseLayout]),
                },
              },
            },
          };
  
          ctx.mark('rooted-tree-expansion-summary', summary);
          console.info(`PERF782_RESULT=${JSON.stringify(summary)}`);
      } finally {
        unregisterTreeLayoutObserver(boardId, observer);
      }
    },
  };
}
