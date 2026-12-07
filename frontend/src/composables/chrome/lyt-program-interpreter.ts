/**
 * src/composables/chrome/lyt-program-interpreter.ts
 *
 * Pure interpretation of a validated generated LYT program into lookups.
 * No Vue state, DOM access, scheduling, or store mutation.
 *
 * License: Public Domain (The Unlicense)
 */
import type {
  LytBlackboxNode,
  LytDemotion,
  LytExclusiveNode,
  LytLeafNode,
  LytNodeData,
  LytTrackShape,
} from '../../state/lyt-layout-types';
import type { ValidatedLytProgram } from './lyt-program-validation';

type LytWidgetNode = LytLeafNode | LytBlackboxNode | LytExclusiveNode;

const LYT_PROGRAM_INTENT: unique symbol = Symbol('LytProgramIntent');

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

function readonlyMap<K, V>(source: ReadonlyMap<K, V>): ReadonlyMap<K, V> {
  let view: ReadonlyMap<K, V>;
  view = Object.freeze({
    get size() {
      return source.size;
    },
    get: (key: K) => source.get(key),
    has: (key: K) => source.has(key),
    entries: () => source.entries(),
    keys: () => source.keys(),
    values: () => source.values(),
    forEach(callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown) {
      source.forEach((value, key) => callback.call(thisArg, value, key, view));
    },
    [Symbol.iterator]: () => source[Symbol.iterator](),
  });
  return view;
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
      if (presenceDefaultVisible !== undefined) widgetDefaultVisible.set(node.widget, presenceDefaultVisible);
      if (track !== undefined) trackByWidget.set(node.widget, track);
      return;
    case 'blackbox':
      widgetPaths.set(node.widget, path);
      widgetNodes.set(node.widget, node);
      if (presenceDefaultVisible !== undefined) widgetDefaultVisible.set(node.widget, presenceDefaultVisible);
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
      if (presenceDefaultVisible !== undefined) widgetDefaultVisible.set(node.widget, presenceDefaultVisible);
      if (node.demote !== null) demoteByWidget.set(node.widget, node.demote);
      if (track !== undefined) trackByWidget.set(node.widget, track);
      // A direct Exclusive tab child has no Split-child presence or track.
      // If it contains a Split, that Split's own children regain those facts.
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

export function interpretLytProgram(program: ValidatedLytProgram): LytProgramIntent {
  const widgetPaths = new Map<string, string>();
  const widgetNodes = new Map<string, LytWidgetNode>();
  const leafNodes = new Map<string, LytLeafNode>();
  const widgetDefaultVisible = new Map<string, boolean>();
  const demoteByWidget = new Map<string, LytDemotion>();
  const trackByWidget = new Map<string, LytTrackShape>();

  visit(program.program.root, '', widgetPaths, widgetNodes, leafNodes, widgetDefaultVisible, demoteByWidget, trackByWidget, undefined, undefined);

  return Object.freeze({
    [LYT_PROGRAM_INTENT]: true as const,
    program,
    widgetPaths: readonlyMap(widgetPaths),
    widgetNodes: readonlyMap(widgetNodes),
    leafNodes: readonlyMap(leafNodes),
    widgetDefaultVisible: readonlyMap(widgetDefaultVisible),
    demoteByWidget: readonlyMap(demoteByWidget),
    trackByWidget: readonlyMap(trackByWidget),
  });
}

export function lytParentPath(path: string): string {
  const lastDot = path.lastIndexOf('.');
  return lastDot === -1 ? '' : path.slice(0, lastDot);
}

export function lytOrientationToProp(axis: 'h' | 'v'): 'vertical' | 'horizontal' {
  switch (axis) {
    case 'h':
      return 'horizontal';
    case 'v':
      return 'vertical';
    default: {
      const exhaustive: never = axis;
      return exhaustive;
    }
  }
}
