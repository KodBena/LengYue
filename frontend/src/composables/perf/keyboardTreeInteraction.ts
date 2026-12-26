/**
 * src/composables/perf/keyboardTreeInteraction.ts
 *
 * Deterministic #734 workloads over the real keyboard registry and TreeWidget:
 * an X11-rate ArrowDown repeat stream and repeated toggles of one fixed fork.
 * The module is dev-only through the perf scenario registry; it makes no
 * performance claim (ADR-0009).
 *
 * License: Public Domain (The Unlicense)
 */
import { nextTick, watch } from 'vue';
import { activeBoard, acquireActiveBoardLease, boardsById, closeBoard } from '../../store';
import { getActiveVariationPath } from '../../engine/util';
import { getPath } from '../../engine/navigator';
import { getSgfGraphWitness } from '../../engine/sgf-load-witness';
import { computeLayout, filterToExpandedSubtree } from '../../engine/tree';
import {
  checksumTreeLayout,
  getTreeLayoutWitness,
  treeGridPointFromScreen,
  type TreeLayoutWitness,
  type TreeScreenCalibration,
  type TreeScreenPoint,
} from '../../engine/tree-layout-witness';
import { useTreeExpansion } from '../forest/useTreeExpansion';
import { ACTIONS } from '../keybindings-catalog';
import { observeKeybindingDispatch } from '../../lib/keybinding-dispatch-observation';
import { loadSgfFile } from '../sgf/loadSgfFile';
import type { BoardId, BoardState, NodeId } from '../../types';
import type { PerfScenario, ScenarioContext } from './types';
import { Issue734ScenarioError } from './issue734Failure';

const VARIATION_RICH_FIXTURE_URL =
  '/performance/sgf-load/fixtures/shared/variation-rich.sgf';
const DEFAULT_INITIAL_DELAY_MS = 195;
const DEFAULT_REPEAT_HZ = 62;
const DEFAULT_WARMUPS = 1;
const DEFAULT_REPETITIONS = 5;
const DEFAULT_EXPANSION_CYCLES = 10;

export interface KeyboardTreeScenarioOptions {
  readonly keyboardRepeats?: number;
  readonly keyboardInitialDelayMs?: number;
  readonly keyboardRepeatHz?: number;
  readonly expansionCycles?: number;
  readonly warmups?: number;
  readonly repetitions?: number;
}

interface BenchmarkFixture {
  readonly boardId: BoardId;
  readonly board: BoardState;
  readonly firstGameTreeAstNodeCount: number;
  readonly graphWitness: ReturnType<typeof getSgfGraphWitness>;
}

interface NumericSummary {
  readonly sampleCount: number;
  readonly median: number | null;
  readonly p90: number | null;
}

interface KeyboardSample {
  readonly elapsedMs: number;
  readonly deliveredKeydownCount: number;
  readonly claimedKeydownCount: number;
  readonly registryClaimedEventIndices: readonly number[];
  readonly browserDefaultPreventedCount: number;
  readonly navigationHandlerInvocationCount: number;
  readonly cursorTransitionCount: number;
  readonly coalescedKeydownCount: number;
  readonly coalescingRatio: number;
  readonly navigationEventIndices: readonly number[];
  readonly availableMainlineSteps: number;
  readonly actualNavigationSteps: number;
  readonly finalCursorIndex: number;
  readonly resultingCursorPathIndices: readonly number[];
  readonly processedCursorIndices: readonly (number | null)[];
  readonly dispatchToCursorUpdateMs: NumericSummary;
  readonly handlerToCursorUpdateMs: NumericSummary;
  readonly dispatchDurationMs: NumericSummary;
  readonly interArrivalMs: NumericSummary;
  readonly initialDelayObservedMs: number | null;
}

interface ExpansionCycleSample {
  readonly expandDispatchMs: number;
  readonly expandVueFlushMs: number;
  readonly expandTwoFrameMs: number;
  readonly collapseDispatchMs: number;
  readonly collapseVueFlushMs: number;
  readonly collapseTwoFrameMs: number;
}

