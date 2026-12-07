/**
 * src/composables/chrome/lyt-app-program-intent.ts
 *
 * Resolves the generic LYT interpretation into the App's named anchors
 * and runtime inputs. This is a pure consumer-specific contract, not part
 * of the reusable LYT language model.
 *
 * License: Public Domain (The Unlicense)
 */
import type { LytTrackShape } from '../../state/lyt-layout-types';
import type { LytPresenceTargetId } from './useLytPresenceMenu';
import {
  interpretLytProgram,
  lytOrientationToProp,
  lytParentPath,
} from './lyt-program-interpreter';
import {
  validateLytProgram,
  type LytProgramCandidate,
  type LytProgramIssue,
  type LytResult,
  type ValidatedLytProgram,
} from './lyt-program-validation';

const APP_LYT_PROGRAM_INTENT: unique symbol = Symbol('AppLytProgramIntent');

export type AppLytRootSplitIntent =
  | {
      readonly kind: 'landscape';
      readonly sideColumnPath: string;
      readonly sideColumnTrack: Extract<LytTrackShape, { readonly kind: 'board-priority-clamp' }>;
    }
  | { readonly kind: 'portrait' };

export interface AppLytProgramIntent {
  readonly [APP_LYT_PROGRAM_INTENT]: true;
  readonly program: ValidatedLytProgram;
  readonly widgetPaths: {
    readonly board: string;
    readonly tree: string;
    readonly treeParent: string;
    readonly treeGrandparent: string;
    readonly controlPanel: string;
  };
  readonly rootSplit: AppLytRootSplitIntent;
  readonly tracks: {
    readonly boardRail: LytTrackShape;
    readonly tree: LytTrackShape;
    readonly controlPanel: LytTrackShape;
    readonly previewBoard: LytTrackShape;
  };
  readonly domIdsByPath: Readonly<Record<string, string>>;
  readonly treeOrientation: 'vertical' | 'horizontal';
  readonly presenceClassDefaults: Readonly<Record<LytPresenceTargetId, boolean>>;
}

