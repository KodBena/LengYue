/**
 * src/composables/chrome/lyt-program-interpreter.ts
 *
 * Pure interpretation of a validated generated LYT program.
 *
 * The generic interpretation indexes every runtime widget identity exactly
 * once. The App-specific interpretation then resolves the named anchors and
 * facts its layout wiring requires. No Vue state, DOM access, scheduling, or
 * store mutation belongs here; WU-12 owns application/effect orchestration.
 *
 * License: Public Domain (The Unlicense)
 */
import type {
  LytBlackboxNode,
  LytDemotion,
  LytExclusiveNode,
  LytLeafNode,
  LytNodeData,
  LytProgram,
  LytTrackShape,
} from '../../state/lyt-layout-types';
import type { LytPresenceTargetId } from './useLytPresenceMenu';
import {
  validateLytProgram,
  type LytProgramCandidate,
  type LytProgramIssue,
  type LytResult,
  type ValidatedLytProgram,
} from './lyt-program-validation';

type LytWidgetNode = LytLeafNode | LytBlackboxNode | LytExclusiveNode;

const LYT_PROGRAM_INTENT: unique symbol = Symbol('LytProgramIntent');
const APP_LYT_PROGRAM_INTENT: unique symbol = Symbol('AppLytProgramIntent');

export interface LytProgramIntent {
  readonly [LYT_PROGRAM_INTENT]: true;
  readonly program: ValidatedLytProgram;
  readonly widgetPaths: ReadonlyMap<string, string>;
  readonly widgetNodes: ReadonlyMap<string, LytWidgetNode>;
  readonly leafNodes: ReadonlyMap<string, LytLeafNode>;
  readonly widgetDefaultVisible: ReadonlyMap<string, boolean>;
  readonly demoteByWidget: ReadonlyMap<string, LytDemotion>;
  readonly trackByWidget: ReadonlyMap<string, LytTrackShape>;
}

export interface AppLytProgramIntent {
  readonly [APP_LYT_PROGRAM_INTENT]: true;
  readonly program: ValidatedLytProgram;
  readonly index: LytProgramIntent;
  readonly widgetPaths: {
    readonly board: string;
    readonly tree: string;
    readonly controlPanel: string;
  };
  readonly tracks: {
    readonly boardRail: LytTrackShape;
    readonly tree: LytTrackShape;
    readonly controlPanel: LytTrackShape;
    readonly previewBoard: LytTrackShape;
  };
  readonly domIdsByPath: Readonly<Record<string, string>>;
  readonly treeOrientation: 'vertical' | 'horizontal';
  readonly presenceClassDefaults: Partial<Record<LytPresenceTargetId, boolean>>;
}