interface TreeDomWitness extends TreeLayoutWitness {
  readonly orientation: TreeScreenCalibration['orientation'];
  readonly cellSizePx: number;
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

function requireInteger(
  value: number,
  label: string,
  minimum: number,
): number {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`${label} must be a safe integer >= ${minimum}; received ${value}.`);
  }
  return value;
}

function requirePositiveFinite(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be finite and positive; received ${value}.`);
  }
  return value;
}

function resolveCommonOptions(options: KeyboardTreeScenarioOptions) {
  return {
    warmups: requireInteger(options.warmups ?? DEFAULT_WARMUPS, 'warmups', 0),
    repetitions: requireInteger(options.repetitions ?? DEFAULT_REPETITIONS, 'repetitions', 5),
  };
}

function resolveKeyboardOptions(options: KeyboardTreeScenarioOptions) {
  return {
    ...resolveCommonOptions(options),
    keyboardRepeats: options.keyboardRepeats === undefined
      ? undefined
      : requireInteger(options.keyboardRepeats, 'keyboardRepeats', 0),
    keyboardInitialDelayMs: requirePositiveFinite(
      options.keyboardInitialDelayMs ?? DEFAULT_INITIAL_DELAY_MS,
      'keyboardInitialDelayMs',
    ),
    keyboardRepeatHz: requirePositiveFinite(
      options.keyboardRepeatHz ?? DEFAULT_REPEAT_HZ,
      'keyboardRepeatHz',
    ),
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

function browserEnvironment() {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    hardwareConcurrency: navigator.hardwareConcurrency || null,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    deviceScaleFactor: window.devicePixelRatio,
  };
}

function frame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

async function settleTwoFrames(): Promise<void> {
  await nextTick();
  await frame();
  await frame();
}

async function waitUntil(deadline: number): Promise<void> {
  const remainingMs = deadline - performance.now();
  if (remainingMs > 0) {
    await new Promise<void>(resolve => window.setTimeout(resolve, remainingMs));
  }
}

async function loadVariationRichFixture(ctx: ScenarioContext): Promise<BenchmarkFixture> {
  if (ctx.store.workspaceLoadState.kind !== 'loaded') {
    throw new Error('#734 benchmark requires the workspace hydration gate to be loaded.');
  }
  const response = await fetch(VARIATION_RICH_FIXTURE_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(
      `#734 fixture fetch failed (${response.status}): ${VARIATION_RICH_FIXTURE_URL}`,
    );
  }
  const content = await response.text();
  const file = new File([content], 'issue-734-variation-rich.sgf', {
    type: 'application/x-go-sgf',
  });
  const receipt = await loadSgfFile(file, { workspaceOwnership: 'ephemeral' });
  const board = boardsById.value[receipt.board.id];
  if (!board) {
    closeBoard(receipt.board.id);
    throw new Error('#734 fixture publication did not produce an indexed board.');
  }
  return {
    boardId: board.id,
    board,
    firstGameTreeAstNodeCount: receipt.firstGameTreeAstNodeCount,
    graphWitness: getSgfGraphWitness(board, receipt.firstGameTreeAstNodeCount),
  };
}

function assertActiveBenchmarkBoard(board: BoardState, stage: string): void {
  if (activeBoard.value?.id !== board.id) {
    throw new Error(`#734 active-board lease was lost before ${stage}; refusing to measure a different board.`);
  }
}

function mainlinePath(board: BoardState) {
  const path = getActiveVariationPath(board);
  if (path.length < 2) {
    throw new Error('#734 variation-rich fixture has no navigable mainline.');
  }
  return path;
}