function requiredPath(
  index: ReturnType<typeof interpretLytProgram>,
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

function requiredTrack(
  index: ReturnType<typeof interpretLytProgram>,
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

function requiredPresence(
  index: ReturnType<typeof interpretLytProgram>,
  widgetId: LytPresenceTargetId,
  issues: LytProgramIssue[],
): boolean | undefined {
  const visible = index.widgetDefaultVisible.get(widgetId);
  if (visible === undefined) {
    issues.push({
      code: 'missing-required-presence',
      at: 'widget:' + widgetId,
      message: 'App layout requires the compiled Split-child presence default for this target.',
    });
  }
  return visible;
}

function resolveAppIntent(
  program: ValidatedLytProgram,
): LytResult<AppLytProgramIntent, readonly LytProgramIssue[]> {
  const index = interpretLytProgram(program);
  const issues: LytProgramIssue[] = [];
  const boardPath = requiredPath(index, 'B', issues);
  const treePath = requiredPath(index, 'tree', issues);
  const controlPanelPath = requiredPath(index, 'controlPanel', issues);
  const treeParentPath = treePath === undefined ? undefined : lytParentPath(treePath);
  const treeGrandparentPath = treeParentPath === undefined ? undefined : lytParentPath(treeParentPath);

  const boardRailTrack = requiredTrack(index, 'boardRail', issues);
  const treeTrack = requiredTrack(index, 'tree', issues);
  let rootSplit: AppLytRootSplitIntent | undefined;
  if (program.program.classId === 'landscape') {
    const rootChild = treeGrandparentPath === undefined
      ? undefined
      : program.program.root.children.find((child) => child.path === treeGrandparentPath);
    if (rootChild === undefined) {
      issues.push({
        code: 'missing-required-track',
        at: treeGrandparentPath === undefined ? 'widget:tree' : 'path:' + treeGrandparentPath,
        message: 'Landscape App layout requires the tree side-column to be a direct root Split child.',
      });
    } else if (rootChild.track.kind !== 'board-priority-clamp') {
      issues.push({
        code: 'invalid-track',
        at: rootChild.path,
        message: 'Landscape App layout requires the side-column board-priority-clamp track.',
      });
    } else {
      rootSplit = {
        kind: 'landscape',
        sideColumnPath: rootChild.path,
        sideColumnTrack: rootChild.track,
      };
    }
  } else if (program.program.classId === 'portrait') {
    // Portrait's board composite owns the root self-clamp; there is no
    // landscape side-column root track to interpret or override.
    rootSplit = { kind: 'portrait' };
  } else {
    issues.push({
      code: 'invalid-class-id',
      at: 'classId',
      message: 'The App layout consumer supports only the landscape and portrait program classes.',
    });
  }
  const controlPanelTrack = requiredTrack(index, 'controlPanel', issues);
  const previewBoardTrack = requiredTrack(index, 'previewBoard', issues);

  const boardRailDefault = requiredPresence(index, 'boardRail', issues);
  const previewBoardDefault = requiredPresence(index, 'previewBoard', issues);
  const controlPanelDefault = requiredPresence(index, 'controlPanel', issues);
  const setupDefault = requiredPresence(index, 'A_setup', issues);

  const boardNode = index.widgetNodes.get('B');
  const treeNode = index.widgetNodes.get('tree');
  const controlPanelNode = index.widgetNodes.get('controlPanel');

  if (boardNode?.kind !== 'leaf') {
    issues.push({ code: 'wrong-required-widget-kind', at: 'widget:B', message: 'The App board anchor must resolve to a leaf node.' });
  }
  if (treeNode?.kind !== 'leaf') {
    issues.push({ code: 'wrong-required-widget-kind', at: 'widget:tree', message: 'The App tree anchor must resolve to a leaf node.' });
  }
  if (controlPanelNode?.kind !== 'exclusive') {
    issues.push({ code: 'wrong-required-widget-kind', at: 'widget:controlPanel', message: 'The App control-panel anchor must resolve to an Exclusive node.' });
  }

  if (
    issues.length > 0 ||
    boardPath === undefined ||
    treePath === undefined ||
    treeParentPath === undefined ||
    treeGrandparentPath === undefined ||
    controlPanelPath === undefined ||
    boardRailTrack === undefined ||
    treeTrack === undefined ||
    rootSplit === undefined ||
    controlPanelTrack === undefined ||
    previewBoardTrack === undefined ||
    boardRailDefault === undefined ||
    previewBoardDefault === undefined ||
    controlPanelDefault === undefined ||
    setupDefault === undefined ||
    boardNode?.kind !== 'leaf' ||
    treeNode?.kind !== 'leaf' ||
    controlPanelNode?.kind !== 'exclusive'
  ) {
    return { kind: 'failure', error: Object.freeze(issues.map((issue) => Object.freeze(issue))) };
  }

  const domEntries: readonly (readonly [string, string])[] = [
    ['', 'split-workspace'],
    [lytParentPath(boardPath), 'board-area'],
    [boardPath, 'board-square'],
    [treeParentPath, 'tree-control-wrapper'],
    [treePath, 'vue-tree-panel'],
    [controlPanelPath, 'control-panel'],
  ];
  const seenPaths = new Set<string>();
  for (const [path] of domEntries) {
    if (seenPaths.has(path)) {
      issues.push({
        code: 'dom-path-collision',
        at: path,
        message: 'Two App DOM anchors resolve to the same compiled node path.',
      });
    }
    seenPaths.add(path);
  }
  if (issues.length > 0) {
    return { kind: 'failure', error: Object.freeze(issues.map((issue) => Object.freeze(issue))) };
  }

  const domIdsByPath: Record<string, string> = {};
  for (const [path, domId] of domEntries) domIdsByPath[path] = domId;

  const presenceClassDefaults: Readonly<Record<LytPresenceTargetId, boolean>> = Object.freeze({
    boardRail: boardRailDefault,
    previewBoard: previewBoardDefault,
    controlPanel: controlPanelDefault,
    A_setup: setupDefault,
  });

  return {
    kind: 'success',
    value: Object.freeze({
      [APP_LYT_PROGRAM_INTENT]: true as const,
      program,
      widgetPaths: Object.freeze({
        board: boardPath,
        tree: treePath,
        treeParent: treeParentPath,
        treeGrandparent: treeGrandparentPath,
        controlPanel: controlPanelPath,
      }),
      rootSplit,
      tracks: Object.freeze({
        boardRail: boardRailTrack,
        tree: treeTrack,
        controlPanel: controlPanelTrack,
        previewBoard: previewBoardTrack,
      }),
      domIdsByPath: Object.freeze(domIdsByPath),
      treeOrientation: lytOrientationToProp(treeNode.orientation),
      presenceClassDefaults,
    }),
  };
}

export function interpretAppLytProgram(
  candidate: LytProgramCandidate,
): LytResult<AppLytProgramIntent, readonly LytProgramIssue[]> {
  const validation = validateLytProgram(candidate);
  if (validation.kind === 'failure') return validation;
  return resolveAppIntent(validation.value);
}