function visit(
  node: LytNodeData,
  path: string,
  widgetPaths: Map<string, string>,
  widgetNodes: Map<string, LytWidgetNode>,
  leafNodes: Map<string, LytLeafNode>,
  widgetDefaultVisible: Map<string, boolean>,
  demoteByWidget: Map<string, LytDemotion>,
  trackByWidget: Map<string, LytTrackShape>,
  presenceDefaultVisible: boolean | undefined,
  track: LytTrackShape | undefined,
): void {
  switch (node.kind) {
    case 'leaf':
      widgetPaths.set(node.widget, path);
      widgetNodes.set(node.widget, node);
      leafNodes.set(node.widget, node);
      if (presenceDefaultVisible !== undefined) {
        widgetDefaultVisible.set(node.widget, presenceDefaultVisible);
      }
      if (track !== undefined) trackByWidget.set(node.widget, track);
      return;

    case 'blackbox':
      widgetPaths.set(node.widget, path);
      widgetNodes.set(node.widget, node);
      if (presenceDefaultVisible !== undefined) {
        widgetDefaultVisible.set(node.widget, presenceDefaultVisible);
      }
      if (node.demote !== null) demoteByWidget.set(node.widget, node.demote);
      if (track !== undefined) trackByWidget.set(node.widget, track);
      return;

    case 'split':
      for (const child of node.children) {
        visit(
          child.node,
          child.path,
          widgetPaths,
          widgetNodes,
          leafNodes,
          widgetDefaultVisible,
          demoteByWidget,
          trackByWidget,
          child.presenceDefaultVisible,
          child.track,
        );
      }
      return;

    case 'exclusive':
      widgetPaths.set(node.widget, path);
      widgetNodes.set(node.widget, node);
      if (presenceDefaultVisible !== undefined) {
        widgetDefaultVisible.set(node.widget, presenceDefaultVisible);
      }
      if (node.demote !== null) demoteByWidget.set(node.widget, node.demote);
      if (track !== undefined) trackByWidget.set(node.widget, track);
      // Exclusive children carry neither a Split-child track nor a
      // presenceDefaultVisible fact; their shared rectangle and tab state
      // are different language semantics, not an absent default.
      for (const child of node.children) {
        visit(
          child.node,
          child.path,
          widgetPaths,
          widgetNodes,
          leafNodes,
          widgetDefaultVisible,
          demoteByWidget,
          trackByWidget,
          undefined,
          undefined,
        );
      }
      return;

    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}

/**
 * Compiles the validated program into the immutable-by-contract lookup view.
 * The validation pass has already refused duplicate widget identities and
 * paths, so Map insertion cannot silently select a winner.
 */
export function interpretLytProgram(program: ValidatedLytProgram): LytProgramIntent {
  const widgetPaths = new Map<string, string>();
  const widgetNodes = new Map<string, LytWidgetNode>();
  const leafNodes = new Map<string, LytLeafNode>();
  const widgetDefaultVisible = new Map<string, boolean>();
  const demoteByWidget = new Map<string, LytDemotion>();
  const trackByWidget = new Map<string, LytTrackShape>();

  visit(
    program.program.root,
    '',
    widgetPaths,
    widgetNodes,
    leafNodes,
    widgetDefaultVisible,
    demoteByWidget,
    trackByWidget,
    undefined,
    undefined,
  );

  return Object.freeze({
    [LYT_PROGRAM_INTENT]: true,
    program,
    widgetPaths,
    widgetNodes,
    leafNodes,
    widgetDefaultVisible,
    demoteByWidget,
    trackByWidget,
  });
}

/** Parent Split/Exclusive path derived from one of its direct children's path. */
export function lytParentPath(path: string): string {
  const lastDot = path.lastIndexOf('.');
  return lastDot === -1 ? '' : path.slice(0, lastDot);
}

/** Closed LYT axis -> TreeWidget orientation translation. */
export function lytOrientationToProp(axis: 'h' | 'v'): 'vertical' | 'horizontal' {
  switch (axis) {
    case 'h':
      return 'horizontal';
    case 'v':
      return 'vertical';
  }
}

function requireWidgetPath(
  index: LytProgramIntent,
  widgetId: string,
  issues: LytProgramIssue[],
): string | undefined {
  const path = index.widgetPaths.get(widgetId);
  if (path === undefined) {
    issues.push({
      code: 'missing-required-widget',
      at: 'widget:' + widgetId,
      message: 'App layout requires this widget identity in every screen class.',
    });
  }
  return path;
}

function requireTrack(
  index: LytProgramIntent,
  widgetId: string,
  issues: LytProgramIssue[],
): LytTrackShape | undefined {
  const track = index.trackByWidget.get(widgetId);
  if (track === undefined) {
    issues.push({
      code: 'missing-required-track',
      at: 'widget:' + widgetId,
      message: 'App layout requires a Split-child track for this widget.',
    });
  }
  return track;
}

/**
 * Resolves the additional App composition contract from the generic
 * interpretation. Missing anchors/tracks are typed refusals, not undefined
 * values that later fall through to a default layout.
 */
function resolveAppLytProgramIntent(
  index: LytProgramIntent,
): LytResult<AppLytProgramIntent, readonly LytProgramIssue[]> {
  const issues: LytProgramIssue[] = [];
  const boardPath = requireWidgetPath(index, 'B', issues);
  const treePath = requireWidgetPath(index, 'tree', issues);
  const controlPanelPath = requireWidgetPath(index, 'controlPanel', issues);

  const boardRailTrack = requireTrack(index, 'boardRail', issues);
  const treeTrack = requireTrack(index, 'tree', issues);
  const controlPanelTrack = requireTrack(index, 'controlPanel', issues);
  const previewBoardTrack = requireTrack(index, 'previewBoard', issues);

  const boardNode = index.widgetNodes.get('B');
  if (boardNode?.kind !== 'leaf') {
    issues.push({
      code: 'wrong-required-widget-kind',
      at: 'widget:B',
      message: 'The App board anchor must resolve to a leaf node.',
    });
  }

  const treeNode = index.widgetNodes.get('tree');
  if (treeNode?.kind !== 'leaf') {
    issues.push({
      code: 'wrong-required-widget-kind',
      at: 'widget:tree',
      message: 'The App tree anchor must resolve to a leaf node.',
    });
  }

  const controlPanelNode = index.widgetNodes.get('controlPanel');
  if (controlPanelNode?.kind !== 'exclusive') {
    issues.push({
      code: 'wrong-required-widget-kind',
      at: 'widget:controlPanel',
      message: 'The App control-panel anchor must resolve to an Exclusive node.',
    });
  }

  if (
    issues.length > 0 ||
    boardPath === undefined ||
    treePath === undefined ||
    controlPanelPath === undefined ||
    boardRailTrack === undefined ||
    treeTrack === undefined ||
    controlPanelTrack === undefined ||
    previewBoardTrack === undefined ||
    boardNode?.kind !== 'leaf' ||
    treeNode?.kind !== 'leaf' ||
    controlPanelNode?.kind !== 'exclusive'
  ) {
    return { kind: 'failure', error: Object.freeze(issues) };
  }

  const domEntries: readonly (readonly [string, string])[] = [
    ['', 'split-workspace'],
    [lytParentPath(boardPath), 'board-area'],
    [boardPath, 'board-square'],
    [lytParentPath(treePath), 'tree-control-wrapper'],
    [treePath, 'vue-tree-panel'],
    [controlPanelPath, 'control-panel'],
  ];
  const seenDomPaths = new Set<string>();
  for (const [path] of domEntries) {
    if (seenDomPaths.has(path)) {
      issues.push({
        code: 'dom-path-collision',
        at: path,
        message: 'Two App DOM anchors resolve to the same compiled node path.',
      });
    }
    seenDomPaths.add(path);
  }
  if (issues.length > 0) {
    return { kind: 'failure', error: Object.freeze(issues) };
  }

  const domIdsByPath: Record<string, string> = {};
  for (const [path, domId] of domEntries) domIdsByPath[path] = domId;

  const presenceClassDefaults: Partial<Record<LytPresenceTargetId, boolean>> = {};
  const presenceTargets: readonly LytPresenceTargetId[] = [
    'boardRail',
    'previewBoard',
    'controlPanel',
    'A_setup',
  ];
  for (const widgetId of presenceTargets) {
    const visible = index.widgetDefaultVisible.get(widgetId);
    if (visible !== undefined) presenceClassDefaults[widgetId] = visible;
  }

  return {
    kind: 'success',
    value: Object.freeze({
      [APP_LYT_PROGRAM_INTENT]: true,
      program: index.program,
      index,
      widgetPaths: {
        board: boardPath,
        tree: treePath,
        controlPanel: controlPanelPath,
      },
      tracks: {
        boardRail: boardRailTrack,
        tree: treeTrack,
        controlPanel: controlPanelTrack,
        previewBoard: previewBoardTrack,
      },
      domIdsByPath,
      treeOrientation: lytOrientationToProp(treeNode.orientation),
      presenceClassDefaults,
    }),
  };
}

/** Full pure boundary used by App.vue: candidate -> validated -> interpreted intent. */
export function interpretAppLytProgram(
  candidate: LytProgramCandidate,
): LytResult<AppLytProgramIntent, readonly LytProgramIssue[]> {
  const validation = validateLytProgram(candidate);
  if (validation.kind === 'failure') return validation;
  return resolveAppLytProgramIntent(interpretLytProgram(validation.value));
}

/** Kept explicit in the type import surface for users reading this module. */
export type { LytProgram };