async function runKeyboardPass(
  ctx: ScenarioContext,
  board: BoardState,
  availableMainlineSteps: number,
  repeats: number,
  initialDelayMs: number,
  repeatHz: number,
  sampleIndex: number,
): Promise<KeyboardSample> {
  assertActiveBenchmarkBoard(board, 'keyboard setup');
  ctx.nav.home();
  await settleTwoFrames();

  const path = mainlinePath(board);
  const initialCursorIndex = path.indexOf(board.currentNodeId);
  if (initialCursorIndex !== 0) {
    throw new Error(
      `#734 keyboard workload expected root cursor before input; found path index ${initialCursorIndex}.`,
    );
  }

  const timestamps: number[] = [];
  const dispatchDurations: number[] = [];
  const dispatchToCursorUpdates: number[] = [];
  const handlerToCursorUpdates: number[] = [];
  const navigationCursorIndices: Array<number | null> = [];
  const navigationEventIndices: number[] = [];
  const registryClaimedEventIndices: number[] = [];
  const eventDispatchStartedAt = new WeakMap<KeyboardEvent, {
    readonly eventIndex: number;
    readonly dispatchStartedAt: number;
  }>();
  const startedAt = performance.now();
  const intervalMs = 1000 / repeatHz;
  let browserDefaultPreventedCount = 0;
  let navigationHandlerInvocationCount = 0;
  let latestNavigationInvocation: {
    readonly eventIndex: number;
    readonly dispatchStartedAt: number;
    readonly invokedAt: number;
  } | null = null;

  const stopDispatchObservation = observeKeybindingDispatch({
    onEventClaim(claim) {
      if (
        claim.actionId !== ACTIONS.navNext ||
        claim.key !== 'ArrowDown' ||
        claim.sourceEvent.isTrusted
      ) return;
      const source = eventDispatchStartedAt.get(claim.sourceEvent);
      const eventIndex = source?.eventIndex ?? -1;
      registryClaimedEventIndices.push(eventIndex);
      ctx.mark('keyboard-keydown-claimed', { sampleIndex, eventIndex, repeat: claim.repeat });
    },
    onHandlerInvocation(invocation) {
      if (
        invocation.actionId !== ACTIONS.navNext ||
        invocation.key !== 'ArrowDown' ||
        invocation.sourceEvent.isTrusted
      ) return;
      const source = eventDispatchStartedAt.get(invocation.sourceEvent);
      navigationHandlerInvocationCount += 1;
      const eventIndex = source?.eventIndex ?? -1;
      navigationEventIndices.push(eventIndex);
      latestNavigationInvocation = {
        eventIndex,
        dispatchStartedAt: source?.dispatchStartedAt ?? performance.now(),
        invokedAt: performance.now(),
      };
      ctx.mark('keyboard-navigation-command-invoked', {
        sampleIndex,
        eventIndex,
        repeat: invocation.repeat,
        dispatchMode: invocation.dispatchMode,
        invocationIndex: navigationHandlerInvocationCount - 1,
      });
    },
  });

  const stopNavigationObserver = watch(
    () => board.currentNodeId,
    currentNodeId => {
      const updatedAt = performance.now();
      const cursorIndex = path.indexOf(currentNodeId);
      const invocation = latestNavigationInvocation;
      navigationCursorIndices.push(cursorIndex < 0 ? null : cursorIndex);
      if (invocation !== null) {
        dispatchToCursorUpdates.push(updatedAt - invocation.dispatchStartedAt);
        handlerToCursorUpdates.push(updatedAt - invocation.invokedAt);
      }
      ctx.mark('keyboard-navigation-processed', {
        sampleIndex,
        eventIndex: invocation?.eventIndex ?? null,
        cursorIndex: cursorIndex < 0 ? null : cursorIndex,
        dispatchToCursorUpdateMs: invocation === null ? null : updatedAt - invocation.dispatchStartedAt,
        handlerToCursorUpdateMs: invocation === null ? null : updatedAt - invocation.invokedAt,
        processedAtMs: updatedAt - startedAt,
      });
    },
    { flush: 'sync' },
  );

  try {
    for (let eventIndex = 0; eventIndex <= repeats; eventIndex += 1) {
      const scheduledAt = eventIndex === 0
        ? startedAt
        : startedAt + initialDelayMs + (eventIndex - 1) * intervalMs;
      await waitUntil(scheduledAt);
      assertActiveBenchmarkBoard(board, `keyboard event ${eventIndex}`);
      const dispatchStartedAt = performance.now();
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
        repeat: eventIndex > 0,
      });
      eventDispatchStartedAt.set(event, { eventIndex, dispatchStartedAt });
      window.dispatchEvent(event);
      const dispatchedAt = performance.now();
      const dispatchDurationMs = dispatchedAt - dispatchStartedAt;
      if (event.defaultPrevented) browserDefaultPreventedCount += 1;
      timestamps.push(dispatchedAt);
      dispatchDurations.push(dispatchDurationMs);
      ctx.mark('keyboard-input', {
        sampleIndex,
        eventIndex,
        repeat: eventIndex > 0,
        scheduledAtMs: scheduledAt - startedAt,
        dispatchedAtMs: dispatchedAt - startedAt,
        dispatchDurationMs,
        browserDefaultPrevented: event.defaultPrevented,
      });
    }
  } finally {
    try {
      window.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      }));
      await frame();
      await frame();
    } finally {
      try {
        stopNavigationObserver();
      } finally {
        stopDispatchObservation();
      }
    }
  }

  const finalCursorIndex = path.indexOf(board.currentNodeId);
  if (finalCursorIndex < 0) {
    throw new Error('#734 keyboard dispatch moved the cursor outside the active mainline.');
  }
  const resultingCursorPathIndices = getPath(board.nodes, board.currentNodeId)
    .map(nodeId => path.indexOf(nodeId));
  const cursorPathIsPrefix =
    !resultingCursorPathIndices.some(index => index < 0) &&
    resultingCursorPathIndices.length === finalCursorIndex + 1 &&
    resultingCursorPathIndices.every((index, pathIndex) => index === pathIndex);
  const cursorTransitionsMatchFinalPath =
    navigationCursorIndices.length === finalCursorIndex - initialCursorIndex &&
    navigationCursorIndices.every((cursorIndex, index) => cursorIndex === index + 1);
  const registryClaimEventIndicesAreValid =
    registryClaimedEventIndices.length === timestamps.length &&
    registryClaimedEventIndices.every((eventIndex, index) =>
      eventIndex >= 0 &&
      eventIndex < timestamps.length &&
      (index === 0 || eventIndex > (registryClaimedEventIndices[index - 1] ?? -1)),
    );
  const invocationEventIndicesAreValid =
    navigationEventIndices.length === navigationHandlerInvocationCount &&
    navigationEventIndices.every((eventIndex, index) =>
      registryClaimedEventIndices.includes(eventIndex) &&
      (index === 0 || eventIndex > (navigationEventIndices[index - 1] ?? -1)),
    );
  const cursorTransitionsMatchInvocations =
    navigationCursorIndices.length === navigationHandlerInvocationCount;
  const browserDefaultPreventionMatchesRegistryClaims =
    browserDefaultPreventedCount === registryClaimedEventIndices.length;
  const invocationCountDoesNotExceedClaims =
    navigationHandlerInvocationCount <= registryClaimedEventIndices.length;
  const claimedKeydownCount = registryClaimedEventIndices.length;
  const coalescedKeydownCount = claimedKeydownCount - navigationHandlerInvocationCount;
  const coalescingRatio = claimedKeydownCount === 0
    ? 0
    : coalescedKeydownCount / claimedKeydownCount;

  const witness = {
    sampleIndex,
    initialCursorIndex,
    deliveredKeydownCount: timestamps.length,
    claimedKeydownCount,
    registryClaimedEventIndices,
    browserDefaultPreventedCount,
    unclaimedKeydownCount: timestamps.length - claimedKeydownCount,
    navigationHandlerInvocationCount,
    navigationEventIndices,
    cursorTransitionCount: navigationCursorIndices.length,
    processedCursorIndices: navigationCursorIndices,
    finalCursorIndex,
    actualNavigationSteps: finalCursorIndex - initialCursorIndex,
    resultingCursorPathIndices,
    cursorPathIsPrefix,
    cursorTransitionsMatchFinalPath,
    cursorTransitionsMatchInvocations,
    registryClaimEventIndicesAreValid,
    browserDefaultPreventionMatchesRegistryClaims,
    invocationEventIndicesAreValid,
    invocationCountDoesNotExceedClaims,
    coalescedKeydownCount,
    coalescingRatio,
  };
  const violations = [
    !registryClaimEventIndicesAreValid ? 'registry did not claim each delivered keydown exactly once' : null,
    !browserDefaultPreventionMatchesRegistryClaims ? 'browser default-prevention state disagrees with registry claims' : null,
    !invocationEventIndicesAreValid ? 'handler invocation did not map to a strictly ordered registry-claimed keydown' : null,
    !invocationCountDoesNotExceedClaims ? 'handler invocations exceeded claimed keydowns' : null,
    !cursorPathIsPrefix ? 'resulting cursor path is not a mainline prefix' : null,
    !cursorTransitionsMatchFinalPath ? 'observed cursor transitions do not match the resulting cursor path' : null,
    !cursorTransitionsMatchInvocations ? 'handler invocations and cursor transitions disagree' : null,
  ].filter((violation): violation is string => violation !== null);
  if (violations.length > 0) {
    throw new Issue734ScenarioError(
      'keyboard-autorepeat',
      `#734 keyboard workload witness invalid: ${violations.join('; ')}.`,
      witness,
    );
  }

  const intervals = timestamps.slice(1).map((timestamp, index) =>
    timestamp - (timestamps[index] ?? timestamp),
  );
  const initialDelayObservedMs = intervals[0] ?? null;

  return {
    elapsedMs: performance.now() - startedAt,
    deliveredKeydownCount: timestamps.length,
    claimedKeydownCount,
    registryClaimedEventIndices,
    browserDefaultPreventedCount,
    navigationHandlerInvocationCount,
    cursorTransitionCount: navigationCursorIndices.length,
    coalescedKeydownCount,
    coalescingRatio,
    navigationEventIndices,
    availableMainlineSteps,
    actualNavigationSteps: finalCursorIndex - initialCursorIndex,
    finalCursorIndex,
    resultingCursorPathIndices,
    processedCursorIndices: navigationCursorIndices,
    dispatchToCursorUpdateMs: summarize(dispatchToCursorUpdates),
    handlerToCursorUpdateMs: summarize(handlerToCursorUpdates),
    dispatchDurationMs: summarize(dispatchDurations),
    interArrivalMs: summarize(intervals),
    initialDelayObservedMs,
  };
}

function visibleTreeSvg(): SVGSVGElement {
  const visible = [...document.querySelectorAll<SVGSVGElement>('.tree-svg')]
    .filter(svg => {
      const rect = svg.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  if (visible.length !== 1) {
    throw new Error(
      `#734 requires exactly one visible TreeWidget; found ${visible.length}.`,
    );
  }
  const svg = visible[0];
  if (!svg) throw new Error('#734 visible TreeWidget disappeared during lookup.');
  return svg;
}

function screenPoint(circle: SVGCircleElement): TreeScreenPoint {
  const bounds = circle.getBoundingClientRect();
  const point = {
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2,
  };
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    throw new Error('#734 TreeWidget contains a node circle without rendered screen geometry.');
  }
  return point;
}

function calibrationFor(
  svg: SVGSVGElement,
  board: BoardState,
  layout: ReturnType<typeof computeLayout>,
  mainline: readonly NodeId[],
): TreeScreenCalibration {
  const circles = [...svg.querySelectorAll<SVGCircleElement>('.node-circle')];
  const rootCircle = circles[0];
  const firstChildCircle = circles[1];
  const rootPosition = rootCircle ? screenPoint(rootCircle) : null;
  const firstChildPosition = firstChildCircle ? screenPoint(firstChildCircle) : null;
  const firstMainlineChild = mainline[1];
  const rootGridPosition = layout.positions.get(board.rootNodeId);
  const childGridPosition = firstMainlineChild
    ? layout.positions.get(firstMainlineChild)
    : undefined;

  if (!rootPosition || !firstChildPosition || !rootGridPosition || !childGridPosition) {
    throw new Error('#734 could not calibrate TreeWidget screen geometry from its root and first child.');
  }
  const dx = Math.abs(firstChildPosition.x - rootPosition.x);
  const dy = Math.abs(firstChildPosition.y - rootPosition.y);
  const cellSize = dx + dy;
  if (cellSize <= 0) throw new Error('#734 TreeWidget root and first child overlap.');

  const orientation: TreeScreenCalibration['orientation'] = dx > 0 ? 'horizontal' : 'vertical';
  const expectedChildDelta = orientation === 'vertical'
    ? { gx: childGridPosition.gx - rootGridPosition.gx, gy: childGridPosition.gy - rootGridPosition.gy }
    : { gx: childGridPosition.gy - rootGridPosition.gy, gy: childGridPosition.gx - rootGridPosition.gx };
  if (
    Math.abs(dx - Math.abs(expectedChildDelta.gx) * cellSize) > 0.01 ||
    Math.abs(dy - Math.abs(expectedChildDelta.gy) * cellSize) > 0.01
  ) {
    throw new Error('#734 TreeWidget orientation calibration disagrees with engine layout.');
  }
  return { origin: rootPosition, cellSize, orientation };
}

function toScreenPoint(
  gx: number,
  gy: number,
  calibration: TreeScreenCalibration,
): TreeScreenPoint {
  const { origin, cellSize, orientation } = calibration;
  return orientation === 'vertical'
    ? { x: origin.x + gx * cellSize, y: origin.y + gy * cellSize }
    : { x: origin.x + gy * cellSize, y: origin.y + gx * cellSize };
}

function findForkToggle(
  svg: SVGSVGElement,
  forkChildPosition: { readonly gx: number; readonly gy: number },
  calibration: TreeScreenCalibration,
): SVGGElement {
  const expected = toScreenPoint(
    forkChildPosition.gx,
    forkChildPosition.gy,
    calibration,
  );
  const matches = [...svg.querySelectorAll<SVGGElement>('.toggle-group')]
    .filter(group => {
      const circle = group.parentElement?.querySelector<SVGCircleElement>('.node-circle');
      if (!circle) return false;
      const actual = screenPoint(circle);
      return Math.abs(actual.x - expected.x) < 0.01 &&
        Math.abs(actual.y - expected.y) < 0.01;
    });

  if (matches.length !== 1) {
    throw new Error(
      `#734 expected one rendered toggle for the selected fork's mainline child; found ${matches.length}.`,
    );
  }
  const target = matches[0];
  if (!target) throw new Error('#734 selected fork toggle disappeared.');
  return target;
}

function readDomWitness(
  svg: SVGSVGElement,
  calibration: TreeScreenCalibration,
): TreeDomWitness {
  const circles = [...svg.querySelectorAll<SVGCircleElement>('.node-circle')];
  const points = circles.map(circle =>
    treeGridPointFromScreen(screenPoint(circle), calibration),
  );
  const layoutChecksum = checksumTreeLayout(points);
  return {
    visibleNodeCount: circles.length,
    visibleEdgeCount: svg.querySelectorAll('.tree-edges path').length,
    layoutChecksum,
    orientation: calibration.orientation,
    cellSizePx: calibration.cellSize,
  };
}

function assertDomWitness(
  label: string,
  actual: TreeDomWitness,
  expected: TreeLayoutWitness,
): void {
  if (
    actual.visibleNodeCount !== expected.visibleNodeCount ||
    actual.visibleEdgeCount !== expected.visibleEdgeCount ||
    actual.layoutChecksum !== expected.layoutChecksum
  ) {
    throw new Issue734ScenarioError(
      'tree-expand-collapse',
      `#734 ${label} witness mismatch: ` +
        `DOM nodes/edges/checksum=${actual.visibleNodeCount}/${actual.visibleEdgeCount}/${actual.layoutChecksum}; ` +
        `engine=${expected.visibleNodeCount}/${expected.visibleEdgeCount}/${expected.layoutChecksum}.`,
      { label, actual, expected },
    );
  }
}

async function clickAndMeasure(
  ctx: ScenarioContext,
  target: SVGGElement,
  expanded: boolean,
): Promise<{ dispatchMs: number; vueFlushMs: number; twoFrameMs: number }> {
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
  });
  return { dispatchMs, vueFlushMs, twoFrameMs };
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
): Promise<ExpansionCycleSample[]> {
  const samples: ExpansionCycleSample[] = [];
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    assertActiveBenchmarkBoard(board, `tree expansion cycle ${cycle}`);
    if (target.querySelectorAll('.toggle-mark').length !== 2) {
      throw new Error('#734 expansion cycle did not begin collapsed.');
    }
    const expanded = await clickAndMeasure(ctx, target, true);
    const expandedDom = readDomWitness(svg, calibration);
    assertDomWitness('expanded', expandedDom, expandedWitness);

    assertActiveBenchmarkBoard(board, `tree expansion cycle ${cycle} collapse`);
    const collapsed = await clickAndMeasure(ctx, target, false);
    const collapsedDom = readDomWitness(svg, calibration);
    assertDomWitness('collapsed', collapsedDom, collapsedWitness);

    samples.push({
      expandDispatchMs: expanded.dispatchMs,
      expandVueFlushMs: expanded.vueFlushMs,
      expandTwoFrameMs: expanded.twoFrameMs,
      collapseDispatchMs: collapsed.dispatchMs,
      collapseVueFlushMs: collapsed.vueFlushMs,
      collapseTwoFrameMs: collapsed.twoFrameMs,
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
  const fields: ReadonlyArray<keyof ExpansionCycleSample> = [
    'expandDispatchMs',
    'expandVueFlushMs',
    'expandTwoFrameMs',
    'collapseDispatchMs',
    'collapseVueFlushMs',
    'collapseTwoFrameMs',
  ];
  return Object.fromEntries(fields.map(field => [
    field,
    summarize(samples.map(sample => sample[field])),
  ]));
}

async function withFixture(
  ctx: ScenarioContext,
  run: (fixture: BenchmarkFixture) => Promise<void>,
): Promise<void> {
  let boardId: BoardId | null = null;
  let releaseActiveBoardLease: (() => void) | null = null;
  try {
    const fixture = await loadVariationRichFixture(ctx);
    boardId = fixture.boardId;
    releaseActiveBoardLease = acquireActiveBoardLease(boardId);
    ctx.nav.home();
    await settleTwoFrames();
    await run(fixture);
  } finally {
    releaseActiveBoardLease?.();
    if (boardId !== null && boardsById.value[boardId] !== undefined) {
      try {
        closeBoard(boardId);
      } finally {
        await settleTwoFrames();
      }
    }
  }
}

export function createKeyboardAutorepeatScenario(
  options: KeyboardTreeScenarioOptions = {},
): PerfScenario {
  const cfg = resolveKeyboardOptions(options);
  return {
    name: 'keyboard-autorepeat',
    async run(ctx) {
      await withFixture(ctx, async fixture => {
        const path = mainlinePath(fixture.board);
        const availableMainlineSteps = path.length - 1;
        const repeats = requireInteger(
          cfg.keyboardRepeats ?? Math.max(0, availableMainlineSteps - 1),
          'keyboardRepeats',
          0,
        );
        const warmups: KeyboardSample[] = [];
        for (let index = 0; index < cfg.warmups; index += 1) {
          warmups.push(await runKeyboardPass(
            ctx, fixture.board, availableMainlineSteps, repeats,
            cfg.keyboardInitialDelayMs, cfg.keyboardRepeatHz, -index - 1,
          ));
        }

        const measured: KeyboardSample[] = [];
        for (let index = 0; index < cfg.repetitions; index += 1) {
          let sample: KeyboardSample | undefined;
          await ctx.measure(`sample-${index + 1}`, async () => {
            sample = await runKeyboardPass(
              ctx, fixture.board, availableMainlineSteps, repeats,
              cfg.keyboardInitialDelayMs, cfg.keyboardRepeatHz, index,
            );
          });
          if (!sample) throw new Error('#734 keyboard benchmark sample did not return.');
          measured.push(sample);
        }

        const referenceSample = measured[0];
        if (!referenceSample) {
          throw new Error('#734 keyboard benchmark produced no measured samples.');
        }
        const navigationWorkloadEquivalent = measured.every(sample =>
          sample.deliveredKeydownCount === referenceSample.deliveredKeydownCount &&
          sample.claimedKeydownCount === referenceSample.claimedKeydownCount &&
          sample.registryClaimedEventIndices.length === referenceSample.registryClaimedEventIndices.length &&
          sample.registryClaimedEventIndices.every(
            (index, eventIndex) => index === referenceSample.registryClaimedEventIndices[eventIndex],
          ) &&
          sample.browserDefaultPreventedCount === referenceSample.browserDefaultPreventedCount &&
          sample.navigationHandlerInvocationCount === referenceSample.navigationHandlerInvocationCount &&
          sample.cursorTransitionCount === referenceSample.cursorTransitionCount &&
          sample.navigationEventIndices.length === referenceSample.navigationEventIndices.length &&
          sample.navigationEventIndices.every(
            (index, eventIndex) => index === referenceSample.navigationEventIndices[eventIndex],
          ) &&
          sample.resultingCursorPathIndices.length === referenceSample.resultingCursorPathIndices.length &&
          sample.resultingCursorPathIndices.every(
            (index, pathIndex) => index === referenceSample.resultingCursorPathIndices[pathIndex],
          ) &&
          sample.processedCursorIndices.length === referenceSample.processedCursorIndices.length &&
          sample.processedCursorIndices.every(
            (index, eventIndex) => index === referenceSample.processedCursorIndices[eventIndex],
          )
        );
        const summary = {
          scenario: 'keyboard-autorepeat',
          environment: browserEnvironment(),
          graphWitness: fixture.graphWitness,
          navigationWorkloadEquivalent,
          mainlineNodeCount: path.length,
          initialDelayMs: cfg.keyboardInitialDelayMs,
          repeatHz: cfg.keyboardRepeatHz,
          repeatsPerSample: repeats,
          requestedKeydownsPerSample: repeats + 1,
          warmupCount: warmups.length,
          repetitionCount: measured.length,
          measured: measured.map(sample => ({
            ...sample,
            dispatchDurationMs: sample.dispatchDurationMs,
            interArrivalMs: sample.interArrivalMs,
          })),
          aggregate: {
            elapsedMs: summarize(measured.map(sample => sample.elapsedMs)),
            actualNavigationSteps: summarize(measured.map(sample => sample.actualNavigationSteps)),
            navigationHandlerInvocationCount: summarize(
              measured.map(sample => sample.navigationHandlerInvocationCount),
            ),
            coalescingRatio: summarize(measured.map(sample => sample.coalescingRatio)),
            dispatchP50Ms: summarize(measured.map(sample => sample.dispatchDurationMs.median ?? 0)),
            interArrivalP50Ms: summarize(measured.map(sample => sample.interArrivalMs.median ?? 0)),
          },
        };
        ctx.mark('keyboard-summary', summary);
        console.info('[perf:#734] keyboard-autorepeat', summary);
      });
    },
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

        const warmups: ExpansionCycleSample[][] = [];
        for (let index = 0; index < cfg.warmups; index += 1) {
          warmups.push(await runExpansionCycles(
            ctx, svg, target, calibration,
            witnesses.collapsedWitness, witnesses.expandedWitness,
            cfg.expansionCycles, -index - 1, fixture.board,
          ));
        }

        const measured: ExpansionCycleSample[][] = [];
        for (let index = 0; index < cfg.repetitions; index += 1) {
          let sample: ExpansionCycleSample[] | undefined;
          await ctx.measure(`sample-${index + 1}`, async () => {
            sample = await runExpansionCycles(
              ctx, svg, target, calibration,
              witnesses.collapsedWitness, witnesses.expandedWitness,
              cfg.expansionCycles, index, fixture.board,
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
      });
    },
  };
}
